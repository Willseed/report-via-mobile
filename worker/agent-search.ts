export const AGENT_SEARCH_PATH = '/.well-known/search';
export const AGENT_SEARCH_QUERY_LIMIT = 2048;

const SEARCH_ALLOW = 'GET, HEAD, OPTIONS, QUERY';
const ACCEPT_QUERY = 'text/plain, application/json';
const MARKDOWN_TYPE = 'text/markdown; charset=utf-8';
const MAX_NORMALIZED_QUERY_LENGTH = 200;
const MAX_QUERY_BODY_LENGTH = 4096;
const MAX_DOCUMENT_LENGTH = 200000;
const RESULT_LIMIT = 5;
const EXCERPT_LENGTH = 240;
const EXCERPT_BEFORE = 80;
const PUBLIC_RESULT_ORIGIN = 'https://tools.pylot.dev';

export async function serveAgentSearch(request, url) {
  const method = request.method.toUpperCase();
  if (method === 'OPTIONS') {
    return searchPreflight();
  }
  if (method !== 'GET' && method !== 'HEAD' && method !== 'QUERY') {
    return searchFailure(405, '', '不支援這個方法。');
  }

  const rawQuery = await readRawQuery(request, url, method);
  if (rawQuery.error) {
    return searchFailure(400, '', rawQuery.error);
  }

  const query = normalizeQuery(rawQuery.value);
  if (query.length === 0) {
    return searchFailure(400, '', '請提供 q 參數。');
  }
  if (query.length > MAX_NORMALIZED_QUERY_LENGTH) {
    return searchFailure(400, query.slice(0, MAX_NORMALIZED_QUERY_LENGTH), '查詢超過 200 個字。');
  }

  const documents = await loadDocuments();
  if (!documents) {
    return searchFailure(503, query, '搜尋文件暫時無法讀取。', '60');
  }

  const body = renderSearch(query, rankDocuments(documents, query), PUBLIC_RESULT_ORIGIN);
  const cacheControl = method === 'QUERY' ? 'no-store' : 'public, max-age=60';
  return searchResponse(200, method === 'HEAD' ? null : body, cacheControl);
}

async function readRawQuery(request, url, method) {
  if (method === 'GET' || method === 'HEAD') {
    return { value: url.searchParams.get('q') ?? '' };
  }
  return readQueryBody(request);
}

async function readQueryBody(request) {
  const contentType = request.headers.get('Content-Type') ?? '';
  const mediaType = contentType.split(';').at(0)?.trim().toLowerCase() ?? '';
  const raw = await request.text();
  const supported = mediaType === 'text/plain' || mediaType === 'application/json';
  if (raw.length > MAX_QUERY_BODY_LENGTH || !supported) {
    return { error: '查詢內容無法解析。' };
  }
  if (mediaType === 'text/plain') {
    return { value: raw };
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { error: '查詢內容無法解析。' };
  }
  const isRecord = Boolean(parsed) && typeof parsed === 'object' && !Array.isArray(parsed);
  const queryText = isRecord ? parsed.q : undefined;
  if (typeof queryText !== 'string') {
    return { error: '查詢內容無法解析。' };
  }
  return { value: queryText };
}

function normalizeQuery(raw) {
  let cleaned = '';
  for (const character of raw) {
    const code = character.codePointAt(0);
    if (code < 32 || code === 127) {
      cleaned += ' ';
      continue;
    }
    if (character === '<' || character === '>') {
      continue;
    }
    cleaned += character;
  }
  return cleaned.trim().replaceAll(/\s+/g, ' ');
}

async function loadDocuments() {
  const loaded = await Promise.all([
    loadIndexDocument(),
    loadAuthDocument(),
    loadGuideDocument(),
    loadSkillDocument(),
  ]);
  if (loaded.includes(null)) {
    return null;
  }
  return loaded;
}

function markdownInit() {
  return {
    method: 'GET',
    headers: new Headers({ Accept: 'text/markdown' }),
    redirect: 'manual',
  };
}

function plainInit() {
  return {
    method: 'GET',
    headers: new Headers({ Accept: 'text/plain' }),
    redirect: 'manual',
  };
}

function loadIndexDocument() {
  return fetch('https://tools.pylot.dev/index.md', markdownInit())
    .then((response) => readDocument('/index.md', response))
    .then((document) => document, () => null);
}

function loadAuthDocument() {
  return fetch('https://tools.pylot.dev/auth.md', markdownInit())
    .then((response) => readDocument('/auth.md', response))
    .then((document) => document, () => null);
}

