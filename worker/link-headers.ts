import aiCatalog from '../public/.well-known/ai-catalog.json' with { type: 'json' };
import poppyDocument from '../public/.well-known/poppy.json' with { type: 'json' };
import siteCopy from '../site-copy.json' with { type: 'json' };
import {
  HTTP_MESSAGE_SIGNATURES_DIRECTORY_PATH,
  serveHttpMessageSignaturesDirectory,
} from './web-bot-auth.mjs';
import {
  AGENT_SEARCH_PATH,
  AGENT_SEARCH_QUERY_LIMIT,
  serveAgentSearch,
} from './agent-search.mjs';

const LINK_TARGET_START = String.fromCodePoint(60);
const LINK_TARGET_END = String.fromCodePoint(62);
const BACKSLASH = String.fromCodePoint(92);

const PUBLIC_ORIGIN = siteCopy.url.replace(/\/$/, '');
const PUBLIC_HOSTNAME = new URL(PUBLIC_ORIGIN).hostname;
const HOMEPAGE_PATHS = new Set(['/', '/index.html']);
const MARKDOWN_HOMEPAGE_PATH = '/index.md';
const MARKDOWN_MEDIA_TYPE = 'text/markdown';
const WEB_PAGE_MEDIA_TYPE = 'text/html';
const AI_CATALOG_PATH = '/.well-known/ai-catalog.json';
const ARD_MANIFEST_PATH = '/.well-known/ard.json';
const SKILL_PATH = '/.well-known/agent-skills/report-via-mobile/SKILL.md';
const ARD_MANIFEST_METADATA = `${JSON.stringify(aiCatalog, null, 2)}\n`;
const ARD_DISCOVERY_DOCUMENT = Object.freeze({
  body: ARD_MANIFEST_METADATA,
  contentType: 'application/json; charset=utf-8',
  cacheControl: 'public, max-age=3600',
  allowCrossOrigin: true,
});
const OAUTH_PROTECTED_RESOURCE_PATH = '/.well-known/oauth-protected-resource';
const OAUTH_AUTHORIZATION_SERVER_PATH = '/.well-known/oauth-authorization-server';
const POPPY_PATH = '/.well-known/poppy.json';
const POPPY_METADATA = `${JSON.stringify(poppyDocument, null, 2)}\n`;
const POPPY_DISCOVERY_DOCUMENT = Object.freeze({
  body: POPPY_METADATA,
  contentType: 'application/json; charset=utf-8',
  cacheControl: 'public, max-age=3600',
  allowCrossOrigin: true,
});
const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const CORS_ALLOWED_METHODS = 'GET, HEAD, OPTIONS';
const SAFE_FORWARD_REQUEST_HEADERS = Object.freeze([
  'accept',
  'accept-encoding',
  'accept-language',
  'if-match',
  'if-modified-since',
  'if-none-match',
  'if-unmodified-since',
]);
const MAX_FORWARD_HEADER_VALUE_LENGTH = 1024;
const MAX_QUERY_LENGTH = 1024;
const MAX_ACCEPT_HEADER_LENGTH = 2048;
const MAX_ACCEPT_RANGES = 32;
const MAX_VARY_HEADER_LENGTH = 512;
const MAX_VARY_VALUES = 16;
const MEDIA_TOKEN_PATTERN = /^[a-z0-9!#$&^_.+-]+$/i;
const HEADER_TOKEN_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const SCRIPT_HASH_PATTERN = /'sha256-[A-Za-z0-9+/]+=*'/g;
const AUTO_CSP_META_PATTERN = /<meta\b[^>]*\bhttp-equiv="Content-Security-Policy"[^>]*\bcontent="([^"]+)"/i;
const STYLE_CSP_META_PATTERN = /<meta\b[^>]*\bname="csp-style-hashes"[^>]*\bcontent="([^"]*)"/i;
const STYLE_HASH_LIST_PATTERN = /^'sha256-[A-Za-z0-9+/]{43}='(?: 'sha256-[A-Za-z0-9+/]{43}=')*$/;
const REPLACED_CSP_DIRECTIVE_PATTERN =
  /^(?:default-src|script-src(?:-elem|-attr)?|object-src|base-uri)(?:\s|$)/i;
