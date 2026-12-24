import directoryDocument from './http-message-signatures-directory.json' with { type: 'json' };

const DIRECTORY_MEDIA_TYPE = 'application/http-message-signatures-directory+json';
const DIRECTORY_TAG = 'http-message-signatures-directory';
const SIGNATURE_LABEL = 'sig1';
const SIGNATURE_TTL_SECONDS = 86400;
const SIGNED_CACHE_CONTROL = 'public, max-age=3600';
const UNSIGNED_CACHE_CONTROL = 'public, max-age=300';
const MAX_DIRECTORY_BODY_LENGTH = 8192;
const MAX_PRIVATE_JWK_LENGTH = 4096;
const BASE64URL_32 = /^[A-Za-z0-9_-]{43}$/;
const HOSTNAME = /^[a-z0-9.-]+$/;
const textEncoder = new TextEncoder();

export const HTTP_MESSAGE_SIGNATURES_DIRECTORY_PATH =
  '/.well-known/http-message-signatures-directory';

export const HTTP_MESSAGE_SIGNATURES_DIRECTORY_BODY = `${JSON.stringify(
  directoryDocument,
  null,
  2,
)}\n`;

const publishedKey = readPublishedKey(directoryDocument);

export async function jwkThumbprint(publicX) {
  const canonical = `{"crv":"Ed25519","kty":"OKP","x":${JSON.stringify(publicX)}}`;
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(canonical));
  return base64UrlEncode(new Uint8Array(digest));
}

export async function serveHttpMessageSignaturesDirectory(request, env, nowMs = Date.now()) {
  return buildDirectoryResponse(
    request,
    {
      body: HTTP_MESSAGE_SIGNATURES_DIRECTORY_BODY,
      publicKey: publishedKey,
      privateJwk: readPrivateJwk(env, publishedKey),
    },
    nowMs,
  );
}

export async function buildDirectoryResponse(request, material, nowMs = Date.now()) {
  if (!isPublicDirectoryBody(material.body)) {
    return new Response(null, { status: 500 });
  }

  const headers = directoryHeaders(UNSIGNED_CACHE_CONTROL);
  const signed = await signDirectory(request, material, nowMs);
  if (signed) {
    headers.set('Cache-Control', SIGNED_CACHE_CONTROL);
    headers.set('Content-Digest', signed.contentDigest);
    headers.set('Signature-Input', signed.signatureInput);
    headers.set('Signature', signed.signature);
  }

  return new Response(request.method.toUpperCase() === 'HEAD' ? null : material.body, {
    status: 200,
    headers,
  });
}

async function signDirectory(request, material, nowMs) {
  const authority = new URL(request.url).hostname;
  if (
    !material.publicKey ||
    !material.privateJwk ||
    !Number.isFinite(nowMs) ||
    !HOSTNAME.test(authority)
  ) {
    return null;
  }

  const thumbprint = await jwkThumbprint(material.publicKey.x);
  if (thumbprint !== material.publicKey.kid || material.privateJwk.x !== material.publicKey.x) {
    return null;
  }

  try {
    const privateKey = await crypto.subtle.importKey(
      'jwk',
      {
        kty: 'OKP',
        crv: 'Ed25519',
        x: material.privateJwk.x,
        d: material.privateJwk.d,
      },
      { name: 'Ed25519' },
      false,
      ['sign'],
    );
    const publicKey = await crypto.subtle.importKey(
      'jwk',
      { kty: 'OKP', crv: 'Ed25519', x: material.publicKey.x },
      { name: 'Ed25519' },
      false,
      ['verify'],
    );
    const created = Math.floor(nowMs / 1000);
    const contentDigest = await contentDigestHeader(material.body);
    const nonce = sfString(base64Encode(crypto.getRandomValues(new Uint8Array(64))));
    const params = [
      '("@authority";req "content-digest")',
      `alg=${sfString('ed25519')}`,
      `keyid=${sfString(thumbprint)}`,
      `nonce=${nonce}`,
      `tag=${sfString(DIRECTORY_TAG)}`,
      `created=${created}`,
      `expires=${created + SIGNATURE_TTL_SECONDS}`,
    ].join(';');
    const base = [
      `"@authority";req: ${authority}`,
      `"content-digest": ${contentDigest}`,
      `"@signature-params": ${params}`,
      '',
    ].join('\n');
    const signatureBytes = new Uint8Array(
      await crypto.subtle.sign({ name: 'Ed25519' }, privateKey, textEncoder.encode(base)),
    );
    const verified = await crypto.subtle.verify(
      { name: 'Ed25519' },
      publicKey,
      signatureBytes,
      textEncoder.encode(base),
    );
    if (!verified) {
      return null;
    }

    return {
      contentDigest,
      signatureInput: `${SIGNATURE_LABEL}=${params}`,
      signature: `${SIGNATURE_LABEL}=:${base64Encode(signatureBytes)}:`,
    };
  } catch {
    return null;
  }
}

function directoryHeaders(cacheControl) {
  const headers = new Headers({
    'Cache-Control': cacheControl,
    'Content-Type': DIRECTORY_MEDIA_TYPE,
    'X-Agent-Ready-Worker': 'active',
    'X-Robots-Tag': 'noindex',
  });
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type');
  return headers;
}

function readPublishedKey(document) {
  const keys = Array.isArray(document?.keys) ? document.keys : null;
  const key = keys?.at(0);
  if (
    !key ||
    keys.length !== 1 ||
    key.kty !== 'OKP' ||
    key.crv !== 'Ed25519' ||
    key.use !== 'sig'
  ) {
    return null;
  }
  if (Object.hasOwn(key, 'd') || !BASE64URL_32.test(key.x) || !BASE64URL_32.test(key.kid)) {
    return null;
  }
  return { x: key.x, kid: key.kid };
}

function readPrivateJwk(env, publicKey) {
  const raw = env?.WEB_BOT_AUTH_PRIVATE_JWK;
  if (
    !publicKey ||
    typeof raw !== 'string' ||
    raw.length === 0 ||
    raw.length > MAX_PRIVATE_JWK_LENGTH
  ) {
    return null;
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }
  if (parsed.kty !== 'OKP' || parsed.crv !== 'Ed25519') {
    return null;
  }
  if (!BASE64URL_32.test(parsed.x) || !BASE64URL_32.test(parsed.d) || parsed.x !== publicKey.x) {
    return null;
  }
  return { x: parsed.x, d: parsed.d };
}

function isPublicDirectoryBody(body) {
  if (typeof body !== 'string' || body.length === 0 || body.length > MAX_DIRECTORY_BODY_LENGTH) {
    return false;
  }

  let parsed;
  try {
    parsed = JSON.parse(body);
  } catch {
    return false;
  }
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !Array.isArray(parsed.keys) ||
    parsed.keys.length === 0
  ) {
    return false;
  }
  return parsed.keys.every(
    (key) => key && typeof key === 'object' && !Object.hasOwn(key, 'd'),
  );
}

async function contentDigestHeader(body) {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(body));
  return `sha-256=:${base64Encode(new Uint8Array(digest))}:`;
}

export function sfString(value) {
  const backslash = String.fromCodePoint(92);
  const quote = String.fromCodePoint(34);
  let escaped = '';
  for (const character of value) {
    if (character === backslash || character === quote) {
      escaped += backslash;
    }
    escaped += character;
  }
  return `${quote}${escaped}${quote}`;
}

function base64Encode(bytes) {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCodePoint(byte);
  }
  return btoa(binary);
}

function base64UrlEncode(bytes) {
  return base64Encode(bytes).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}