function loadGuideDocument() {
  return fetch('https://tools.pylot.dev/llms.txt', plainInit())
    .then((response) => readDocument('/llms.txt', response))
    .then((document) => document, () => null);
}

function loadSkillDocument() {
  return fetch(
    'https://tools.pylot.dev/.well-known/agent-skills/report-via-mobile/SKILL.md',
    markdownInit(),
  )
    .then((response) =>
      readDocument('/.well-known/agent-skills/report-via-mobile/SKILL.md', response),
    )
    .then((document) => document, () => null);
}

function readDocument(path, response) {
  if (!response.ok) {
    return null;
  }
  return response.text().then((text) => {
    const limited = text.length > MAX_DOCUMENT_LENGTH ? text.slice(0, MAX_DOCUMENT_LENGTH) : text;
    return { path, text: limited };
  });
}

function rankDocuments(documents, query) {
  const ranked = [];
  for (const document of documents) {
    const score = scoreDocument(document.text, query);
    if (score === 0) {
      continue;
    }
    ranked.push({
      path: document.path,
      score,
      excerpt: excerptAround(document.text, query),
    });
  }
  ranked.sort((left, right) => right.score - left.score || left.path.localeCompare(right.path));
  return ranked.slice(0, RESULT_LIMIT);
}

function scoreDocument(text, query) {
  const phraseScore = countOccurrences(text, query);
  if (phraseScore > 0) {
    return phraseScore * 10;
  }
  const tokens = query.split(' ').filter((token) => token.length >= 2);
  if (tokens.length < 2) {
    return 0;
  }
  let total = 0;
  for (const token of tokens) {
    const count = countOccurrences(text, token);
    if (count === 0) {
      return 0;
    }
    total += count;
  }
  return total;
}

function countOccurrences(text, query) {
  if (query.length === 0) {
    return 0;
  }
  const source = text.toLowerCase();
  const target = query.toLowerCase();
  let count = 0;
  let index = 0;
  while (index < source.length) {
    const found = source.indexOf(target, index);
    if (found === -1) {
      return count;
    }
    count += 1;
    index = found + target.length;
  }
  return count;
}

function excerptAround(text, query) {
  const source = text.toLowerCase();
  const needle = firstNeedle(source, query);
  const found = source.indexOf(needle);
  const start = Math.max(0, (found === -1 ? 0 : found) - EXCERPT_BEFORE);
  return cleanExcerpt(text.slice(start, start + EXCERPT_LENGTH));
}

function firstNeedle(source, query) {
  const phrase = query.toLowerCase();
  if (source.includes(phrase)) {
    return phrase;
  }
  for (const token of phrase.split(' ')) {
    if (token.length >= 2 && source.includes(token)) {
      return token;
    }
  }
  return phrase;
}

function cleanExcerpt(slice) {
  let cleaned = '';
  for (const character of slice) {
    const code = character.codePointAt(0);
    if (character === '<' || character === '>') {
      continue;
    }
    cleaned += code < 32 || code === 127 ? ' ' : character;
  }
  return cleaned.replaceAll(/\s+/g, ' ').trim();
}

function renderSearch(query, results, origin) {
  const lines = [heading(query), ''];
  if (results.length === 0) {
    lines.push('沒有符合的公開文件。', '');
  }
  for (const result of results) {
    lines.push(`## ${origin}${result.path}`, '', result.excerpt, '');
  }
  return `${lines.join('\n').trim()}\n`;
}

function heading(query) {
  return `# Search results for: "${query.replaceAll('"', "'")}"`;
}

function searchFailure(status, query, message, retryAfter) {
  const headers = searchHeaders('no-store');
  if (retryAfter) {
    headers.set('Retry-After', retryAfter);
  }
  return new Response(`${heading(query)}\n\n${message}\n`, { status, headers });
}

function searchResponse(status, body, cacheControl) {
  return new Response(body, { status, headers: searchHeaders(cacheControl) });
}

function searchHeaders(cacheControl) {
  return new Headers({
    Allow: SEARCH_ALLOW,
    'Accept-Query': ACCEPT_QUERY,
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': SEARCH_ALLOW,
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': cacheControl,
    'Content-Type': MARKDOWN_TYPE,
    'X-Agent-Ready-Worker': 'active',
    'X-Robots-Tag': 'noindex',
  });
}

function searchPreflight() {
  return new Response(null, {
    status: 204,
    headers: new Headers({
      Allow: SEARCH_ALLOW,
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': SEARCH_ALLOW,
      'Access-Control-Allow-Origin': '*',
      'Content-Length': '0',
    }),
  });
}