const STYLE_CSP_DIRECTIVE_PATTERN = /^style-src(?:-elem|-attr)?(?:\s|$)/i;
export const DEFAULT_CSP_DIRECTIVES = [
  "default-src 'none'",
  "font-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self' https://nominatim.openstreetmap.org",
  "form-action 'self'",
  "frame-ancestors 'none'",
];

const DISCOVERY_LINKS = [
  {
    target: AI_CATALOG_PATH,
    rel: 'ai-catalog',
    type: 'application/json',
  },
  {
    target: ARD_MANIFEST_PATH,
    rel: 'ard',
    type: 'application/json',
  },
  {
    target: '/.well-known/api-catalog',
    rel: 'api-catalog',
    type: 'application/linkset+json',
  },
  {
    target: POPPY_PATH,
    rel: 'describedby',
    type: 'application/json',
  },
  {
    target: OAUTH_PROTECTED_RESOURCE_PATH,
    rel: 'describedby',
    type: 'application/json',
  },
  {
    target: OAUTH_AUTHORIZATION_SERVER_PATH,
    rel: 'service-desc',
    type: 'application/json',
  },
  {
    target: '/.well-known/agent-skills/index.json',
    rel: 'service-desc',
    type: 'application/json',
  },
  {
    target: '/.well-known/mcp/server-card.json',
    rel: 'service-desc',
    type: 'application/json',
  },
  {
    target: MARKDOWN_HOMEPAGE_PATH,
    rel: 'alternate service-doc',
    type: MARKDOWN_MEDIA_TYPE,
  },
  {
    target: '/llms.txt',
    rel: 'alternate',
    type: 'text/plain',
  },
  {
    target: '/manifest.webmanifest',
    rel: 'manifest',
    type: 'application/manifest+json',
  },
  {
    target: '/auth.md',
    rel: 'service-doc',
    type: MARKDOWN_MEDIA_TYPE,
  },
  {
    target: 'https://github.com/Willseed/report-via-mobile',
    rel: 'service-doc',
    type: WEB_PAGE_MEDIA_TYPE,
  },
];

const MARKDOWN_DISCOVERY_LINKS = [
  {
    target: `${PUBLIC_ORIGIN}/`,
    rel: 'canonical',
    type: WEB_PAGE_MEDIA_TYPE,
  },
  ...DISCOVERY_LINKS,
];

const CORS_DOCUMENT_PATHS = new Set(['/auth.md', '/index.md', '/llms.txt']);
const NON_INDEXABLE_DOCUMENT_PATHS = new Set(['/auth.md', '/llms.txt']);

const STATIC_CONTENT_TYPES = new Map([
  [AI_CATALOG_PATH, 'application/json; charset=utf-8'],
  [ARD_MANIFEST_PATH, 'application/json; charset=utf-8'],
  ['/.well-known/api-catalog', 'application/linkset+json; charset=utf-8'],
  [POPPY_PATH, 'application/json; charset=utf-8'],
  [
    HTTP_MESSAGE_SIGNATURES_DIRECTORY_PATH,
    'application/http-message-signatures-directory+json',
  ],
  [OAUTH_PROTECTED_RESOURCE_PATH, 'application/json; charset=utf-8'],
  [OAUTH_AUTHORIZATION_SERVER_PATH, 'application/json; charset=utf-8'],
  ['/.well-known/agent-skills/index.json', 'application/json; charset=utf-8'],
  [SKILL_PATH, 'text/markdown; charset=utf-8'],
  ['/.well-known/mcp/server-card.json', 'application/json; charset=utf-8'],
  ['/auth.md', 'text/markdown; charset=utf-8'],
  ['/llms.txt', 'text/plain; charset=utf-8'],
  [MARKDOWN_HOMEPAGE_PATH, 'text/markdown; charset=utf-8'],
]);

