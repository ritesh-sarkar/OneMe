# OneMe — Final Security Remediation Changelog

**Branch:** `security/remediation-and-audit`  
**Date:** 2026-12-31  
*Contains zero credentials, tokens, API keys, or secret environment values.*

---

## 1. Dependency Upgrades

| Package | Previous | New | Reason |
|---|---|---|---|
| `next` | `16.4.3` | `16.5.3` | Fixes 7 moderate advisories and Next.js `SecurityFatalError` build warning. |
| `eslint-config-next` | `16.4.3` | `16.5.3` | Keeps lint rules aligned with Next.js `16.5.3`. |
| `mongoose` (+ transitive `mongodb`) | `9.9.4` | `9.14.2` | Fixes 3 critical MongoDB driver advisories (SRV redirect, timeout cross-user reply leak, OIDC env confusion). |
| `sharp` | `0.35.5` | `0.35.6` | Resolves transitive `semver` ReDoS advisory. |
| `cross-spawn` (transitive, dev) | `7.0.6` | patched via `npm audit fix` | Fixes critical Windows command/argument injection advisories. |
| `es-toolkit` (transitive, prod via `recharts`) | `1.52.0` | patched via `npm audit fix` | Fixes high `compat` `template` code injection advisory. |
| `js-yaml` (transitive, dev) | `4.3.2` | patched via `npm audit fix` | Fixes high resource consumption advisory. |
| `minimatch` / `@typescript-eslint/*` / `semver` | vulnerable | patched via `npm audit fix` | Fixes remaining moderate advisories. |

*`nodemailer@7.0.13` was intentionally NOT force-upgraded to avoid breaking `next-auth@4.24.15` (`peerDependencies.nodemailer: "^7.0.7"`). Mitigated defensively in `libs/brevo.js`.*

---

## 2. Code & Report Changes by File

