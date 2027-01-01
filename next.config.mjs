const nextConfig = {
  poweredByHeader: false,
  async headers() {
    const securityHeaders = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    ];

    if (process.env.NODE_ENV === 'production') {
      securityHeaders.push({
        key: 'Strict-Transport-Security',
        value: 'max-age=63072000; includeSubDomains; preload',
      });
    }

    const noReferrerHeader = [{ key: 'Referrer-Policy', value: 'no-referrer' }];

    return [
      { source: '/:path*', headers: securityHeaders },
      {
        source: '/api/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: "default-src 'none'; frame-ancestors 'none'" },
        ],
      },
      // Resume PDF delivery is intentionally framed inside /<username>/resume
      // on the same origin. Keep framing restricted strictly to 'self'.
      {
        source: '/api/profiles/:username/resume',
        headers: [
          { key: 'Content-Security-Policy', value: "default-src 'none'; frame-ancestors 'self'" },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      },
      { source: '/login', headers: noReferrerHeader },
      { source: '/signup', headers: noReferrerHeader },
      { source: '/forgot-password', headers: noReferrerHeader },
      { source: '/verify-email', headers: noReferrerHeader },
      { source: '/welcome', headers: noReferrerHeader },
      { source: '/api/auth/:path*', headers: noReferrerHeader },
    ];
  },
};

export default nextConfig;
