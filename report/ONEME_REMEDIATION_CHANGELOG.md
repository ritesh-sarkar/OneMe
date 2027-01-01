# OneMe — Security Remediation Changelog

Branch: `security/remediation-and-audit`  
*No actual credentials, tokens, API keys, or secret environment values are included in this file.*

---

## Summary of Changes by File

| File | Action | Vulnerabilities Addressed | Summary of Changes |
|---|---|---|---|
| `libs/signature-html.js` | Updated (previously untracked) | VULN-001 | Added `getSignatureFields()` shared helper and `DEFAULT_SIGNATURE_AVATAR`; hardened `sanitizeSignatureUrl()` to reject control chars, protocol-relative URLs (`//`), and non-`http(s)` schemes and return normalized `url.toString()`; documented that `buildSignatureHtml()` is for clipboard export only. |
| `components/Tools.jsx` | Modified | VULN-001 | Removed `dangerouslySetInnerHTML` entirely; rendered email signature live preview with pure React JSX elements fed by `getSignatureFields()`; sanitized digital business card avatar URL with `sanitizeSignatureUrl()`. Preserved visual layout, card flip, preview, and HTML clipboard copy/export. |
| `libs/rate-limit.js` | Modified | VULN-002 | Replaced prior-agent draft (which blindly trusted leftmost proxy headers) with fail-closed opt-in extraction: `TRUSTED_PROXY_IP_HEADER` allowlist (`x-forwarded-for`, `x-real-ip`, `cf-connecting-ip`, `true-client-ip`, `fly-client-ip`), right-to-left hop counting via `TRUSTED_PROXY_HOPS` (1–10, default 1), comma rejection for single-value headers, `node:net` `isIP()` validation (including Vercel mode), and IPv4-mapped IPv6 normalization. |
| `libs/auth-options.js` | Reverted prior-agent line | VULN-005 | Removed invalid `sameSite: 'strict'` from `session: { ... }` (ignored by NextAuth v4). Preserved NextAuth's default `SameSite=Lax` HttpOnly Secure cookies so Google OAuth redirect callbacks remain functional. |
| `libs/csrf.js` | Added | VULN-005 | Implemented `validateCsrfRequest()` and `isCsrfExemptPath()` checking `Sec-Fetch-Site: cross-site`, `Origin`, and `Referer` against allowed request origin (and HTTPS `Host` match behind TLS termination) on mutating custom `/api/*` requests while exempting `/api/auth/*` and `/api/csp-report`. |
| `proxy.js` | Added | VULN-003, VULN-005, VULN-010, VULN-012 | Next.js 16 Proxy middleware: enforces CSRF checks on mutating custom `/api/*` routes (returns 403 JSON with `nosniff` + `private, no-store`); generates cryptographically random 128-bit per-request CSP nonce for page routes (`script-src 'self' 'nonce-...' 'strict-dynamic'`, no `'unsafe-inline'` scripts in prod); emits `Content-Security-Policy-Report-Only` testing `style-src-elem 'self' 'nonce-...'` with `report-uri /api/csp-report`. |
| `next.config.mjs` | Modified | VULN-003, VULN-004, VULN-007, VULN-010, VULN-011 | Set `poweredByHeader: false`; removed static page CSP (now nonce-based in `proxy.js`) and incompatible `COEP: require-corp`; kept `COOP: same-origin`, `nosniff`, `X-Frame-Options: DENY`, `Permissions-Policy`, and prod HSTS; added `/api/:path*` CSP `default-src 'none'; frame-ancestors 'none'`; restored `/api/profiles/:username/resume` override (`frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: no-referrer`); added `Referrer-Policy: no-referrer` on `/login`, `/signup`, `/forgot-password`, `/verify-email`, `/welcome`, and `/api/auth/:path*`. |
| `app/layout.jsx` | Modified | VULN-003 | Added `await headers()` in `RootLayout` to opt pages into dynamic rendering so Next.js 16 injects the per-request CSP nonce from `proxy.js` onto framework and hydration `<script>` tags. |
| `libs/csp-report.js` | Added | VULN-012 | Implemented `sanitizeCspUri()` and `extractSanitizedCspReports()` supporting both legacy `application/csp-report` and Reporting API v1 arrays, stripping query strings/fragments/userinfo, truncating strings, and capping batches at 5 items. |
| `app/api/csp-report/route.js` | Added | VULN-010, VULN-012 | Added rate-limited (30/min per IP, fail-closed), size-bounded (4 KB) `POST` handler logging sanitized CSP violation summaries and returning `204` with `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`. |
| `public/sw.js` | Modified | VULN-009 | Bumped cache name to `oneme-shell-v2`; excluded `/api/`, `/dashboard`, `/login`, `/signup`, `/forgot-password`, `/verify-email`, `/welcome` from all SW fetch interception and offline fallbacks; added `CLEAR_CACHES` message handler. |
| `context/AuthContext.js` | Modified | VULN-009, NEW-007 | Updated `logout()` to delete `oneme_*_account_<userId>` keys from `localStorage` and send `{ type: 'CLEAR_CACHES' }` to the active Service Worker controller. |
| `app/api/auth/password-reset/confirm/route.js` | Modified | NEW-003 | Added IP rate limiting (`15 / 15m`) alongside token-hash limit; capped JSON body at 4 KB; verified token exists before expensive `bcrypt.hash(..., 12)`; enforced new password ≠ current password; added `Cache-Control: private, no-store`. |
| `app/api/auth/verify-email/route.js` | Modified | NEW-004 | Added IP rate limiting (`15 / 15m`) alongside token-hash limit; capped JSON body at 4 KB; incremented `sessionVersion` upon verification. |
| `app/api/profile/route.js` | Modified | NEW-006 | Added per-IP and per-user rate limits (`120/min`) on `GET /api/profile` and `Cache-Control: private, no-store` on `PUT /api/profile` success response. |
| `tests/auth.test.mjs` | Modified | VULN-001, VULN-002, VULN-005, VULN-012 | Added 4 comprehensive unit tests covering XSS escaping/URL sanitization, self-hosted IP extraction (fail-closed, right-to-left hops, IPv6, invalid headers/values), CSRF validation rules, and CSP report sanitization. |