| File | Action | Finding(s) | What Changed & Why |
|---|---|---|---|
| `package.json` / `package-lock.json` | Modified | VULN-008, NEW-002 | Upgraded `next`, `eslint-config-next`, `mongoose`, `sharp`, and resolved transitive CVEs via `npm audit fix`. Reduced advisories from 16 (3C/4H/9M) to 2 (0C/2H/0M). |
| `components/Tools.jsx` | Modified | VULN-001 | Removed `dangerouslySetInnerHTML`; rendered email signature live preview with pure React JSX via `getSignatureFields()`; sanitized digital business card avatar URL. Preserved preview design and copy/export workflow. |
| `libs/signature-html.js` | Updated | VULN-001 | Shared `getSignatureFields()` + `DEFAULT_SIGNATURE_AVATAR`; hardened `sanitizeSignatureUrl()` (rejects control chars, `//`, non-`http(s)`). |
| `libs/rate-limit.js` | Modified | VULN-002 | Replaced spoofable header logic with fail-closed opt-in `TRUSTED_PROXY_IP_HEADER`, right-to-left `TRUSTED_PROXY_HOPS`, comma rejection on single-value headers, `node:net` `isIP()`, and IPv4-mapped IPv6 normalization. |
| `libs/auth-options.js` | Reverted prior edit | VULN-005 | Removed ignored `sameSite: 'strict'` from `session: { ... }`, preserving OAuth-safe `SameSite=Lax` HttpOnly Secure cookies. |
| `libs/csrf.js` | Added & hardened | VULN-005 | Enforces `Sec-Fetch-Site: cross-site`, `Origin`, `Referer`, rejects simple form `Content-Type` (`415`), and requires origin/Fetch-Metadata context on cookie-authenticated mutating custom `/api/*` requests (`403`). Exempts `/api/auth/*` and `/api/csp-report`. |
| `proxy.js` | Added & updated | VULN-003, 005, 010, 012 | Next.js 16 Proxy middleware: applies CSRF checks (`csrfCheck.status || 403`) on `/api/*`; generates 128-bit per-request CSP nonce (`script-src 'self' 'nonce-...' 'strict-dynamic'`) + `Content-Security-Policy-Report-Only` on page routes. |
| `next.config.mjs` | Modified | VULN-003, 004, 007, 010, 011 | Set `poweredByHeader: false`; removed static page CSP and incompatible `COEP: require-corp`; kept `COOP: same-origin`, `nosniff`, `DENY`, `Permissions-Policy`, prod HSTS; added `/api/:path*` CSP; restored `/api/profiles/:username/resume` `frame-ancestors 'self'` / `SAMEORIGIN` / `no-referrer`; added `Referrer-Policy: no-referrer` on auth pages/APIs. |
| `app/layout.jsx` | Modified | VULN-003 | Added `await headers()` so Next.js dynamically renders pages and injects the per-request CSP nonce onto framework/hydration scripts. |
| `libs/csp-report.js` | Added | VULN-012 | Sanitizes CSP reports (strips query strings/fragments/userinfo, truncates strings, caps Reporting API arrays at 5). |
| `app/api/csp-report/route.js` | Added | VULN-010, 012 | Rate-limited (30/min per IP, fail-closed), 4 KB-bounded `POST` endpoint returning `204` with `nosniff` + `no-store`. |
| `public/sw.js` | Modified | VULN-009 | Bumped cache to `oneme-shell-v2`; excluded `/api/`, `/dashboard`, `/login`, `/signup`, `/forgot-password`, `/verify-email`, `/welcome`; added `CLEAR_CACHES` handler. |
| `context/AuthContext.js` | Modified | VULN-009, NEW-007 | Purges `oneme_*_account_<userId>` keys from `localStorage` and posts `CLEAR_CACHES` to SW controller on logout. |
| `app/api/auth/password-reset/confirm/route.js` | Modified | NEW-003 | Added IP rate limit (`15/15m`), 4 KB body cap, token existence check before `bcrypt.hash`, password-reuse check, and `private, no-store`. |
| `app/api/auth/verify-email/route.js` | Modified | NEW-004 | Added IP rate limit (`15/15m`), 4 KB body cap, and `sessionVersion` increment on verification. |
| `app/api/profile/route.js` | Modified | NEW-006 | Added IP+user rate limits (`120/min`) on `GET` and `private, no-store` on `PUT`. |
| `libs/brevo.js` | Modified | VULN-008 (mitigation) | Added `sanitizeHeaderValue()` stripping CR/LF/control chars from SMTP envelope/header fields and set `disableFileAccess: true, disableUrlAccess: true` on `nodemailer.createTransport()`. |
| `tests/auth.test.mjs` | Modified | VULN-001, 002, 005, 012 | Added unit tests for signature XSS/URL sanitization, self-hosted IP spoofing/hop/IPv6/fail-closed logic, CSRF origin/Fetch-Metadata/simple-form/cookie-headerless rules, and CSP report sanitization. |
| `report/ONEME_SECURITY_AUDIT_REPORT.md` | Redacted | VULN-006, NEW-001 | Redacted all 7 plaintext secret lines in place (`[REDACTED_ROTATE_IMMEDIATELY]`), preserving all original audit findings. Verified 0 remaining secret matches. |

---

## 3. Verification Summary

- `npm ls --depth=0` → exit code 0 (clean tree)
- `npm test` → **40 / 40 passed**
- `npm run lint` → **0 errors**, 31 warnings (all `@next/next/no-img-element`)
- `npm run build` → **exit code 0** (`next@16.5.3` Turbopack)
- `npm audit` → **2 high** (`nodemailer`, optional peer `next-auth`), **0 critical**, **0 moderate**
- Live HTTP probes (`next@16.5.3`) → nonce CSP, `no-referrer`, resume `frame-ancestors 'self'`, `415` simple form, `403` cookie-headerless (via `curl.exe`), `403` cross-origin & Fetch Metadata, `nosniff` all verified
- Browser QA (`http://127.0.0.1:3104`) → `/`, `/login`, `/signup`, `/forgot-password`, `/discover`, `/dashboard` redirect, mobile 390×844 layout, Framer Motion, and images all verified with **0 console errors** and **0 hydration errors**
- Workspace secret scan → **0 matches**

---

## 4. Compatibility Considerations

- Redirect-based Google OAuth preserved (`SameSite=Lax` + `COOP: same-origin`).
- External Cloudinary/Unsplash/Google images preserved (no `COEP: require-corp`).
- Resume PDF same-origin `<iframe>` preserved (`/api/profiles/:username/resume` keeps `frame-ancestors 'self'` and `SAMEORIGIN`).
- Self-hosted deployments must explicitly configure `TRUSTED_PROXY_IP_HEADER` (and `TRUSTED_PROXY_HOPS` if using `x-forwarded-for`).
- Existing `fetch()` calls in OneMe work seamlessly with hardened CSRF checks; HTML `<form>` posts to custom API routes are blocked (`415`).
