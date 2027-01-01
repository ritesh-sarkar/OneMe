import { createHash } from 'node:crypto';
import { isIP } from 'node:net';

const rateLimitScript = `
local blocked = 0
local retryAfter = 0
for i, key in ipairs(KEYS) do
  local count = tonumber(redis.call('GET', key)) or 0
  local limit = tonumber(ARGV[i * 2])
  if count >= limit then
    local ttl = redis.call('TTL', key)
    if ttl < 0 then
      ttl = tonumber(ARGV[(i * 2) - 1])
      redis.call('EXPIRE', key, ttl)
    end
    blocked = 1
    if ttl > retryAfter then retryAfter = ttl end
  end
end
if blocked == 1 then
  return { blocked, retryAfter }
end
for i, key in ipairs(KEYS) do
  local count = redis.call('INCR', key)
  if count == 1 then
    redis.call('EXPIRE', key, tonumber(ARGV[(i * 2) - 1]))
  end
end
return { blocked, retryAfter }
`;

function hash(value) {
  return createHash('sha256').update(value).digest('hex');
}

const ALLOWED_PROXY_IP_HEADERS = new Set([
  'x-forwarded-for',
  'x-real-ip',
  'cf-connecting-ip',
  'true-client-ip',
  'fly-client-ip',
]);

function normalizeIpCandidate(rawValue) {
  if (typeof rawValue !== 'string') return null;
  let candidate = rawValue.trim();
  if (!candidate) return null;
  // Normalize IPv4-mapped IPv6 addresses (e.g. ::ffff:203.0.113.8)
  const mappedMatch = candidate.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
  if (mappedMatch) {
    candidate = mappedMatch[1];
  }
  return isIP(candidate) !== 0 ? candidate : null;
}

function parseTrustedProxyHops() {
  const raw = process.env.TRUSTED_PROXY_HOPS;
  if (raw === undefined || raw === '') return 1;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 10) return null;
  return parsed;
}

export function getTrustedClientIp(request) {
  const headers = request?.headers;
  const getHeader = (name) =>
    typeof headers?.get === 'function' ? headers.get(name) : headers?.[name];

  // Development/test environment: use first x-forwarded-for IP if valid, else loopback
  if (process.env.NODE_ENV !== 'production') {
    const devForwarded = getHeader('x-forwarded-for')?.split(',')[0]?.trim();
    return normalizeIpCandidate(devForwarded) || '127.0.0.1';
  }

  // Vercel deployment: strictly trust Vercel's overwritten edge header
  if (process.env.VERCEL === '1') {
    const forwardedFor = getHeader('x-vercel-forwarded-for');
    if (typeof forwardedFor !== 'string') return null;
    const first = forwardedFor.split(',')[0]?.trim();
    return normalizeIpCandidate(first);
  }

  // Self-hosted production: fail closed unless an operator explicitly configures
  // which reverse-proxy header their trusted ingress overwrites or appends.
  const configuredHeader = process.env.TRUSTED_PROXY_IP_HEADER?.trim().toLowerCase();
  if (!configuredHeader || !ALLOWED_PROXY_IP_HEADERS.has(configuredHeader)) {
    return null;
  }

  const headerValue = getHeader(configuredHeader);
  if (typeof headerValue !== 'string' || !headerValue.trim()) return null;

  if (configuredHeader === 'x-forwarded-for') {
    const hops = parseTrustedProxyHops();
    if (!hops) return null;
    const parts = headerValue.split(',').map((part) => part.trim()).filter(Boolean);
    // Select from the right so attacker-supplied leftmost entries cannot spoof the IP
    const targetIndex = parts.length - hops;
    if (targetIndex < 0) return null;
    return normalizeIpCandidate(parts[targetIndex]);
  }

  // Single-value headers must not contain comma-delimited lists
  if (headerValue.includes(',')) return null;
  return normalizeIpCandidate(headerValue);
}

export async function consumeRateLimits(request, policies) {
  const hostname = request?.nextUrl?.hostname || (() => {
    try {
      return new URL(request.url).hostname;
    } catch {
      return '';
    }
  })();
  if (
    process.env.NODE_ENV === 'development' &&
    process.env.VERCEL !== '1' &&
    ['localhost', '127.0.0.1', '::1'].includes(hostname)
  ) {
    return { ok: true, retryAfter: 1 };
  }

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  const ip = getTrustedClientIp(request);

  if (!url || !token) {
    return { ok: false, unavailable: true, reason: 'missing_configuration' };
  }
  if (!ip) {
    return { ok: false, unavailable: true, reason: 'missing_client_ip' };
  }

  const keys = policies.map(({ name, identity }) =>
    `oneme:rate:${name}:${hash(identity)}`,
  );
  const args = policies.flatMap(({ windowSeconds, limit }) => [windowSeconds, limit]);

  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        'EVAL',
        rateLimitScript,
        keys.length,
        ...keys,
        ...args,
      ]),
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });
  } catch (error) {
    console.error('Rate-limit provider request failed.', {
      error: error?.name || 'UnknownError',
      code: typeof error?.code === 'string' ? error.code : undefined,
    });
    return { ok: false, unavailable: true, reason: 'request_failed' };
  }

  if (!response.ok) {
    console.error('Rate-limit provider rejected the request.', { status: response.status });
    return { ok: false, unavailable: true, reason: 'provider_rejected' };
  }

  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    console.error('Rate-limit provider returned invalid JSON.', {
      error: error?.name || 'UnknownError',
    });
    return { ok: false, unavailable: true, reason: 'invalid_json' };
  }

  const result = payload?.result;
  if (!Array.isArray(result) || result.length !== 2) {
    console.error('Rate-limit provider returned an invalid result.');
    return { ok: false, unavailable: true, reason: 'invalid_result' };
  }

  return {
    ok: Number(result[0]) === 0,
    retryAfter: Math.max(1, Number(result[1]) || 1),
  };
}