const STATIC_DOCUMENTS = new Map([
  [AI_CATALOG_PATH, ARD_DISCOVERY_DOCUMENT],
  [ARD_MANIFEST_PATH, ARD_DISCOVERY_DOCUMENT],
  [POPPY_PATH, POPPY_DISCOVERY_DOCUMENT],
]);

export default {
  async fetch(request, env) {
    const url = normalizeRequestUrl(request);

    if (!url) {
      return notFoundResponse();
    }

    if (url.pathname === AGENT_SEARCH_PATH) {
      return serveAgentSearch(request, url);
    }

    if (!isSafeMethod(request.method)) {
      return methodNotAllowedResponse();
    }

    if (request.method.toUpperCase() === 'OPTIONS') {
      return isCorsDocumentPath(url.pathname)
        ? corsPreflightResponse()
        : methodNotAllowedResponse();
    }

    if (url.pathname === HTTP_MESSAGE_SIGNATURES_DIRECTORY_PATH) {
      return serveHttpMessageSignaturesDirectory(request, env);
    }

    const staticDocumentResponse = serveStaticDocument(request, url.pathname);

    if (staticDocumentResponse) {
      return staticDocumentResponse;
    }

    if (shouldServeMarkdownHomepage(request, url.pathname)) {
      return fetchMarkdownHomepage(request.method);
    }

    const response = await fetchStaticAsset(request, url);

    if (!shouldDecorateResponse(url.pathname)) {
      return responseWithoutCors(response, request.method);
    }

    const headers = new Headers(response.headers);
    const contentType = STATIC_CONTENT_TYPES.get(url.pathname);

    if (contentType) {
      headers.set('Content-Type', contentType);
    }

    if (
      url.pathname === OAUTH_PROTECTED_RESOURCE_PATH ||
      url.pathname === OAUTH_AUTHORIZATION_SERVER_PATH
    ) {
      headers.set('X-Agent-Ready-Worker', 'active');
    }

    if (isCorsDocumentPath(url.pathname)) {
      setCorsHeaders(headers);
    } else {
      clearCorsHeaders(headers);
    }

    if (HOMEPAGE_PATHS.has(url.pathname)) {
      setLinkHeader(headers, DISCOVERY_LINKS);
      appendVaryHeader(headers, 'Accept');
      await setHtmlContentSecurityPolicy(response, headers, request.method);
    }

    if (url.pathname === MARKDOWN_HOMEPAGE_PATH) {
      setLinkHeader(headers, MARKDOWN_DISCOVERY_LINKS);
    }

    if (isNonIndexablePath(url.pathname)) {
      headers.set('X-Robots-Tag', 'noindex');
    }

    return cloneResponse(response, headers);
  },
};

function normalizeRequestUrl(request) {
  let url;

  try {
    url = new URL(request.url);
  } catch {
    return null;
  }

  if (
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    url.hostname.toLowerCase() !== PUBLIC_HOSTNAME ||
    url.search.length > queryLengthLimit(url.pathname) ||
    hasUnsafePathSegment(url.pathname)
  ) {
    return null;
  }

  const normalizedUrl = new URL(PUBLIC_ORIGIN);
  normalizedUrl.pathname = url.pathname;
  normalizedUrl.search = url.search;
  return normalizedUrl;
}

function queryLengthLimit(pathname) {
  return pathname === AGENT_SEARCH_PATH ? AGENT_SEARCH_QUERY_LIMIT : MAX_QUERY_LENGTH;
}

function hasUnsafePathSegment(pathname) {
  let currentPathname = pathname;

  try {
    for (let index = 0; index < 2; index += 1) {
      const decodedPathname = decodeURIComponent(currentPathname);

      if (decodedPathname.split('/').some((segment) => segment === '.' || segment === '..')) {
        return true;
      }

      if (decodedPathname === currentPathname) {
        return false;
      }

      currentPathname = decodedPathname;
    }

    return false;
  } catch {
    return true;
  }
}

