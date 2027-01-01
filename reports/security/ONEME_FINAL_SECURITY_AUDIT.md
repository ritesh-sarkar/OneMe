# OneMe — Final Post-Remediation Security Audit Report

**Branch:** `security/remediation-and-audit`  
**Audit Date:** 2026-12-31  
**Classification:** Internal Security Assessment *(contains zero secret values)*

---

## 1. Executive Summary

This report presents the fresh, post-remediation security audit of **OneMe** after completing dependency upgrades, code hardening, secret redaction in the original audit report, automated testing, live HTTP security probes, and unauthenticated browser QA against the production build (`next@16.5.3`).

### Headline Results
- **Dependency vulnerabilities reduced from 16 (3 critical, 4 high, 9 moderate) to 2 (0 critical, 2 high, 0 moderate)** — zero critical and zero moderate advisories remain. Only `nodemailer@7.0.13` (and `next-auth@4.24.15` flagged transitively through its optional `nodemailer` peer dependency) remains unupgraded because `nodemailer@11.4.1` is a breaking major change conflicting with `next-auth@4`'s peer range (`^7.0.7`); `libs/brevo.js` was hardened defensively against SMTP header injection and file/URL access bypasses.
- **Zero hardcoded secrets remain in workspace files or reports** — all 7 plaintext secret lines in the untracked original report (`report/ONEME_SECURITY_AUDIT_REPORT.md`) were redacted in place, verified with a regex scan returning **0 matches**.
- **All technically addressable application vulnerabilities are fixed and verified** — XSS (`VULN-001`), fail-closed trusted client IP extraction (`VULN-002`), per-request nonce CSP (`VULN-003`), resume `frame-ancestors` policy (`VULN-004`), hardened CSRF protection including simple-form `415` and headerless cookie `403` blocking (`VULN-005`), Service Worker/logout cache cleanup (`VULN-009`), `nosniff` (`VULN-010`), auth `Referrer-Policy: no-referrer` (`VULN-011`), sanitized CSP reporting (`VULN-012`), password-reset pre-hash DoS + password reuse (`NEW-003`), email-verification IP limit + `sessionVersion` bump (`NEW-004`), and `GET /api/profile` rate limiting (`NEW-006`).
- **Build, tests, lint, live probes, and unauthenticated browser QA passed:** `npm test` **40/40**, `npm run lint` **0 errors** (31 pre-existing `@next/next/no-img-element` warnings), `npm run build` **exit 0** (`next@16.5.3` Turbopack, zero security warnings), browser QA verified `/`, `/login`, `/signup`, `/forgot-password`, `/discover`, and `/dashboard` → `/login` redirect with **0 console errors** and **0 hydration errors**.
- **Final Security Score:** **86 / 100** (weighted across 10 categories totaling exactly 100%, Section 16).
- **Production with real users verdict:** **NOT READY** — blocked until the owner completes manual rotation of all 7 credential sets, resolves deployment proxy/env configuration, decides on `nodemailer`/`next-auth` remediation, and completes authenticated staging E2E QA (see [ONEME_OWNER_SECURITY_CHECKLIST.md](file:///d:/Full%20Stack%20practice%20project/10.%20OneMe/one_me/reports/security/ONEME_OWNER_SECURITY_CHECKLIST.md)).

---

## 2. Architecture Reviewed

- **Frontend:** Next.js `16.5.3` App Router (JavaScript/JSX, Turbopack), React `19.2.8`, Tailwind CSS `4`, Framer Motion `13.1.1`, Recharts `3.10.1`
- **Request Proxy:** `proxy.js` (Next.js 16 convention) providing per-request 128-bit CSP nonces on page routes and Origin/Referer/Fetch-Metadata/Content-Type CSRF enforcement on mutating custom `/api/*` routes
- **Authentication:** NextAuth v4 (`4.24.15`) with CredentialsProvider (`bcryptjs` cost 12) + GoogleProvider, JWT sessions (`1h` maxAge), `sessionVersion` invalidation
- **Database:** MongoDB Atlas via Mongoose `9.14.2` (patched `mongodb` driver), 9 models with unique/TTL/compound indexes
- **API Surface:** 31 route handlers under `app/api/` (Node.js runtime), Zod `4.6.6` `.strict()` validation, `readJsonBody()` byte caps
- **Rate Limiting:** Upstash Redis REST API with atomic Lua sliding window, fail-closed design
- **External Integrations:** Cloudinary `2.11.0` (signed uploads, authenticated raw PDF delivery), Brevo HTTPS API / SMTP via Nodemailer `7.0.13`, Gemini API (`/api/ai/profile-copy`), Google OAuth, optional Coturn TURN/STUN for Flow Nearby WebRTC
- **PWA / Client Storage:** `public/sw.js` (`oneme-shell-v2`) excluding auth/dashboard/API routes; `localStorage` account-scoped drafts purged on logout

---

## 3. Security Improvements Implemented (Full Phase Summary)

1. **Dependencies upgraded:** `next` `16.4.3 → 16.5.3`, `eslint-config-next` `16.4.3 → 16.5.3`, `mongoose` `9.9.4 → 9.14.2` (patched `mongodb`), `sharp` `0.35.5 → 0.35.6`, plus safe `npm audit fix` resolving `cross-spawn`, `es-toolkit`, `js-yaml`, `minimatch`, `@typescript-eslint/*`, and `semver`.
2. **XSS eliminated (`VULN-001`):** Pure React JSX preview in `components/Tools.jsx`; zero `dangerouslySetInnerHTML` anywhere in executable code; hardened `libs/signature-html.js`.
3. **Trusted client IP & rate limiting (`VULN-002`):** Fail-closed opt-in `TRUSTED_PROXY_IP_HEADER` + right-to-left `TRUSTED_PROXY_HOPS` + `node:net` `isIP()` validation + IPv4-mapped IPv6 normalization.
4. **Nonce-based CSP (`VULN-003`):** Per-request Web Crypto nonce in `proxy.js` (`script-src 'self' 'nonce-...' 'strict-dynamic'`) + dynamic `await headers()` in `app/layout.jsx`.
5. **Frame protection (`VULN-004`):** Global `DENY` / `frame-ancestors 'none'`; intentional `SAMEORIGIN` / `frame-ancestors 'self'` solely on `/api/profiles/:username/resume`.
6. **Hardened CSRF (`VULN-005`):** Reverted ignored `sameSite: 'strict'` on NextAuth `session`; enforced `Sec-Fetch-Site: cross-site`, `Origin`, `Referer`, simple form `Content-Type` rejection (`415`), and missing-origin blocking for cookie-authenticated mutating custom `/api/*` requests (`403`).
7. **Secret redaction (`VULN-006` / `NEW-001`):** Redacted all 7 plaintext secret lines in `report/ONEME_SECURITY_AUDIT_REPORT.md` without touching `.env.local`; workspace secret scan returned **0 matches**.
8. **Headers & PWA (`VULN-007`, `009`, `010`, `011`, `012`):** `COOP: same-origin` (COEP intentionally omitted for third-party images), `poweredByHeader: false`, `nosniff` everywhere, `Referrer-Policy: no-referrer` on auth/resume routes, SW `oneme-shell-v2` auth/API exclusions + `CLEAR_CACHES`, logout `localStorage` purge, and sanitized 4 KB / rate-limited `POST /api/csp-report`.
9. **Auth & email hardening (`NEW-003`, `004`, `006`, Brevo):** Pre-hash token verification + password-reuse check + IP limit on `password-reset/confirm`; IP limit + `sessionVersion` bump on `verify-email`; rate limit on `GET /api/profile` + `no-store` on `PUT`; CRLF header sanitization + `disableFileAccess: true` + `disableUrlAccess: true` on Nodemailer transport in `libs/brevo.js`.

---

## 4. Original Vulnerability Status Table

| ID | Finding | Original Severity | Current Status | Evidence |
|---|---|---|---|---|
| VULN-001 | Stored/DOM XSS in email signature builder | Critical | **FIXED** | Pure React JSX preview in `components/Tools.jsx`; 0 executable `dangerouslySetInnerHTML`; unit test passes. |
| VULN-002 | Trusted client IP / rate limiting in self-hosted prod | High | **FIXED** | Fail-closed allowlisted `TRUSTED_PROXY_IP_HEADER` + right-to-left `TRUSTED_PROXY_HOPS` + `isIP()` validation; unit tested. *(Requires env config outside Vercel.)* |
| VULN-003 | CSP permits `'unsafe-inline'` scripts in prod | High | **FIXED** | Nonce-based `script-src` in `proxy.js` + `await headers()` in `app/layout.jsx`; live probe + browser QA confirm rendering with 0 errors. |
| VULN-004 | Inconsistent `frame-ancestors` policy | Medium | **FIXED** | Global `DENY`/`frame-ancestors 'none'`; documented `SAMEORIGIN`/`frame-ancestors 'self'` solely on resume API; verified live. |
| VULN-005 | Missing CSRF protection on mutating APIs | Medium | **FIXED** | `libs/csrf.js` + `proxy.js` enforce `Sec-Fetch-Site`, `Origin`, `Referer`, simple form `Content-Type` (`415`), and require origin context when a session cookie is present (`403`). Verified via unit tests + live `curl.exe` probes. |
| VULN-006 | Exposed secrets & credential hygiene | Medium | **PARTIALLY FIXED** | `.env*` gitignored, clean git history, and plaintext secrets redacted from `report/ONEME_SECURITY_AUDIT_REPORT.md` (**0 workspace matches**). **Manual owner rotation of all 7 credential sets remains required.** |
| VULN-007 | Missing COOP / COEP headers | Low | **PARTIALLY FIXED** | `COOP: same-origin` enabled and verified live. `COEP: require-corp` intentionally omitted (no `SharedArrayBuffer` usage; would break Cloudinary/Unsplash/Google images lacking CORP headers). |
| VULN-008 | Dependency security audit incomplete | Informational | **PARTIALLY FIXED** | Reduced from **16 (3C/4H/9M)** to **2 (0C/2H/0M)**. Only `nodemailer@7.0.13` (+ optional peer flagging on `next-auth@4.24.15`) remains; hardened defensively in `libs/brevo.js`. |
| VULN-009 | Service Worker caches navigations / auth pages | Low | **FIXED** | `public/sw.js` (`oneme-shell-v2`) excludes `/api/` and auth/dashboard routes, handles `CLEAR_CACHES`; `AuthContext.logout()` clears account-scoped `localStorage` and SW caches. |
| VULN-010 | `X-Content-Type-Options: nosniff` inconsistency | Low | **FIXED** | Global + explicit custom `NextResponse` headers; verified live across 200, 401, 403, 404, 415, 503. |
| VULN-011 | `Referrer-Policy` hardening on auth routes | Low | **FIXED** | `Referrer-Policy: no-referrer` on `/login`, `/signup`, `/forgot-password`, `/verify-email`, `/welcome`, `/api/auth/:path*`, and resume API; verified live. |
| VULN-012 | No CSP Report-Only / reporting endpoint | Informational | **FIXED** | `Content-Security-Policy-Report-Only` + rate-limited, 4 KB-bounded, sanitized `POST /api/csp-report`. |

---

## 5. Newly Discovered Findings

| ID | Finding | Severity | Affected Files | Status |
|---|---|---|---|---|
| NEW-001 | Plaintext production secrets copied into untracked original report | High | `report/ONEME_SECURITY_AUDIT_REPORT.md` | **FIXED (redacted)**; credential rotation still pending |
| NEW-002 | 16 npm advisories including Critical `mongodb`/`mongoose` & `cross-spawn` | Critical | `package.json`, `package-lock.json` | **PARTIALLY FIXED** (14 resolved; 0 critical, 0 moderate remain) |
| NEW-003 | Pre-hash bcrypt DoS, missing IP limit & missing password-reuse check on password reset confirm | Medium | `app/api/auth/password-reset/confirm/route.js` | **FIXED** |
| NEW-004 | Missing IP limit & `sessionVersion` bump on email verification | Low | `app/api/auth/verify-email/route.js` | **FIXED** |
| NEW-005 | Username enumeration via HTTP `409` on registration | Low | `app/api/auth/register/route.js:101` | **NOT FIXED** *(accepted UX trade-off: public handle platform requires informing users when a handle is unavailable; mitigated by strict 5/5m IP+email rate limit)* |
| NEW-006 | `GET /api/profile` lacked rate limit; `PUT /api/profile` lacked `no-store` | Low | `app/api/profile/route.js` | **FIXED** |
| NEW-007 | Account-scoped `localStorage` drafts persisted after logout | Low | `context/AuthContext.js` | **FIXED** |
| NEW-008 | Incomplete/unsafe prior-agent edits (ignored NextAuth `sameSite`, nonceless CSP, COEP breakage, spoofable XFF, removed resume framing rule) | High | `components/Tools.jsx`, `libs/rate-limit.js`, `next.config.mjs`, `libs/auth-options.js` | **FIXED** |
| NEW-009 | `/discover` navbar anchor links resolve to `/discover#...` instead of `/#...` | Low (UX) | `components/LandingNavbar.jsx` | **NOT FIXED** *(pre-existing non-security UI bug observed during browser QA)* |

---

## 6. Dependency Audit Results

| Stage | Total | Critical | High | Moderate | Low | Info |
|---|---:|---:|---:|---:|---:|---:|
| Baseline (`npm audit`) | **16** | **3** | **4** | **9** | 0 | 0 |
| After direct upgrades (`next`, `eslint-config-next`, `mongoose`, `sharp`) | **13** | **1** | **4** | **8** | 0 | 0 |
| After safe `npm audit fix` (Final) | **2** | **0** | **2** | **0** | 0 | 0 |

### Resolved Packages
- `next` `16.4.3 → 16.5.3` & `eslint-config-next` `16.4.3 → 16.5.3` (7 advisories resolved; `SecurityFatalError` eliminated)
- `mongoose` `9.9.4 → 9.14.2` & transitive `mongodb` (3 critical advisories resolved)
- `sharp` `0.35.5 → 0.35.6` (vulnerable transitive `semver` resolved)
- `cross-spawn` (critical Windows command/argument injection — dev-only via `eslint` — resolved)
- `es-toolkit` (high `compat` `template` injection — prod via `recharts` — resolved)
- `js-yaml` (high DoS — dev-only via `@eslint/eslintrc` — resolved)
- `minimatch` / `@typescript-eslint/*` & remaining `semver` (moderate — resolved)

### Remaining Advisories (Why Not Forced)
- **`nodemailer@7.0.13`** (High) and **`next-auth@4.24.15`** (flagged via optional peer dep `"nodemailer": "^7.0.7"`):
  - `npm audit fix --force` proposes a breaking downgrade of `next-auth` to `1.12.1` and a breaking major upgrade to `nodemailer@11.4.1`, which would break authentication.
  - **Actual exposure in OneMe is low:** OneMe does **not** use NextAuth's `EmailProvider`, `jsonTransport`, `raw`, `envelope.size`, custom `EHLO name`, `List-*`, `resolveContent()`, DKIM signing, or Nodemailer OAuth2. Inputs are Zod-validated and structured `{ name, address }` objects, and `libs/brevo.js` now strips CR/LF/control characters and sets `disableFileAccess: true, disableUrlAccess: true`.
  - **Practical long-term path:** Use Brevo's HTTPS API (`BREVO_API_KEY`, already implemented in `libs/brevo.js`) and remove direct `nodemailer` when convenient, or plan a dedicated Auth.js v5 migration.

*`npm ls --depth=0` exited cleanly (code 0) with no conflicting or missing dependencies.*

*Note on npm 12 install-scripts warning:* `unrs-resolver@1.12.2` had its `postinstall` script blocked by npm 12's default `allowScripts` policy; ESLint and Next.js build succeeded without it.

---

## 7. Authentication Review

- **Password hashing:** `bcryptjs` cost 12 (`register`, `verify-email`, `password-reset/confirm`, `auth-options` Google random password).
- **Tokens:** Cryptographically random (`crypto.randomBytes`), SHA-256 hashed in `AuthToken`, 1h TTL, one-time deletion on reset/verify.
- **Reset & verification:** Both enforce IP + token-hash rate limits, 4 KB body cap, and `password-reset/confirm` checks token existence before `bcrypt.hash` and rejects reusing the current password.
- **Session management:** JWT strategy (`1h` maxAge), `HttpOnly`, `Secure` (prod), `SameSite=Lax` (OAuth-compatible), `sessionVersion` validated on every DB lookup and incremented on password reset, email verification, and Google sync.
- **OAuth:** Verified Google identities only (`getVerifiedGoogleIdentity`), safe same-origin callback URL validation (`getSafeReturnPath`).
- **Residual gap:** No MFA/TOTP; `NEW-005` username `409` enumeration accepted as UX trade-off.

---

## 8. Authorization Review

Every state-changing and private GET route verifies `getServerSession(authOptions)`, `mongoose.isValidObjectId`, and ownership (`ownerId`, `requesterId`, `recipientId`, `initiatorId`, or `oneme/${userId}/` Cloudinary prefix). No IDOR, horizontal/vertical privilege escalation, or mass-assignment flaws were found.

---

## 9. API Security Review

All 31 API routes were inventoried across `account`, `ai`, `analytics`, `auth`, `connections`, `csp-report`, `discover`, `flow/nearby/*`, `flow/qr/*`, `flow/sessions/*`, `flow/users`, `notifications`, `onboarding`, `profile`, `profiles/*`, and `uploads/*`.
- Confirmed zero routes use `formData`, `urlencoded`, `multipart`, or raw `request.text()`.
- All routes use `readJsonBody()` byte caps and Zod `.strict()` schemas.
- `/api/ai/profile-copy` verified: auth required, IP+user rate limits, 4 KB cap, model regex allowlist, `x-goog-api-key` header, 20s timeout, structured JSON output validation, `private, no-store`.
- Public profile `/api/profiles/[username]` strictly enforces `isPublished`, `privacy`, and `sectionVisibility`.
- `analytics` uses salted visitor hashes and 90-day retention; `discover` escapes regex metacharacters.

---

## 10. CSP and Security Headers

Verified live on `next@16.5.3` (`NODE_ENV=production`):
- **Page `Content-Security-Policy`:** `default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' 'nonce-<per-request>' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data: https:; connect-src 'self' https://api.cloudinary.com https://*.cloudinary.com stun: turn: turns:; manifest-src 'self'; worker-src 'self'; report-uri /api/csp-report; upgrade-insecure-requests`
- **Page `Content-Security-Policy-Report-Only`:** Monitors stricter `style-src-elem 'self' 'nonce-<per-request>'`
- **API `Content-Security-Policy`:** `default-src 'none'; frame-ancestors 'none'` (resume route: `default-src 'none'; frame-ancestors 'self'`)
- **`X-Content-Type-Options`:** `nosniff` on all tested status codes (200, 401, 403, 404, 415, 503)
- **`X-Frame-Options`:** `DENY` globally; `SAMEORIGIN` on `/api/profiles/:username/resume`
- **`Referrer-Policy`:** `strict-origin-when-cross-origin` globally; `no-referrer` on auth pages/APIs and resume API
- **`Cross-Origin-Opener-Policy`:** `same-origin` *(COEP intentionally omitted)*
- **`Permissions-Policy`:** `camera=(), microphone=(), geolocation=()`
- **`Strict-Transport-Security`:** `max-age=63072000; includeSubDomains; preload` (prod)
- **`X-Powered-By`:** disabled (`poweredByHeader: false`)

---

## 11. Rate Limiting

Upstash Redis atomic Lua sliding window with SHA-256-hashed keys, per-IP + per-user / per-email / per-token policies, fail-closed `503` on missing IP or provider failure. Self-hosted production requires explicit `TRUSTED_PROXY_IP_HEADER` (allowlisted) and `TRUSTED_PROXY_HOPS` (1–10, right-to-left). All sensitive routes including `GET /api/profile`, `password-reset/confirm`, `verify-email`, and `csp-report` are covered.

---

## 12. File Upload & Resume Security

- Signed direct Cloudinary uploads via `/api/uploads/signature` with server-generated `public_id` (`oneme/${userId}/...`), `overwrite: 'false'`, and `allowed_formats` (`pdf` for resumes; `jpg,png,webp,avif` for images — SVG blocked).
- Deletions verify `oneme/${userId}/` prefix ownership.
- Resumes stored with `type: 'authenticated'`; delivered via `/api/profiles/[username]/resume` using 60s private download URLs, host allowlist (`isAllowedCloudinaryResumeUrl`), max 3 redirects, 10 MB stream cap, `%PDF-` magic-byte check, `Content-Type: application/pdf`, `default-src 'none'; frame-ancestors 'self'`, `nosniff`, `no-referrer`, and `private, no-store`.

---

## 13. PWA and Client Storage

- `public/sw.js` (`oneme-shell-v2`) caches only static shell assets and `/_next/static/*`, completely bypassing `/api/`, `/dashboard`, `/login`, `/signup`, `/forgot-password`, `/verify-email`, and `/welcome`.
- `AuthContext.logout()` purges `oneme_*_account_<userId>` keys from `localStorage` and posts `{ type: 'CLEAR_CACHES' }` to the active Service Worker.

---

## 14. Automated Testing Results

- **`npm test`:** **40 / 40 passed** (`1583.4 ms`)
- **`npm run lint`:** **0 errors**, 31 warnings (all `@next/next/no-img-element`)
- **`npm run build`:** **Exit code 0** (`next@16.5.3` Turbopack, 44/44 dynamic routes + static `/manifest.webmanifest`, `ƒ Proxy (Middleware)`)
- **`npm ls --depth=0`:** **Exit code 0** (clean tree)
- **`npm audit`:** **2 high** (`nodemailer` + optional peer `next-auth`), **0 critical**, **0 moderate**
- **Live HTTP probes (`next@16.5.3`):**
  - `HOME (200)`: nonce CSP + `HTML_SCRIPT_NONCE_FOUND: True`
  - `LOGIN (200)` & `AUTH_PROVIDERS (200)`: `Referrer-Policy: no-referrer`
  - `RESUME_API (404)`: `frame-ancestors 'self'`, `SAMEORIGIN`, `no-referrer`, `nosniff`
  - `CSRF_SIMPLE_FORM_415`: **HTTP 415**
  - `CSRF_COOKIE_HEADERLESS_403` (`curl.exe`): **HTTP 403**
  - `CSRF_COOKIE_SAME_ORIGIN` (`curl.exe`): **HTTP 401** (passed CSRF, rejected opaque JWT)
  - `CSRF_CROSS_ORIGIN_403`: **HTTP 403**
  - `CSRF_FETCH_META_403`: **HTTP 403**
- **Secret scan (excluding `.env*`, `node_modules`, `.next`):** **0 matches**

---

## 15. Browser Testing Results

Executed via built-in browser subagent against `http://127.0.0.1:3104` (`next@16.5.3` production server; host-verified origin `http://127.0.0.1:3104`, no blocked origins):

| Page / Flow | Result | Notes |
|---|---|---|
| `/` (Desktop 862×770) | **PASS** | HTTP 200; Framer Motion scroll animations active; `/logo.jpg` + Unsplash images loaded (`visible: true`). |
| `/` (Mobile 390×844) | **PASS** | No horizontal overflow or clipping (`380px` containers). |
| `/login` | **PASS** | HTTP 200; form, password toggle, resend button, Google button rendered. |
| `/signup` | **PASS** | HTTP 200; all 4 fields & Google button rendered. |
| `/forgot-password` | **PASS** | HTTP 200; email field & reset button rendered. |
| `/discover` | **PASS (graceful 503)** | HTTP 200; gracefully displayed `"Discovery is temporarily unavailable."` without crashing when Redis/DB unavailable. Minor UX note: navbar hash links point to `/discover#...`. |
| `/dashboard` (unauthenticated) | **PASS** | Redirected cleanly to `/login`. |
| Console / Hydration errors | **PASS** | **0** HUD console errors, **0** hydration errors across all pages. |
| CSP Report-Only | **OBSERVED** | Browser sent `POST /api/csp-report` due to report-only `style-src-elem 'self' 'nonce-...'`; endpoint returned `503` because `TRUSTED_PROXY_IP_HEADER` was unset (proves fail-closed protection). Enforced `script-src` did not break any page. |

**Not tested in browser (requires staging env / test account):** Authenticated login/signup/OAuth round-trip, email verification, password reset email delivery, profile editing/saving, avatar & resume upload/PDF iframe viewing, OneMe Flow QR/Nearby exchange, Tools email signature clipboard paste into Gmail/Outlook, AI profile-copy generation, offline Service Worker cycle, logout cache purge.

---

## 16. Remaining Risks & Security Score

**Overall Security Score: 86 / 100** *(category weights sum to 100%)*

| Category | Weight | Score (0–100) | Weighted |
|---|---:|---:|---:|
| Authentication & Session Security | 15% | 92 | 13.80 |
| Authorization & Access Control | 15% | 91 | 13.65 |
| Input Validation & Injection Prevention | 10% | 94 | 9.40 |
| XSS & Client-Side Security | 12% | 95 | 11.40 |
| Security Headers & CSP | 10% | 90 | 9.00 |
| CSRF & Origin Protection | 8% | 94 | 7.52 |
| Rate Limiting & Abuse Protection | 8% | 88 | 7.04 |
| File Uploads & Resume Delivery | 6% | 88 | 5.28 |
| Dependency & Supply Chain Security | 8% | 72 | 5.76 |
| Secrets & Configuration Hygiene | 8% | 45 | 3.60 |
| **Total** | **100%** | — | **86.45 → 86 / 100** |

**Remaining Risks:** Unrotated credentials (`VULN-006`), `nodemailer@7.0.13` high advisory pinned by `next-auth@4` peer range (`VULN-008`), unverified authenticated staging E2E flows, external Cloudinary preset settings & Atlas IP allowlist, accepted username `409` enumeration (`NEW-005`), no MFA/TOTP, and no account deletion endpoint.

---

## 17. Production Readiness Assessment

| Environment | Verdict | Rationale |
|---|---|---|
| **Local development** | **READY** | Clean `next@16.5.3` build, 40/40 unit tests, 0 lint errors, unauthenticated browser QA clean. |
| **Vercel staging** | **CONDITIONALLY READY** | Safe to deploy for authenticated E2E QA once credentials are rotated in Vercel Env Vars and staging tests are run. |
| **Self-hosted staging** | **CONDITIONALLY READY** | Requires setting `TRUSTED_PROXY_IP_HEADER` (and `TRUSTED_PROXY_HOPS` if using `x-forwarded-for`) behind a trusted proxy, plus credential rotation. |
| **Production with real users** | **NOT READY** | Mandatory blockers remain: (1) manual rotation of all 7 credential sets, (2) full authenticated staging E2E QA (including Gmail/Outlook signature paste, resume PDF iframe, Google OAuth, Flow/Nearby, logout), (3) decision/remediation plan for `nodemailer@7.0.13` (e.g., prefer Brevo HTTPS API), and (4) external Cloudinary/Atlas security checks. |
