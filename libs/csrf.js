const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const DISALLOWED_SIMPLE_CONTENT_TYPES = [
  'application/x-www-form-urlencoded',
  'multipart/form-data',
  'text/plain',
];

function hasSessionCookie(request) {
  const cookieHeader = request?.headers?.get?.('cookie');
  if (typeof cookieHeader !== 'string' || !cookieHeader) return false;
  return (
    /(?:^|;\s*)(?:__Secure-|__Host-)?next-auth\.session-token(?:\.\d+)?=/.test(cookieHeader)
  );
}

function parseOrigin(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  if (rawUrl.trim() === 'null') return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!parsed.host) return null;
    return parsed;
  } catch {
    return null;
  }
}

function getAllowedOrigins(request) {
  const allowed = new Set();
  const requestOrigin = request?.nextUrl?.origin || parseOrigin(request?.url)?.origin;
  if (requestOrigin && requestOrigin !== 'null') {
    allowed.add(requestOrigin);
  }
  const configuredAppUrl = parseOrigin(process.env.NEXT_PUBLIC_APP_URL);
  if (configuredAppUrl) {
    allowed.add(configuredAppUrl.origin);
  }
  return allowed;
}

function matchesHost(candidateUrl, request, allowedOrigins) {
  if (allowedOrigins.has(candidateUrl.origin)) return true;

  // Support reverse-proxy TLS termination where request.url may use http://
  // while the browser sends https://<same-host>.
  const hostHeader = request?.headers?.get?.('host')?.trim().toLowerCase();
  if (!hostHeader) return false;
  if (candidateUrl.host.toLowerCase() !== hostHeader) return false;
  if (process.env.NODE_ENV === 'production') {
    return candidateUrl.protocol === 'https:';
  }
  return true;
}

export function isCsrfExemptPath(pathname) {
  return (
    pathname.startsWith('/api/auth/')
    || pathname === '/api/auth'
    || pathname === '/api/csp-report'
  );
}

/**
 * Validates Origin, Referer, and Sec-Fetch-Site headers for cookie-authenticated
 * mutating API requests to mitigate cross-site request forgery.
 */
export function validateCsrfRequest(request) {
  const method = String(request?.method || 'GET').toUpperCase();
  if (!MUTATING_METHODS.has(method)) return { ok: true };

  const pathname = request?.nextUrl?.pathname || (() => {
    try {
      return new URL(request.url).pathname;
    } catch {
      return '';
    }
  })();
  if (isCsrfExemptPath(pathname)) return { ok: true };

  const contentType = request?.headers?.get?.('content-type')?.split(';')[0]?.trim().toLowerCase() || '';
  if (contentType && DISALLOWED_SIMPLE_CONTENT_TYPES.includes(contentType)) {
    return { ok: false, reason: 'disallowed_content_type', status: 415 };
  }

  const fetchSite = request?.headers?.get?.('sec-fetch-site')?.trim().toLowerCase();
  if (fetchSite === 'cross-site') {
    return { ok: false, reason: 'cross_site_fetch_metadata', status: 403 };
  }

  const allowedOrigins = getAllowedOrigins(request);
  const originHeader = request?.headers?.get?.('origin');
  if (typeof originHeader === 'string' && originHeader.trim() !== '') {
    const parsedOrigin = parseOrigin(originHeader);
    if (!parsedOrigin || !matchesHost(parsedOrigin, request, allowedOrigins)) {
      return { ok: false, reason: 'invalid_origin', status: 403 };
    }
    return { ok: true };
  }

  const refererHeader = request?.headers?.get?.('referer');
  if (typeof refererHeader === 'string' && refererHeader.trim() !== '') {
    const parsedReferer = parseOrigin(refererHeader);
    if (!parsedReferer || !matchesHost(parsedReferer, request, allowedOrigins)) {
      return { ok: false, reason: 'invalid_referer', status: 403 };
    }
    return { ok: true };
  }

  // Cookie-authenticated mutating API calls must carry at least one browser
  // origin or Fetch Metadata signal.
  if (hasSessionCookie(request) && !fetchSite) {
    return { ok: false, reason: 'missing_origin_context', status: 403 };
  }

  return { ok: true };
}
