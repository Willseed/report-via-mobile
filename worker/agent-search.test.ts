import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import test from 'node:test';

import worker from './link-headers.mjs';

const ORIGIN = 'https://tools.pylot.dev';
const SEARCH = `${ORIGIN}/.well-known/search`;
const DOCUMENTS = new Map([
  ['/index.md', readFileSync('public/index.md', 'utf8')],
  ['/auth.md', readFileSync('public/auth.md', 'utf8')],
  ['/llms.txt', readFileSync('public/llms.txt', 'utf8')],
  [
    '/.well-known/agent-skills/report-via-mobile/SKILL.md',
    readFileSync('public/.well-known/agent-skills/report-via-mobile/SKILL.md', 'utf8'),
  ],
]);

function mockDocuments(t, { failPath = '' } = {}) {
  const fetched = [];
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (request) => {
    const url = new URL(typeof request === 'string' ? request : request.url);
    fetched.push(url);
    assert.equal(url.origin, ORIGIN);
    const path = url.pathname;
    if (path === failPath) {
      return new Response('unavailable', { status: 503 });
    }
    const body = DOCUMENTS.get(path);
    assert.ok(body, `Unexpected search document: ${path}`);
    return new Response(body);
  };
  t.after(() => {
    globalThis.fetch = previousFetch;
  });
  return fetched;
}

function searchUrl(query) {
  const url = new URL(SEARCH);
  if (query !== undefined) {
    url.searchParams.set('q', query);
  }
  return url;
}

async function search(query, init = {}) {
  return worker.fetch(new Request(searchUrl(query), init));
}

test('advertises search in HTML and markdown without a second skill front matter', () => {
  const homepage = readFileSync('src/index.html', 'utf8');
  const indexMarkdown = readFileSync('public/index.md', 'utf8');
  const authMarkdown = readFileSync('public/auth.md', 'utf8');
  const guide = readFileSync('public/llms.txt', 'utf8');
  const skill = readFileSync('public/.well-known/agent-skills/report-via-mobile/SKILL.md', 'utf8');
  const endpoint = `${SEARCH}?q={query}`;
  for (const name of [
    'agent:instructions',
    'agent:endpoint',
    'agent:method',
    'agent:documentation',
  ]) {
    assert.ok(homepage.includes(`name="${name}"`));
  }
  assert.ok(homepage.includes(endpoint));
  assert.match(indexMarkdown, /^---\nagent:\n/);
  assert.ok(indexMarkdown.includes(`endpoint: "${endpoint}"`));
  assert.ok(indexMarkdown.includes('\n# 台灣交通違規簡訊報案工具\n'));
  assert.match(authMarkdown, /^---\nagent:\n/);
  assert.ok(authMarkdown.includes(`endpoint: "${endpoint}"`));
  assert.equal(guide.startsWith('---'), false);
  assert.ok(guide.includes(endpoint));
  assert.match(skill, /^---\nname: report-via-mobile\n/);
  assert.equal(skill.includes('agent:\n'), false);
});

test('returns markdown hits for a public phrase and a page that only auth.md contains', async (t) => {
  mockDocuments(t);
  const response = await search('沒有帳號系統');
  const body = await response.text();
  const firstResult = body.split('\n').find((line) => line.startsWith('## '));

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Type'), 'text/markdown; charset=utf-8');
  assert.equal(response.headers.get('Accept-Query'), 'text/plain, application/json');
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
  assert.equal(response.headers.get('Access-Control-Allow-Methods'), 'GET, HEAD, OPTIONS, QUERY');
  assert.equal(response.headers.get('Cache-Control'), 'public, max-age=60');
  assert.equal(response.headers.get('X-Agent-Ready-Worker'), 'active');
  assert.equal(response.headers.get('X-Robots-Tag'), 'noindex');
  assert.equal(body.startsWith('# Search results for: "沒有帳號系統"\n'), true);
  assert.equal(firstResult, `## ${ORIGIN}/auth.md`);
  assert.equal(body.includes(String.fromCodePoint(60)), false);
});

test('returns an empty result list when nothing matches', async (t) => {
  mockDocuments(t);
  const response = await search('zzzz-not-a-public-phrase');
  const body = await response.text();
  assert.equal(response.status, 200);
  assert.equal(body.startsWith('# Search results for: "zzzz-not-a-public-phrase"\n'), true);
  assert.ok(body.includes('沒有符合的公開文件。'));
  assert.equal(body.includes('## '), false);
});