---

## Verification Performed

1. `npm test` → **40/40 passed** (0 failures, `1206.8 ms`).
2. `npm run lint` → **0 errors**, 31 warnings (all `@next/next/no-img-element`).
3. `npm run build` → **Succeeded (exit code 0)** on retry after Next.js `SecurityFatalError` upgrade nudge for `next@16.4.3`. Registered `ƒ Proxy (Middleware)` and `ƒ /api/csp-report`.
4. Live `next start` probe (`NODE_ENV=production`, `127.0.0.1:3101`):
   - Verified distinct per-request CSP nonces and `<script nonce="...">` injection on `/` and `/login`.
   - Verified `Referrer-Policy: no-referrer` on `/login`, `/api/auth/providers`, and `/api/profiles/invalid!/resume`.
   - Verified `frame-ancestors 'self'` and `X-Frame-Options: SAMEORIGIN` only on `/api/profiles/:username/resume`.
   - Verified `403` CSRF blocks for `Origin: https://evil.example` and `Sec-Fetch-Site: cross-site`.
   - Verified fail-closed `503` on `/api/csp-report` when `TRUSTED_PROXY_IP_HEADER` is unset in self-hosted prod.
   - Verified `X-Content-Type-Options: nosniff` across all tested status codes (200, 401, 403, 404, 503), `COOP: same-origin`, HSTS, and absence of `X-Powered-By` and `COEP`.
5. `npm audit` → **16 vulnerabilities (9 moderate, 4 high, 3 critical)** documented without running `--force`.
6. Code scan → **0 executable `dangerouslySetInnerHTML` occurrences** remaining; `.env*` confirmed untracked and absent from Git history.

---

## Compatibility Considerations

- **Google OAuth**: Redirect-based flow preserved (`SameSite=Lax` + `COOP: same-origin`).
- **Cloudinary / Unsplash / External Images**: Preserved by omitting `COEP: require-corp` and keeping `img-src 'self' data: blob: https:`.
- **Resume Viewer (`/[username]/resume`)**: Same-origin `<iframe>` preserved by `/api/profiles/:username/resume` `frame-ancestors 'self'` and `X-Frame-Options: SAMEORIGIN`.
- **Dynamic Rendering**: `await headers()` in `app/layout.jsx` converts previously static pages to dynamic SSR so nonces are unique per request.
- **Self-Hosted Deployments**: Operators **must** set `TRUSTED_PROXY_IP_HEADER` (e.g., `x-forwarded-for`, `cf-connecting-ip`, or `x-real-ip`) and `TRUSTED_PROXY_HOPS` (when using `x-forwarded-for`) in production; otherwise rate-limited endpoints fail closed with HTTP `503`.
- **Styling / Animations**: `style-src` keeps `'unsafe-inline'` for React inline styles and Framer Motion while `Content-Security-Policy-Report-Only` monitors `style-src-elem 'self' 'nonce-...'`.

---

## Remaining Manual Tasks (Owner Action Required)

1. **Rotate all 7 credential sets** immediately (`MONGODB_URI`, `BREVO_SMTP_PASSWORD`/`BREVO_API_KEY`, `UPSTASH_REDIS_REST_TOKEN`, `CLOUDINARY_API_SECRET`, `GOOGLE_CLIENT_SECRET`, `GEMINI_API_KEY`, `AUTH_SECRET`).
2. **Redact or delete** the untracked original audit report (`report/ONEME_SECURITY_AUDIT_REPORT.md`) because it contains plaintext secrets copied from `.env.local`.
3. **Upgrade vulnerable dependencies** (`next`, `mongoose`/`mongodb`, `cross-spawn`, `es-toolkit`, `js-yaml`, `minimatch`, `semver`, and evaluate `nodemailer`/`next-auth`).
4. **Configure self-hosted proxy env vars** (`TRUSTED_PROXY_IP_HEADER`, `TRUSTED_PROXY_HOPS`) if deploying outside Vercel.
5. **Run interactive browser QA** (hydration, OAuth, Email Signature copy/paste into email clients, offline Service Worker, logout, Framer Motion animations, console CSP errors).
6. **Review and commit changes** manually when ready (no commits or pushes were performed).
