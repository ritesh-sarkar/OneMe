import { NextResponse } from 'next/server';
import { extractSanitizedCspReports } from '@/libs/csp-report';
import { consumeRateLimits, getTrustedClientIp } from '@/libs/rate-limit';
import { readJsonBody } from '@/libs/request-body';

export const runtime = 'nodejs';

const MAX_CSP_REPORT_BYTES = 4 * 1024;
const RESPONSE_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

export async function POST(request) {
  const clientIp = getTrustedClientIp(request);
  if (!clientIp) {
    return new NextResponse(null, { status: 503, headers: RESPONSE_HEADERS });
  }

  const limit = await consumeRateLimits(request, [
    { name: 'csp-report-ip', identity: clientIp, windowSeconds: 60, limit: 30 },
  ]);
  if (!limit.ok) {
    return new NextResponse(null, {
      status: limit.unavailable ? 503 : 429,
      headers: {
        ...RESPONSE_HEADERS,
        ...(!limit.unavailable ? { 'Retry-After': String(limit.retryAfter) } : {}),
      },
    });
  }

  const body = await readJsonBody(request, MAX_CSP_REPORT_BYTES);
  if (!body.ok) {
    return new NextResponse(null, { status: body.status, headers: RESPONSE_HEADERS });
  }

  const reports = extractSanitizedCspReports(body.value);
  for (const report of reports) {
    console.warn('CSP violation report', report);
  }

  return new NextResponse(null, { status: 204, headers: RESPONSE_HEADERS });
}