test('rejects a missing query before reading documents', async (t) => {
  const fetched = mockDocuments(t);
  const response = await worker.fetch(new Request(SEARCH));
  const body = await response.text();
  assert.equal(response.status, 400);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(body.startsWith('# Search results for: ""\n'), true);
  assert.ok(body.includes('請提供 q 參數。'));
  assert.equal(fetched.length, 0);
});

test('rejects an overlong query before reading documents', async (t) => {
  const fetched = mockDocuments(t);
  const response = await search('a'.repeat(1100));
  const body = await response.text();
  assert.ok(searchUrl('a'.repeat(1100)).search.length > 1024);
  assert.equal(response.status, 400);
  assert.ok(body.includes('查詢超過 200 個字。'));
  assert.equal(body.includes(String.fromCodePoint(60)), false);
  assert.equal(fetched.length, 0);
});

test('accepts a percent-encoded query whose raw query string exceeds 1024 characters', async (t) => {
  mockDocuments(t);
  const query = '台'.repeat(150);
  assert.ok(searchUrl(query).search.length > 1024);
  assert.ok(searchUrl(query).search.length <= 2048);
  const response = await search(query);
  assert.equal(response.status, 200);
  assert.ok((await response.text()).includes('沒有符合的公開文件。'));
});

test('keeps a newline or markup in q on one search heading', async (t) => {
  mockDocuments(t);
  const newline = await search('foo\nbar');
  const newlineBody = await newline.text();
  assert.equal(newlineBody.split('\n').at(0), '# Search results for: "foo bar"');

  const left = String.fromCodePoint(60);
  const right = String.fromCodePoint(62);
  const markup = await search(`${left}script${right}alert(1)${left}/script${right}`);
  const markupBody = await markup.text();
  assert.equal(markupBody.includes(left), false);
  assert.equal(markupBody.split('\n').at(0)?.includes('scriptalert(1)/script'), true);
});

test('accepts QUERY bodies as plain text or JSON and rejects malformed JSON', async (t) => {
  mockDocuments(t);
  const plain = await search(undefined, {
    method: 'QUERY',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    body: '沒有帳號系統',
  });
  assert.equal(plain.status, 200);
  assert.equal(plain.headers.get('Cache-Control'), 'no-store');
  assert.ok((await plain.text()).includes(`${ORIGIN}/auth.md`));

  const json = await search(undefined, {
    method: 'QUERY',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ q: '沒有帳號系統' }),
  });
  assert.equal(json.status, 200);
  assert.ok((await json.text()).includes(`${ORIGIN}/auth.md`));

  const broken = await search(undefined, {
    method: 'QUERY',
    headers: { 'Content-Type': 'application/json' },
    body: '{',
  });
  const brokenBody = await broken.text();
  assert.equal(broken.status, 400);
  assert.ok(brokenBody.includes('查詢內容無法解析。'));
  assert.equal(broken.headers.get('Content-Type'), 'text/markdown; charset=utf-8');
});

test('answers HEAD without a body', async (t) => {
  mockDocuments(t);
  const head = await search('沒有帳號系統', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  assert.equal(head.headers.get('Accept-Query'), 'text/plain, application/json');
});

test('returns markdown when a document is unavailable', async (t) => {
  mockDocuments(t, { failPath: '/auth.md' });
  const unavailable = await search('沒有帳號系統');
  const body = await unavailable.text();
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get('Retry-After'), '60');
  assert.equal(body.startsWith('# Search results for: "沒有帳號系統"\n'), true);
  assert.ok(body.includes('搜尋文件暫時無法讀取。'));
  assert.equal(body.includes(`${String.fromCodePoint(60)}html`), false);
});

test('allows QUERY only on the search path', async (t) => {
  let fetchCalls = 0;
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    return new Response('unexpected');
  };
  t.after(() => {
    globalThis.fetch = previousFetch;
  });

  const options = await worker.fetch(new Request(SEARCH, { method: 'OPTIONS' }));
  const rejected = await worker.fetch(new Request(`${ORIGIN}/`, { method: 'QUERY' }));
  const post = await worker.fetch(new Request(SEARCH, { method: 'POST' }));

  assert.equal(options.status, 204);
  assert.equal(options.headers.get('Access-Control-Allow-Methods'), 'GET, HEAD, OPTIONS, QUERY');
  assert.equal(rejected.status, 405);
  assert.equal(rejected.headers.get('Allow'), 'GET, HEAD, OPTIONS');
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('Allow'), 'GET, HEAD, OPTIONS, QUERY');
  assert.equal(fetchCalls, 0);
});
