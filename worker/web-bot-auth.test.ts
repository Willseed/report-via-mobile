import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import worker from './link-headers.mjs';
import {
  HTTP_MESSAGE_SIGNATURES_DIRECTORY_BODY,
  buildDirectoryResponse,
  jwkThumbprint,
  sfString,
} from './web-bot-auth.mjs';

const DIRECTORY_URL = 'https://tools.pylot.dev/.well-known/http-message-signatures-directory';
const DIRECTORY_MEDIA_TYPE = 'application/http-message-signatures-directory+json';

test('uses the RFC 8037 Ed25519 JWK thumbprint', async () => {
  assert.equal(
    await jwkThumbprint('JrQLj5P_89iXES9-vFgrIy29clF9CC_oPPsw3c5D0bs'),
    'poqkLGiymh_W0uP6PZFw-dvez3QJT5SolqXBCW38r0U',
  );
});

test('quotes structured field strings without leaving raw quotes or backslashes', () => {
  const backslash = String.fromCodePoint(92);
  const quote = String.fromCodePoint(34);
  assert.equal(sfString('ed25519'), `${quote}ed25519${quote}`);
  assert.equal(
    sfString(`${backslash}${quote}`),
    `${quote}${backslash}${backslash}${backslash}${quote}${quote}`,
  );
  assert.equal(sfString('').includes(backslash), false);
});

test('publishes the Ed25519 directory without a private key', async (t) => {
  let fetchCalls = 0;
  mockFetch(t, async () => {
    fetchCalls += 1;
    return new Response('unexpected');
  });

  const fileBody = readFileSync(
    'public/.well-known/http-message-signatures-directory',
    'utf8',
  );
  const response = await worker.fetch(new Request(DIRECTORY_URL));
  const body = await response.text();
  const directory = JSON.parse(body);
  const signingKey = directory.keys.at(0);

  assert.equal(response.status, 200);
  assert.equal(body, fileBody);
  assert.equal(body, HTTP_MESSAGE_SIGNATURES_DIRECTORY_BODY);
  assert.equal(response.headers.get('Content-Type'), DIRECTORY_MEDIA_TYPE);
  assert.equal(response.headers.get('Cache-Control'), 'public, max-age=300');
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
  assert.equal(response.headers.get('Access-Control-Allow-Methods'), 'GET, HEAD, OPTIONS');
  assert.equal(response.headers.get('Access-Control-Allow-Credentials'), null);
  assert.equal(response.headers.get('X-Agent-Ready-Worker'), 'active');
  assert.equal(response.headers.get('X-Robots-Tag'), 'noindex');
  assert.equal(response.headers.get('Signature'), null);
  assert.equal(response.headers.get('Signature-Input'), null);
  assert.equal(signingKey.kty, 'OKP');
  assert.equal(signingKey.crv, 'Ed25519');
  assert.equal(signingKey.use, 'sig');
  assert.equal(Object.hasOwn(signingKey, 'd'), false);
  assert.equal(signingKey.kid, await jwkThumbprint(signingKey.x));
  assert.equal(fetchCalls, 0);

  const head = await worker.fetch(new Request(DIRECTORY_URL, { method: 'HEAD' }));
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  assert.equal(head.headers.get('Content-Type'), DIRECTORY_MEDIA_TYPE);
});

test('keeps the directory public when the signing secret is missing or mismatched', async () => {
  const published = JSON.parse(HTTP_MESSAGE_SIGNATURES_DIRECTORY_BODY);
  const secrets = [
    undefined,
    '{not json',
    JSON.stringify({ kty: 'OKP', crv: 'Ed25519', x: 'A'.repeat(43), d: 'B'.repeat(43) }),
    JSON.stringify({
      kty: 'OKP',
      crv: 'Ed25519',
      x: published.keys.at(0).x,
      d: 'C'.repeat(43),
    }),
    'x'.repeat(5000),
  ];

  for (const secret of secrets) {
    const response = await worker.fetch(new Request(DIRECTORY_URL), {
      WEB_BOT_AUTH_PRIVATE_JWK: secret,
    });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), HTTP_MESSAGE_SIGNATURES_DIRECTORY_BODY);
    assert.equal(response.headers.get('Signature'), null);
    assert.equal(response.headers.get('Content-Digest'), null);
  }
});