function shouldDecorateResponse(pathname) {
  return (
    HOMEPAGE_PATHS.has(pathname) ||
    STATIC_CONTENT_TYPES.has(pathname) ||
    isCorsDocumentPath(pathname)
  );
}

function isCorsDocumentPath(pathname) {
  return CORS_DOCUMENT_PATHS.has(pathname) || pathname.startsWith('/.well-known/');
}

function isNonIndexablePath(pathname) {
  return NON_INDEXABLE_DOCUMENT_PATHS.has(pathname) || pathname.startsWith('/.well-known/');
}

function shouldServeMarkdownHomepage(request, pathname) {
  return HOMEPAGE_PATHS.has(pathname) && prefersMarkdown(request.headers.get('Accept'));
}

function isSafeMethod(method) {
  return ALLOWED_METHODS.has(method.toUpperCase());
}

function fetchStaticAsset(request, url) {
  return fetch(
    new Request(url, {
      method: request.method.toUpperCase(),
      headers: safeForwardHeaders(request.headers),
      redirect: 'manual',
    }),
  );
}

function serveStaticDocument(request, pathname) {
  const document = STATIC_DOCUMENTS.get(pathname);

  if (!document) {
    return null;
  }

  const headers = new Headers({
    'Cache-Control': document.cacheControl ?? 'max-age=600',
    'Content-Type': document.contentType,
    'X-Agent-Ready-Worker': 'active',
    'X-Robots-Tag': 'noindex',
  });

  if (document.allowCrossOrigin) {
    setCorsHeaders(headers);
  }

  return new Response(request.method.toUpperCase() === 'HEAD' ? null : document.body, {
    status: 200,
    headers,
  });
}

