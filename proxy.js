import { NextResponse } from 'next/server';
import { validateCsrfRequest } from '@/libs/csrf';

function buildPageCsp(nonce, isDev) {
  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https:",
    `connect-src 'self' https://api.cloudinary.com https://*.cloudinary.com stun: turn: turns:${isDev ? ' http://localhost:* ws://localhost:*' : ''}`,
    "manifest-src 'self'",
    "worker-src 'self'",
    'report-uri /api/csp-report',
  ];
  if (!isDev) {
    directives.push('upgrade-insecure-requests');
  }
  return directives.join('; ');
}

function buildReportOnlyCsp(nonce, isDev) {
  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    "style-src 'self' 'unsafe-inline'",
    `style-src-elem 'self' 'nonce-${nonce}'`,
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https:",
    `connect-src 'self' https://api.cloudinary.com https://*.cloudinary.com stun: turn: turns:${isDev ? ' http://localhost:* ws://localhost:*' : ''}`,
    "manifest-src 'self'",
    "worker-src 'self'",
    'report-uri /api/csp-report',
  ];
  return directives.join('; ');
}

export function proxy(request) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith('/api/')) {
    const csrfCheck = validateCsrfRequest(request);
    if (!csrfCheck.ok) {
      const status = csrfCheck.status || 403;
      return NextResponse.json(
        { error: status === 415 ? 'Unsupported content type.' : 'Cross-site request blocked.' },
        {
          status,
          headers: {
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff',
          },
        },
      );
    }
    return NextResponse.next();
  }

  // Skip CSP nonce generation on router prefetches to avoid unnecessary work
  if (
    request.headers.get('next-router-prefetch')
    || request.headers.get('purpose') === 'prefetch'
  ) {
    return NextResponse.next();
  }

  const nonceBytes = new Uint8Array(16);
  crypto.getRandomValues(nonceBytes);
  const nonce = Buffer.from(nonceBytes).toString('base64');
  const isDev = process.env.NODE_ENV === 'development';
  const cspHeaderValue = buildPageCsp(nonce, isDev);
  const reportOnlyCspValue = buildReportOnlyCsp(nonce, isDev);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', cspHeaderValue);

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
  response.headers.set('Content-Security-Policy', cspHeaderValue);
  response.headers.set('Content-Security-Policy-Report-Only', reportOnlyCspValue);
  response.headers.set('X-Content-Type-Options', 'nosniff');
  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|sw.js|offline.html|manifest.webmanifest|.*\\.(?:png|jpg|jpeg|webp|avif|svg|ico)$).*)',
  ],
};