test('signs a directory response that a verifier can check', async () => {
  const nowMs = 1_700_000_000_000;
  const material = await ephemeralDirectory();
  const response = await buildDirectoryResponse(
    new Request(DIRECTORY_URL),
    material,
    nowMs,
  );
  const body = await response.text();
  const signatureInput = response.headers.get('Signature-Input');
  const signature = response.headers.get('Signature');
  const contentDigest = response.headers.get('Content-Digest');

  assert.equal(response.status, 200);
  assert.equal(body, material.body);
  assert.equal(response.headers.get('Content-Type'), DIRECTORY_MEDIA_TYPE);
  assert.equal(response.headers.get('Cache-Control'), 'public, max-age=3600');
  assert.equal(contentDigest, `sha-256=:${createHash('sha256').update(body).digest('base64')}:`);
  assert.match(signatureInput, /^sig1=\("@authority";req "content-digest"\);/);
  const params = signatureInput.slice('sig1='.length);
  const signedParams =
    /^\("@authority";req "content-digest"\);alg="ed25519";keyid="([^"]+)";nonce="[A-Za-z0-9+/]+=*";tag="http-message-signatures-directory";created=(\d+);expires=(\d+)$/;
  const match = params.match(signedParams);
  assert.ok(match);
  assert.equal(match[1], material.publicKey.kid);
  assert.equal(Number(match[2]), 1700000000);
  assert.equal(Number(match[3]), 1700000000 + 86400);
  assert.match(signature, /^sig1=:[A-Za-z0-9+/]+=*:$/);

  const base = [
    '"@authority";req: tools.pylot.dev',
    `"content-digest": ${contentDigest}`,
    `"@signature-params": ${params}`,
    '',
  ].join('\n');
  const publicKey = await crypto.subtle.importKey(
    'jwk',
    { kty: 'OKP', crv: 'Ed25519', x: material.publicKey.x },
    { name: 'Ed25519' },
    false,
    ['verify'],
  );
  const signatureBytes = Buffer.from(signature.slice('sig1=:'.length, -1), 'base64');
  assert.equal(
    await crypto.subtle.verify(
      { name: 'Ed25519' },
      publicKey,
      signatureBytes,
      Buffer.from(base),
    ),
    true,
  );
  assert.equal(
    await crypto.subtle.verify(
      { name: 'Ed25519' },
      publicKey,
      signatureBytes,
      Buffer.from(base.replace('tools.pylot.dev', 'example.com')),
    ),
    false,
  );
});

test('does not serve a directory that contains a private key', async () => {
  const response = await buildDirectoryResponse(new Request(DIRECTORY_URL), {
    body: `${JSON.stringify({
      keys: [
        {
          kty: 'OKP',
          crv: 'Ed25519',
          x: 'a'.repeat(43),
          d: 'b'.repeat(43),
        },
      ],
    })}\n`,
    publicKey: null,
    privateJwk: null,
  });

  assert.equal(response.status, 500);
  assert.equal(await response.text(), '');
});

async function ephemeralDirectory() {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const kid = await jwkThumbprint(publicJwk.x);
  const body = `${JSON.stringify(
    {
      keys: [
        {
          kty: 'OKP',
          crv: 'Ed25519',
          x: publicJwk.x,
          kid,
          use: 'sig',
        },
      ],
    },
    null,
    2,
  )}\n`;
  return {
    body,
    publicKey: { x: publicJwk.x, kid },
    privateJwk: { x: privateJwk.x, d: privateJwk.d },
  };
}

function mockFetch(t, handler) {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = handler;
  t.after(() => {
    globalThis.fetch = previousFetch;
  });
}