async function fetchMarkdownHomepage(method) {
  const response = await fetch(
    new Request(new URL(MARKDOWN_HOMEPAGE_PATH, PUBLIC_ORIGIN), {
      method: method.toUpperCase(),
      headers: new Headers({ Accept: MARKDOWN_MEDIA_TYPE }),
      redirect: 'manual',
    }),
  );
  const headers = new Headers(response.headers);

  headers.set('Content-Type', 'text/markdown; charset=utf-8');
  headers.set('Content-Location', MARKDOWN_HOMEPAGE_PATH);
  setCorsHeaders(headers);
  setLinkHeader(headers, MARKDOWN_DISCOVERY_LINKS);
  appendVaryHeader(headers, 'Accept');

  return new Response(method.toUpperCase() === 'HEAD' ? null : response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function cloneResponse(response, headers) {
  // Include the worker script: an isolated page must retain Service Worker support.
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function setHtmlContentSecurityPolicy(response, headers, method) {
  if (
    (response.status !== 200 && response.status !== 404) ||
    method.toUpperCase() !== 'GET' ||
    !headers.get('Content-Type')?.toLowerCase().startsWith(WEB_PAGE_MEDIA_TYPE)
  ) {
    return;
  }

  const policy = createHtmlContentSecurityPolicy(
    await response.clone().text(),
    headers.get('Content-Security-Policy') ?? '',
  );
  if (policy) headers.set('Content-Security-Policy', policy);
}

// The local DAST server uses the same policy builder as the deployed Worker.
export function createHtmlContentSecurityPolicy(html, existingPolicy = '') {
  const autoCsp = html.match(AUTO_CSP_META_PATTERN)?.[1];
  const scriptDirective = autoCsp
    ?.split(';')
    .map((directive) => directive.trim())
    .find((directive) => directive.startsWith('script-src '));
  const hashes = [...new Set(scriptDirective?.match(SCRIPT_HASH_PATTERN) ?? [])];
  if (hashes.length === 0) return null;

  const styleHashList = html.match(STYLE_CSP_META_PATTERN)?.[1];
  // This compatibility branch keeps the previous release working while the Worker
  // deploys before Pages. Every new production build and DAST run requires hashes.
  // A present but invalid manifest must never enable the legacy allowance.
  const styleSources = ["'self'"];
  if (styleHashList && STYLE_HASH_LIST_PATTERN.test(styleHashList)) styleSources.push(styleHashList);
  const styleDirectives =
    styleHashList === undefined
      ? ["style-src 'self' 'unsafe-inline'"]
      : [
          `style-src ${styleSources.join(' ')}`,
          "style-src-attr 'none'",
        ];

  const scriptSources = [...hashes, "'self'"];
  const existingDirectives = existingPolicy
    .split(';')
    .map((directive) => directive.trim())
    .filter(
      (directive) =>
        directive &&
        !REPLACED_CSP_DIRECTIVE_PATTERN.test(directive) &&
        !STYLE_CSP_DIRECTIVE_PATTERN.test(directive),
    );
  const existingNames = new Set(
    existingDirectives.map((directive) => directive.split(/\s/, 1)[0].toLowerCase()),
  );
  const missingDefaults = DEFAULT_CSP_DIRECTIVES.filter(
    (directive) => !existingNames.has(directive.split(/\s/, 1)[0]),
  );

  return [
    ...existingDirectives,
    ...missingDefaults,
    ...styleDirectives,
    `script-src ${scriptSources.join(' ')}`,
    "script-src-attr 'none'",
    "object-src 'none'",
    "base-uri 'self'",
  ].join('; ');
}

async function responseWithoutCors(response, method) {
  const headers = new Headers(response.headers);
  clearCorsHeaders(headers);
  await setHtmlContentSecurityPolicy(response, headers, method);
  return cloneResponse(response, headers);
}

function safeForwardHeaders(requestHeaders) {
  const headers = new Headers();

  for (const headerName of SAFE_FORWARD_REQUEST_HEADERS) {
    const value = requestHeaders.get(headerName);

    if (isSafeForwardHeaderValue(value)) {
      headers.set(headerName, value);
    }
  }

  return headers;
}

function isSafeForwardHeaderValue(value) {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_FORWARD_HEADER_VALUE_LENGTH &&
    !value.includes('\r') &&
    !value.includes('\n')
  );
}

function notFoundResponse() {
  return new Response('Not found', {
    status: 404,
    headers: new Headers({ 'Content-Type': 'text/plain; charset=utf-8' }),
  });
}

function corsPreflightResponse() {
  const headers = new Headers({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': CORS_ALLOWED_METHODS,
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Length': '0',
  });
  headers.delete('Access-Control-Allow-Credentials');
  return new Response(null, { status: 204, headers });
}

function setCorsHeaders(headers) {
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Access-Control-Allow-Methods', CORS_ALLOWED_METHODS);
  headers.set('Access-Control-Allow-Headers', 'Content-Type');
  headers.delete('Access-Control-Allow-Credentials');
}

function clearCorsHeaders(headers) {
  headers.delete('Access-Control-Allow-Origin');
  headers.delete('Access-Control-Allow-Methods');
  headers.delete('Access-Control-Allow-Headers');
  headers.delete('Access-Control-Allow-Credentials');
}

function methodNotAllowedResponse() {
  return new Response('Method not allowed', {
    status: 405,
    headers: new Headers({
      Allow: 'GET, HEAD, OPTIONS',
      'Content-Type': 'text/plain; charset=utf-8',
    }),
  });
}

function setLinkHeader(headers, links) {
  headers.set('Link', links.map(formatLink).join(', '));
}

function appendVaryHeader(headers, headerName) {
  const existingValues = parseSafeVaryValues(headers.get('Vary'));
  const normalizedHeaderName = headerName.toLowerCase();

  const alreadyVaries = existingValues.some(
    (value) => value.toLowerCase() === '*' || value.toLowerCase() === normalizedHeaderName,
  );

  if (alreadyVaries) {
    headers.set('Vary', existingValues.join(', '));
    return;
  }

  headers.set('Vary', [...existingValues, headerName].join(', '));
}

function parseSafeVaryValues(varyHeader) {
  if (!varyHeader || varyHeader.length > MAX_VARY_HEADER_LENGTH) {
    return [];
  }

  return varyHeader
    .split(',')
    .slice(0, MAX_VARY_VALUES)
    .map((part) => part.trim())
    .filter((part) => HEADER_TOKEN_PATTERN.test(part));
}

function formatLink({ target, rel, type }) {
  return [
    `${LINK_TARGET_START}${target}${LINK_TARGET_END}`,
    `rel="${escapeLinkParameter(rel)}"`,
    `type="${escapeLinkParameter(type)}"`,
  ].join('; ');
}

function escapeLinkParameter(value) {
  return value.replaceAll(BACKSLASH, String.raw`\\`).replaceAll('"', String.raw`\"`);
}

function prefersMarkdown(acceptHeader) {
  if (!acceptHeader || acceptHeader.length > MAX_ACCEPT_HEADER_LENGTH) {
    return false;
  }

  const acceptedTypes = parseAcceptHeader(acceptHeader);
  const explicitMarkdown = acceptedTypes.some(
    (entry) => entry.type === 'text' && entry.subtype === 'markdown' && entry.quality > 0,
  );

  if (!explicitMarkdown) {
    return false;
  }

  const markdown = getMediaPreference(acceptedTypes, 'text', 'markdown');
  const webPage = getMediaPreference(acceptedTypes, 'text', 'html');

  if (!markdown || markdown.quality <= 0) {
    return false;
  }

  if (!webPage || webPage.quality <= 0) {
    return true;
  }

  if (markdown.quality !== webPage.quality) {
    return markdown.quality > webPage.quality;
  }

  if (markdown.specificity !== webPage.specificity) {
    return markdown.specificity > webPage.specificity;
  }

  return markdown.index <= webPage.index;
}

function parseAcceptHeader(acceptHeader) {
  return acceptHeader
    .split(',')
    .slice(0, MAX_ACCEPT_RANGES)
    .map((entry, index) => parseAcceptEntry(entry, index))
    .filter((entry) => entry !== undefined);
}

function parseAcceptEntry(entry, index) {
  const [mediaRange, ...parameters] = entry.split(';').map((part) => part.trim());
  const [type, subtype, extra] = mediaRange.toLowerCase().split('/');

  if (extra !== undefined || !isSupportedMediaToken(type) || !isSupportedMediaToken(subtype)) {
    return undefined;
  }

  return {
    type,
    subtype,
    quality: parseQuality(parameters),
    specificity: getSpecificity(type, subtype),
    index,
  };
}

function isSupportedMediaToken(value) {
  return value === '*' || MEDIA_TOKEN_PATTERN.test(value);
}

function parseQuality(parameters) {
  for (const parameter of parameters.slice(0, 8)) {
    const separatorIndex = parameter.indexOf('=');

    if (separatorIndex === -1) {
      continue;
    }

    const key = parameter.slice(0, separatorIndex).trim().toLowerCase();

    if (key !== 'q') {
      continue;
    }

    return normalizeQuality(parameter.slice(separatorIndex + 1));
  }

  return 1;
}

function normalizeQuality(rawValue) {
  const trimmedValue = rawValue.trim();
  const unquotedValue =
    trimmedValue.startsWith('"') && trimmedValue.endsWith('"')
      ? trimmedValue.slice(1, -1)
      : trimmedValue;
  const quality = Number(unquotedValue.trim());

  if (!Number.isFinite(quality)) {
    return 0;
  }

  return Math.min(1, Math.max(0, quality));
}

function getMediaPreference(acceptedTypes, type, subtype) {
  return acceptedTypes
    .filter((entry) => mediaRangeMatches(entry, type, subtype))
    .sort(
      (left, right) =>
        right.specificity - left.specificity ||
        right.quality - left.quality ||
        left.index - right.index,
    )[0];
}

function mediaRangeMatches(entry, type, subtype) {
  const typeMatches = entry.type === '*' || entry.type === type;
  const subtypeMatches = entry.subtype === '*' || entry.subtype === subtype;

  return typeMatches && subtypeMatches;
}

function getSpecificity(type, subtype) {
  if (type === '*') {
    return 0;
  }

  if (subtype === '*') {
    return 1;
  }

  return 2;
}
