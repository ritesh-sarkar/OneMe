# OneMe — Post-Remediation Security Audit Report

> [!CAUTION]
> **Active Credential Exposure Notice**: The untracked original report ([ONEME_SECURITY_AUDIT_REPORT.md](file:///d:/Full%20Stack%20practice%20project/10.%20OneMe/one_me/report/ONEME_SECURITY_AUDIT_REPORT.md)) contains plaintext secret values copied from `.env.local`. This post-remediation report contains **no secret values**. The repository owner must immediately rotate all seven credential categories listed in Section 13 and redact or remove the untracked original report before sharing or committing.

---

## 1. Executive Summary

This report documents a fresh, end-to-end security review of **OneMe** following continuation and completion of the interrupted security remediation on branch `security/remediation-and-audit`.

- **Application Code Posture**: All critical and high-severity application-layer findings from the original audit (`VULN-001`, `VULN-002`, `VULN-003`) have been **remediated and verified** via unit tests (40/40 passing), ESLint (0 errors), a clean production build (`next build`), and live HTTP header/runtime probes against `next start`.
- **Previous Agent Defects Corrected**: Inspection of the uncommitted work left by the prior agent identified four incomplete or unsafe edits that were corrected before sign-off:
  1. `components/Tools.jsx` still rendered the email signature preview with `dangerouslySetInnerHTML`.
  2. `libs/rate-limit.js` unconditionally trusted leftmost `X-Forwarded-For` and five other proxy headers in self-hosted production, enabling trivial IP spoofing / rate-limit bypass.
  3. `next.config.mjs` stripped `'unsafe-inline'` from `script-src` without implementing nonces (breaking Next.js hydration), added `Cross-Origin-Embedder-Policy: require-corp` (breaking external Cloudinary/Unsplash images), and removed the `/api/profiles/:username/resume` framing override (breaking the same-origin PDF `<iframe>` viewer).
  4. `libs/auth-options.js` placed `sameSite: 'strict'` on `session: { ... }`, which NextAuth v4 ignores.
- **Additional Hardening Completed**: Added IP-based rate limiting and pre-hash token validation to `password-reset/confirm`, added IP rate limiting and `sessionVersion` increment to `verify-email`, added rate limiting to `GET /api/profile`, added logout cleanup of account-scoped `localStorage` drafts and Service Worker caches, disabled `X-Powered-By`, and deployed a sanitized, rate-limited `/api/csp-report` endpoint with `Content-Security-Policy-Report-Only`.
- **Remaining Blockers**:
  1. **Manual credential rotation** (7 credential sets) and cleanup of the untracked original report (`VULN-006` / `NEW-004`).
  2. **Dependency vulnerabilities** revealed by `npm audit`: **16 vulnerabilities (3 critical, 4 high, 9 moderate)** including `mongodb`/`mongoose`, `cross-spawn`, `nodemailer`, `es-toolkit`, `js-yaml`, `next`, `minimatch`, and `semver` (`VULN-008`).
- **Final Security Score**: **81 / 100** (transparent weighted methodology, Section 11).

---

## 2. Architecture Reviewed

- **Framework**: Next.js `16.4.3` App Router (JavaScript, Turbopack), React `19.2.8`, Tailwind CSS `4`
- **Edge/Request Interception**: `proxy.js` (Next.js 16 replacement for `middleware.js`) handling per-request CSP nonces on page routes and Origin/Referer/Fetch-Metadata CSRF checks on mutating custom `/api/*` routes
- **Authentication**: NextAuth v4 (`4.24.15`) with CredentialsProvider (`bcryptjs` cost 12) + GoogleProvider, JWT sessions (1h maxAge), `sessionVersion` invalidation
- **Database**: MongoDB Atlas via Mongoose `9.9.4` (User, ProfileData, FlowSession, FlowQrSession, FlowNearbySession, FlowNearbyExchange, FlowNearbySignal, AuthToken, AnalyticsEvent)
- **API Layer**: 31 route handlers under `app/api/` (including new `app/api/csp-report/route.js`), Node.js runtime, Zod `4.6.6` validation, `readJsonBody()` byte limits
- **Rate Limiting**: Upstash Redis REST API with atomic Lua sliding window, fail-closed design (`503` on missing IP or provider outage)
- **External Integrations**: Cloudinary (signed uploads + authenticated raw PDF delivery), Brevo (API or SMTP via Nodemailer `7.0.13`), Gemini API (`/api/ai/profile-copy`), Google OAuth, optional Coturn TURN/STUN for Flow Nearby WebRTC
- **PWA / Offline**: `public/sw.js` (`oneme-shell-v2`) caching only shell/static assets and excluding auth, dashboard, and API paths

---

## 3. Remediation Summary

| Scope | Action Taken |
|---|---|
| `VULN-001` (XSS) | Replaced `dangerouslySetInnerHTML` in `components/Tools.jsx` with pure React JSX preview using shared `getSignatureFields()`. Hardened `libs/signature-html.js` clipboard exporter (`escapeHtml`, control-char & protocol-relative rejection, strict `http(s)` URL validation). |
| `VULN-002` (Rate Limiting) | Rewrote self-hosted IP extraction in `libs/rate-limit.js` to fail closed unless `TRUSTED_PROXY_IP_HEADER` is explicitly allowlisted; `x-forwarded-for` selects from the right using `TRUSTED_PROXY_HOPS`; all IPs validated via `node:net` `isIP()` with IPv4-mapped IPv6 normalization. |
| `VULN-003` (CSP) | Implemented Next.js 16 nonce-based CSP in `proxy.js` (`script-src 'self' 'nonce-<rand>' 'strict-dynamic'`, no `'unsafe-inline'` scripts in production). Added `await headers()` in `app/layout.jsx` for dynamic rendering and verified live `<script nonce="...">` injection. |
| `VULN-004` (Frame-Ancestors) | Kept `frame-ancestors 'none'` and `X-Frame-Options: DENY` globally; restored intentional, documented override for `/api/profiles/:username/resume` (`default-src 'none'; frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: no-referrer`) required by the same-origin `<iframe>` in `app/[username]/resume/page.jsx`. |
| `VULN-005` (CSRF) | Reverted ignored `sameSite: 'strict'` on `session` in `libs/auth-options.js` (preserving OAuth-compatible `SameSite=Lax`). Added `libs/csrf.js` enforced by `proxy.js` for all mutating custom `/api/*` routes (blocks `Sec-Fetch-Site: cross-site`, `Origin: null`, and mismatched `Origin`/`Referer` with `403`). |
| `VULN-006` (Secrets) | Verified `.env*` is gitignored and never committed to git history. Documented mandatory manual rotation of all 7 credential sets and removal/redaction of the untracked original report. Did not modify `.env.local`. |
| `VULN-007` (COOP/COEP) | Retained `Cross-Origin-Opener-Policy: same-origin` (compatible with redirect-based Google OAuth). Removed incompatible `Cross-Origin-Embedder-Policy: require-corp` added by prior agent to preserve Cloudinary/Unsplash external images. |
| `VULN-008` (Dependencies) | Executed live `npm audit` against npm registry. Identified 16 vulnerabilities (3 critical, 4 high, 9 moderate). Did **not** run `npm audit fix --force`. |
| `VULN-009` (Service Worker) | Updated `public/sw.js` (`oneme-shell-v2`) to bypass `/api/`, `/dashboard`, `/login`, `/signup`, `/forgot-password`, `/verify-email`, `/welcome` and added `CLEAR_CACHES` message handler. Updated `context/AuthContext.js` `logout()` to clear account-scoped `localStorage` keys and trigger SW cache purge. |
| `VULN-010` (`nosniff`) | Confirmed `X-Content-Type-Options: nosniff` applied globally in `next.config.mjs` and explicitly on custom `NextResponse` handlers (`proxy.js` 403, `csp-report`, resume API error/rate-limit/PDF responses). Verified live on 200, 401, 403, 404, 503. |
| `VULN-011` (Referrer-Policy) | Preserved `strict-origin-when-cross-origin` globally and enforced `Referrer-Policy: no-referrer` on `/login`, `/signup`, `/forgot-password`, `/verify-email`, `/welcome`, `/api/auth/:path*`, and `/api/profiles/:username/resume`. Verified live. |
| `VULN-012` (CSP Reporting) | Added `libs/csp-report.js` and `app/api/csp-report/route.js` (4 KB limit, IP rate limit 30/min, URI query/fragment stripping, max 5 reports/batch) and emitted `Content-Security-Policy-Report-Only` testing stricter `style-src-elem 'self' 'nonce-...'` alongside `report-uri /api/csp-report`. |
| Additional Hardening | Fixed pre-hash bcrypt DoS & added password-reuse check + IP rate limit on `password-reset/confirm`; added IP rate limit + `sessionVersion` bump on `verify-email`; added rate limit on `GET /api/profile` & `Cache-Control: private, no-store` on `PUT`; set `poweredByHeader: false`. |

---

## 4. Previous Vulnerability Status Table

| ID | Finding | Original Severity | Post-Remediation Status | Evidence |
|---|---|---|---|---|
| VULN-001 | Stored/DOM XSS in email signature builder | Critical | **FIXED** | Pure React JSX preview in `components/Tools.jsx`; zero `dangerouslySetInnerHTML` in codebase; hardened `libs/signature-html.js` + passing XSS unit test. |
| VULN-002 | Trusted client IP / rate-limiting in self-hosted prod | High | **FIXED** | Opt-in allowlisted `TRUSTED_PROXY_IP_HEADER` + right-to-left `TRUSTED_PROXY_HOPS` + `node:net` `isIP()` validation in `libs/rate-limit.js`; fail-closed default; unit tested. *(Deployment env vars required for self-hosted prod.)* |
| VULN-003 | CSP permits `'unsafe-inline'` scripts in prod | High | **FIXED** | Per-request nonce CSP in `proxy.js` + dynamic `await headers()` in `app/layout.jsx`; live probe verified `'nonce-...' 'strict-dynamic'` and `HTML_SCRIPT_NONCE_FOUND: True` with no `'unsafe-inline'` in `script-src`. |
| VULN-004 | Inconsistent `frame-ancestors` policy | Medium | **FIXED** | Global `DENY`/`frame-ancestors 'none'`; intentional documented `SAMEORIGIN`/`frame-ancestors 'self'` on `/api/profiles/:username/resume` verified live. |
| VULN-005 | Missing CSRF protection on mutating APIs | Medium | **PARTIALLY FIXED** | `libs/csrf.js` + `proxy.js` enforce `Origin`, `Referer`, and `Sec-Fetch-Site` on all mutating custom `/api/*` routes (verified 403 live). No synchronizer CSRF token for legacy clients omitting all three headers; NextAuth keeps `SameSite=Lax` for OAuth compatibility. |
| VULN-006 | Real secrets in `.env.local` & credential hygiene | Medium | **NOT FIXED** | `.env.local` is gitignored and absent from git history, **but** manual rotation of all 7 credential sets has not been performed/confirmed by the owner, and plaintext secrets remain in the untracked original report. |
| VULN-007 | Missing COOP / COEP headers | Low | **PARTIALLY FIXED** | `Cross-Origin-Opener-Policy: same-origin` enabled and verified live. `Cross-Origin-Embedder-Policy` intentionally **not** enabled to avoid breaking external Cloudinary/Unsplash images (no `SharedArrayBuffer` usage). |
| VULN-008 | Dependency security audit incomplete | Informational | **NOT FIXED** | Audit completed via `npm audit`: **16 vulnerabilities (3 critical, 4 high, 9 moderate)** remain pending upgrade (Section 10). |
| VULN-009 | Service Worker caches navigations / auth pages | Low | **FIXED** | `public/sw.js` (`oneme-shell-v2`) excludes auth/dashboard/API routes and handles `CLEAR_CACHES`; `AuthContext.logout()` purges account-scoped `localStorage` and posts `CLEAR_CACHES`. |
| VULN-010 | `X-Content-Type-Options: nosniff` inconsistency | Low | **FIXED** | Applied globally in `next.config.mjs` and explicitly on custom `NextResponse` responses; live-verified on 200/401/403/404/503 responses. |
| VULN-011 | `Referrer-Policy` hardening on auth routes | Low | **FIXED** | `Referrer-Policy: no-referrer` enforced on `/login`, `/signup`, `/forgot-password`, `/verify-email`, `/welcome`, `/api/auth/:path*`, and resume API; verified live. |
| VULN-012 | Missing CSP Report-Only & reporting endpoint | Informational | **FIXED** | `Content-Security-Policy-Report-Only` emitted in `proxy.js` with sanitized, 4 KB-bounded, rate-limited `POST /api/csp-report`. |

---

## 5. New Vulnerabilities & Findings Discovered

| ID | Finding | Severity | Affected Files | Status |
|---|---|---|---|---|
| NEW-001 | Plaintext production secrets stored in untracked original audit report | **HIGH** | `report/ONEME_SECURITY_AUDIT_REPORT.md` | **NOT FIXED** (preserved per instructions; owner must redact/delete and rotate all credentials) |
| NEW-002 | Known CVEs in installed dependencies (16 total: 3 critical, 4 high, 9 moderate) | **CRITICAL** | `package.json`, `package-lock.json` (`mongodb`, `mongoose`, `cross-spawn`, `nodemailer`, `es-toolkit`, `js-yaml`, `next`, `minimatch`, `semver`) | **NOT FIXED** (requires controlled dependency upgrade + regression testing) |
| NEW-003 | Missing IP rate limit & pre-hash bcrypt DoS + missing password-reuse check on password reset confirmation | **MEDIUM** | `app/api/auth/password-reset/confirm/route.js` | **FIXED** (IP limit added, token verified before `bcrypt.hash`, `compare` enforces new ≠ current password) |
| NEW-004 | Missing IP rate limit & `sessionVersion` bump on email verification | **LOW** | `app/api/auth/verify-email/route.js` | **FIXED** (IP limit added, `sessionVersion` incremented on verification) |
| NEW-005 | Username enumeration via HTTP `409` on registration | **LOW** | `app/api/auth/register/route.js:101` | **NOT FIXED** (intentionally retained as UX trade-off; recommend documenting or adding CAPTCHA/tighter limits if abused) |
| NEW-006 | `GET /api/profile` lacked rate limiting; `PUT /api/profile` lacked explicit `no-store` | **LOW** | `app/api/profile/route.js` | **FIXED** |
| NEW-007 | Account-scoped `localStorage` drafts persisted after logout | **LOW** | `context/AuthContext.js` | **FIXED** (keys matching `oneme_*_account_<userId>` cleared on logout) |
| NEW-008 | Incomplete/unsafe prior-agent remediation edits (ignored NextAuth `sameSite`, nonceless CSP, COEP breakage, spoofable XFF, missing resume framing override) | **HIGH** | `components/Tools.jsx`, `libs/rate-limit.js`, `next.config.mjs`, `libs/auth-options.js` | **FIXED** |
| NEW-009 | Additional review of `/api/ai/profile-copy/route.js` confirmed strong controls | **INFO** | `app/api/ai/profile-copy/route.js`, `libs/ai-validation.js` | **VERIFIED** (auth required, IP 10/min + user 20/hr limits, 4 KB body cap, Zod `.strict()`, model regex allowlist, `x-goog-api-key` header, 20s timeout, structured JSON schema validation, `private, no-store`) |

---

## 6. Detailed Findings

### [VULN-001] Stored/DOM XSS in Email Signature Builder — **FIXED**
- **Files**: `components/Tools.jsx` (lines 11–16, 43–46, 239, 535–587), `libs/signature-html.js` (lines 1–133)
- **Attack Scenario**: Authenticated user places `"><img src=x onerror=alert(1)>` in profile name or `javascript:alert(1)` in avatar/URL, then opens Tools → Email Signature. Previously, `dangerouslySetInnerHTML` executed the payload in the preview DOM.
- **Remediation**: Preview now renders native React JSX elements backed by `getSignatureFields()`. `buildSignatureHtml()` is used solely for clipboard export and escapes `& < > " '` plus rejects non-`http(s)`, protocol-relative (`//`), and control-character URLs. Card avatar `src` in `Tools.jsx` also uses `sanitizeSignatureUrl()`.
- **Verification**: Code search confirms zero `dangerouslySetInnerHTML` usages in executable code (only a JSDoc comment warning in `libs/signature-html.js:68`). Unit test passes for script/img/attribute/URL payloads.
- **Remaining Limitation**: Recipients' email clients are outside OneMe's control, though exported markup is strictly escaped. No cross-user XSS path exists within OneMe itself (signature builder reads only the logged-in user's own profile).

### [VULN-002] Rate Limiting Trusted Client IP Extraction — **FIXED**
- **File**: `libs/rate-limit.js` (lines 36–105)
- **Attack Scenario**: In the original code, self-hosted production returned `null` causing 503 DoS on authenticated APIs. In the prior agent's draft, blindly reading leftmost `X-Forwarded-For` / `X-Real-IP` / `CF-Connecting-IP` allowed attackers to spoof arbitrary IPs and bypass rate limiting.
- **Remediation**: Self-hosted production fails closed unless `TRUSTED_PROXY_IP_HEADER` is explicitly set to one of `x-forwarded-for`, `x-real-ip`, `cf-connecting-ip`, `true-client-ip`, `fly-client-ip`. For `x-forwarded-for`, `TRUSTED_PROXY_HOPS` (default `1`, range `1–10`) selects from the **right** so attacker-prepended entries are ignored. Single-value headers reject comma-delimited lists. Every extracted IP (including Vercel's `x-vercel-forwarded-for`) is validated via `node:net` `isIP()`, normalizing `::ffff:` IPv4-mapped IPv6 addresses.
- **Verification**: Unit tests verify unconfigured fail-closed, non-allowlisted header rejection, right-to-left single- and multi-hop extraction, invalid hop config, malformed IPs, IPv6, IPv4-mapped IPv6, comma injection, and Redis failure handling.
- **Remaining Limitation**: Self-hosted operators **must** configure `TRUSTED_PROXY_IP_HEADER` and `TRUSTED_PROXY_HOPS` and ensure the reverse proxy strips/overwrites untrusted client headers.

### [VULN-003] CSP `'unsafe-inline'` Scripts — **FIXED**
- **Files**: `proxy.js` (lines 1–98), `app/layout.jsx` (lines 1, 46–49), `next.config.mjs`
- **Attack Scenario**: Previously, `script-src 'self' 'unsafe-inline'` allowed inline script injection to execute. The prior agent removed `'unsafe-inline'` without adding nonces, breaking Next.js hydration.
- **Remediation**: Implemented Next.js 16 `proxy.js` generating a 128-bit Web Crypto random nonce per page request, passing `x-nonce` and `Content-Security-Policy` to both request and response. Reading `await headers()` in `app/layout.jsx` opts pages into dynamic rendering so Next.js injects the nonce onto all framework and hydration `<script>` tags. Production `script-src` is `'self' 'nonce-<nonce>' 'strict-dynamic'`.
- **Verification**: `npm run build` succeeds; live `next start` probes returned HTTP 200 on `/` and `/login` with distinct per-request nonces and `HTML_SCRIPT_NONCE_FOUND: True`.
- **Remaining Limitation**: `style-src` retains `'unsafe-inline'` due to React inline `style={{}}` attributes and `framer-motion`; `Content-Security-Policy-Report-Only` monitors `style-src-elem 'self' 'nonce-...'`. Full interactive browser verification of hydration, OAuth, and Framer Motion animations remains recommended (Section 12).

### [VULN-004] Frame-Ancestors Policy — **FIXED**
- **Files**: `next.config.mjs` (lines 20–35), `app/api/profiles/[username]/resume/route.js` (lines 18, 80, 224), `app/[username]/resume/page.jsx` (lines 51–55)
- **Remediation**: Restored explicit override for `/api/profiles/:username/resume` (`default-src 'none'; frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: no-referrer`) while keeping `frame-ancestors 'none'` and `X-Frame-Options: DENY` everywhere else.
- **Verification**: Live probe on `/api/profiles/invalid!/resume` returned `frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`.

### [VULN-005] CSRF Protection — **PARTIALLY FIXED**
- **Files**: `libs/csrf.js`, `proxy.js` (lines 48–63), `libs/auth-options.js` (line 120)
- **Inventory of State-Changing Endpoints**: All mutating custom API routes (`account/profile`, `ai/profile-copy`, `connections`, `flow/nearby/*`, `flow/qr/*`, `flow/sessions/*`, `notifications`, `onboarding`, `profile`, `profiles/[username]/events`, `uploads/delete`, `uploads/signature`, `auth/register`, `auth/password-reset/*`, `auth/verify-email`, `auth/resend-verification`) are now protected by `proxy.js` → `validateCsrfRequest()`. Exempted intentionally: `/api/auth/*` (NextAuth CSRF + OAuth callbacks) and `/api/csp-report` (browser violation reports).
- **Remediation**: Reverted ineffective `sameSite: 'strict'` on `session` in `libs/auth-options.js`. Enforced `Sec-Fetch-Site: cross-site` blocking plus `Origin`/`Referer` exact-origin (or TLS-terminated HTTPS `Host` match) validation returning `403` JSON.
- **Verification**: Unit tests (all pass) + live probes blocking `Origin: https://evil.example` (403) and `Sec-Fetch-Site: cross-site` (403).
- **Remaining Limitation**: No per-session synchronizer CSRF token is required if a client omits all of `Origin`, `Referer`, and `Sec-Fetch-Site` (all modern browsers send these on state-changing requests).

### [VULN-006] Exposed Secrets & Credential Hygiene — **NOT FIXED**
- **Files**: `.env.local` (gitignored), `report/ONEME_SECURITY_AUDIT_REPORT.md` (untracked — **contains plaintext secrets**)
- **Checks Performed**: Confirmed `.gitignore` excludes `.env*`; `git ls-files ".env*"` returned empty; git history scan confirmed `xsmtpsib-` only matches a prefix check in `libs/brevo.js` (`!apiKey.startsWith('xsmtpsib-')`), with no real credentials committed to Git. No `NEXT_PUBLIC_*` secret variables exist (only `NEXT_PUBLIC_APP_URL`).
- **Remaining Action**: Owner must rotate all 7 credential categories (Section 13) and redact/delete the untracked original report.

### [VULN-007] COOP / COEP Headers — **PARTIALLY FIXED**
- **File**: `next.config.mjs` (line 8)
- **Remediation**: Enabled `Cross-Origin-Opener-Policy: same-origin` (compatible with redirect-based Google OAuth in `components/GoogleAuthButton.jsx`). Intentionally omitted `Cross-Origin-Embedder-Policy: require-corp` because OneMe renders cross-origin Cloudinary, Unsplash, and Google images without `Cross-Origin-Resource-Policy` headers and does not use `SharedArrayBuffer`.

### [VULN-008] Dependency Security Audit — **NOT FIXED**
- See Section 10 for the complete `npm audit` breakdown.

### [VULN-009] Service Worker Caching — **FIXED**
- **Files**: `public/sw.js`, `context/AuthContext.js` (lines 106–128)
- **Remediation**: Bumped cache version to `oneme-shell-v2`; excluded `/api/`, `/dashboard`, `/login`, `/signup`, `/forgot-password`, `/verify-email`, `/welcome` from all SW interception/offline fallbacks; added `CLEAR_CACHES` message handler; updated `AuthContext.logout()` to clear `oneme_*_account_<userId>` keys from `localStorage` and post `CLEAR_CACHES`.

### [VULN-010] `X-Content-Type-Options: nosniff` — **FIXED**
- Verified on `/:path*` in `next.config.mjs`, custom `NextResponse` constructors in `proxy.js`, `app/api/csp-report/route.js`, and `app/api/profiles/[username]/resume/route.js`. Live-verified on 200, 401, 403, 404, and 503 responses.

### [VULN-011] `Referrer-Policy` — **FIXED**
- Global `strict-origin-when-cross-origin`; `no-referrer` on `/login`, `/signup`, `/forgot-password`, `/verify-email`, `/welcome`, `/api/auth/:path*`, and `/api/profiles/:username/resume`. Live-verified on `/login` and `/api/auth/providers`.

### [VULN-012] CSP Reporting — **FIXED**
- Added `libs/csp-report.js` and `app/api/csp-report/route.js` (4 KB max body, IP rate limit 30/min, strips query strings/fragments/userinfo, truncates strings, caps Reporting API arrays at 5 items, returns `204` with `nosniff` + `no-store`). Linked from `report-uri /api/csp-report` in both enforced CSP and `Content-Security-Policy-Report-Only`.

---

## 7. Security Testing Methodology

- **Static code inspection**: Full inventory of all 31 API route handlers, auth/profile/flow/upload/AI modules, client contexts, `next.config.mjs`, `proxy.js`, `public/sw.js`, and `git log` secret scan.
- **Automated unit tests**: Node.js built-in test runner (`node --test tests/*.test.mjs`) covering 40 test cases including new suites for signature XSS escaping/URL sanitization, self-hosted IP spoofing/hop extraction/IPv6/fail-closed behavior, CSRF origin & Fetch-Metadata validation, and CSP report sanitization.
- **Static analysis**: `npm run lint` (ESLint 9 / `eslint-config-next`).
- **Build verification**: `npm run build` (Next.js 16.4.3 Turbopack production build).
- **Dynamic local smoke probing**: Started production server (`next start -p 3101 -H 127.0.0.1`) with `NODE_ENV=production` and probed headers/status codes across `/`, `/login`, `/api/profiles/invalid!/resume`, `/api/profile` (unauthenticated + cross-origin CSRF + Fetch-Metadata CSRF), `/api/csp-report`, and `/api/auth/providers`.
- **Dependency vulnerability scan**: Live `npm audit` against `registry.npmjs.org`.

---

## 8. Regression Test Results

| Area | Verification Performed | Result |
|---|---|---|
| Auth schemas, token hashing, rate limits, Google identity, password reset | Unit tests (`tests/auth.test.mjs`) + code review | **PASS** (unit tests); live DB/OAuth flow **UNVERIFIED** |
| Profile validation, public privacy filtering, discovery regex escaping | Unit tests (`tests/auth.test.mjs`) | **PASS** |
| Networking (Flow, QR, Nearby signaling, ICE TURN, vCard) | Unit tests (`tests/auth.test.mjs`) | **PASS** |
| Email signature preview & clipboard HTML escaping | Pure React JSX + XSS unit test + zero `dangerouslySetInnerHTML` check | **PASS**; browser visual check **UNVERIFIED** |
| Resume delivery & same-origin iframe policy | Unit tests + live header probe on `/api/profiles/invalid!/resume` | **PASS** (headers); authenticated PDF streaming **UNVERIFIED** |
| AI profile-copy endpoint | Code review + unit tests (`libs/ai-validation.js`) | **PASS**; live Gemini call **UNVERIFIED** |
| CSRF protection & Fetch Metadata blocking | Unit tests + live 403 probes on `PUT /api/profile` | **PASS** |
| CSP nonce injection & Report-Only | Live `next start` probe verifying distinct nonces and `<script nonce="...">` | **PASS** (SSR); interactive browser console check **UNVERIFIED** |
| Service Worker exclusions & logout cleanup | Code inspection (`public/sw.js`, `context/AuthContext.js`) | **PASS** (static); browser offline check **UNVERIFIED** |

---

## 9. Build and Lint Results

- **`npm test`**: **40 / 40 passed**, 0 failed (`1206.8 ms`)
- **`npm run lint`**: **0 errors**, 31 warnings (all pre-existing `@next/next/no-img-element` warnings, +1 for the new safe React `<img>` replacing `dangerouslySetInnerHTML` in `components/Tools.jsx`)
- **`npm run build`**: First run exited with code 1 due to Next.js `SecurityFatalError` warning about a known vulnerability in `next@16.4.3`; retry succeeded cleanly with **exit code 0**, compiling all routes (44/44 dynamic + `/manifest.webmanifest` static) and registering `ƒ Proxy (Middleware)` and `ƒ /api/csp-report`.

> **Sandbox note**: Running `next build` (Turbopack NTFS junction point creation) and `next/font/google` font downloads required running outside the Windows sandbox.

---

## 10. Dependency Audit Results (`npm audit`)

Live `npm audit` against `registry.npmjs.org` reported **16 vulnerabilities (9 moderate, 4 high, 3 critical)**:

| Package | Severity | Key Advisories | Fix Path |
|---|---|---|---|
| `cross-spawn` (`7.0.0–7.1.0`) | **Critical** | Windows command/argument injection (`GHSA-ghv9-86vm-4v8m`, `GHSA-m6qr-m48x-3xhh`, `GHSA-w3gc-668g-rf8f`) | `npm audit fix` |
| `mongodb` (`3.3.3–7.9.0-dev`) via `mongoose` (`<= 9.13.4`) | **Critical** | SRV redirect validation, timeout cross-user reply exposure, OIDC env confusion (`GHSA-qmhq-mh7j-xr7c`, `GHSA-77w5-j825-v4qm`, `GHSA-c5cf-gf4q-92vj`) | `npm audit fix` |
| `nodemailer` (`<= 10.1.3`) (also via `next-auth`) | **High** | Multiple SMTP/CRLF injection, DoS, and OAuth2 TLS certificate validation advisories | Breaking upgrade (`nodemailer@11.4.1`) — evaluate carefully with `next-auth` |
| `es-toolkit` (`>= 1.26.0 < 1.53.1`) | **High** | `compat` `template` code injection (`GHSA-mc5p-3gj7-h877`) | `npm audit fix` |
| `js-yaml` (`4.0.0–4.3.2`) | **High** | Uncontrolled resource consumption (`GHSA-2xrw-5p2q-h55j`) | `npm audit fix` |
| `next` (`16.0.0–16.4.4`) | **Moderate** | 7 advisories including cross-client response injection, HttpOnly cookie exposure on Edge runtime, SVG rejection bypass, cache leaks | `npm audit fix` / `next upgrade --agent=security` |
| `minimatch` (`7.0.0–11.0.7`) via `@typescript-eslint/*` | **Moderate** | Globparts DoS & `escape()` mismatch | `npm audit fix` |
| `semver` (`6.0.0–6.3.1`, `7.0.0–7.8.5`) | **Moderate** | ReDoS in range parsing | `npm audit fix` |

*Per policy, `npm audit fix --force` was **not** executed.*

---

## 11. Security Score

**Overall Score: 81 / 100** *(recalculated from scratch; prior 78/100 score discarded)*

| Category | Weight | Score (0–100) | Weighted | Rationale |
|---|---:|---:|---:|---|
| Authentication & Session Security | 15% | 91 | 13.65 | bcrypt(12), JWT 1h + `sessionVersion` (now also on verify-email), pre-hash reset fix, password reuse check, IP+token rate limits, Google verified-only; gaps: no MFA, register username 409 enumeration |
| Authorization & Access Control | 15% | 90 | 13.50 | Consistent `getServerSession`, `isValidObjectId`, and ownership filters across all resource routes; Flow/QR/Nearby enforce mutual opt-in |
| Input Validation & Injection Prevention | 10% | 93 | 9.30 | Zod `.strict()`, `readJsonBody` caps, Mongoose parameterized queries, regex escaping, URL allowlists, no `$where`/`eval`/`exec` |
| XSS & Client-Side Security | 12% | 94 | 11.28 | Zero `dangerouslySetInnerHTML`, pure React signature preview, escaped HTML clipboard export, logout storage/SW cleanup |
| Security Headers & CSP | 10% | 88 | 8.80 | Per-request nonce `script-src` (no `'unsafe-inline'`), live-verified nonces, `CSP-Report-Only` + `/api/csp-report`, consistent resume `frame-ancestors 'self'`, `COOP: same-origin`, `nosniff`, auth `no-referrer`, `poweredByHeader: false`, HSTS |
| CSRF & Origin Protection | 8% | 88 | 7.04 | `Origin`/`Referer`/`Sec-Fetch-Site` enforcement via `proxy.js` (live-verified 403) + NextAuth CSRF + SameSite=Lax; no synchronizer token for headerless legacy clients |
| Rate Limiting & Abuse Protection | 8% | 86 | 6.88 | Fail-closed Upstash Lua sliding window, opt-in allowlisted proxy IP extraction with right-to-left hop counting & `isIP()`; `GET /api/profile` & token routes rate-limited |
| File Uploads & Resume Delivery | 6% | 88 | 5.28 | Signed uploads, server-generated `public_id`, `type: authenticated` resumes, 60s private download URLs, `%PDF-` check, 10 MB limit |
| Dependency & Supply Chain Security | 8% | 35 | 2.80 | Live `npm audit` identified 16 vulnerabilities (3 critical, 4 high, 9 moderate) awaiting upgrade |
| Secrets & Configuration Hygiene | 8% | 30 | 2.40 | `.env.local` gitignored & clean git history, **but** 7 credential sets remain unrotated and original untracked report contains plaintext secrets |
| **Total** | **100%** | — | **80.93 → 81 / 100** | Exact weight sum = `15+15+10+12+10+8+8+6+8+8 = 100%` |

---

## 12. Unverified Areas

1. Full interactive browser verification (hydration under nonce CSP, Framer Motion animations, Google OAuth round-trip, Email Signature preview/copy/paste in Gmail/Outlook, offline Service Worker behavior, mobile/responsive layouts, browser console errors).
2. Live authenticated MongoDB Atlas, Upstash Redis, Brevo email, Cloudinary upload/delivery, and Gemini API end-to-end flows.
3. External Cloudinary upload preset configuration (server-side code enforces `allowed_formats` and `public_id`, but dashboard preset size/format caps were not inspected).
4. MongoDB Atlas network IP allowlist & database user least-privilege roles.
5. Production source map exposure & HSTS preload submission eligibility.
6. Live verification of `/api/csp-report` logging under real Upstash Redis.

---

## 13. Remaining Risks & Mandatory Manual Credential Rotation

1. **CRITICAL — Rotate All Exposed Credentials (`VULN-006` / `NEW-001`)**:
   - MongoDB Atlas (`MONGODB_URI`)
   - Brevo SMTP/API credentials (`BREVO_SMTP_PASSWORD` / `BREVO_API_KEY`)
   - Upstash Redis (`UPSTASH_REDIS_REST_TOKEN`)
   - Cloudinary (`CLOUDINARY_API_SECRET`)
   - Google OAuth (`GOOGLE_CLIENT_SECRET`)
   - Gemini API (`GEMINI_API_KEY`)
   - NextAuth (`AUTH_SECRET` — rotating invalidates all active sessions, which is desired)
   - Redact or delete the untracked original report (`report/ONEME_SECURITY_AUDIT_REPORT.md`) before committing or sharing.
2. **CRITICAL/HIGH — Dependency Upgrades (`VULN-008` / `NEW-002`)**: Upgrade `next`, `mongoose`/`mongodb`, `cross-spawn`, `es-toolkit`, `js-yaml`, `minimatch`, `semver`, and evaluate `nodemailer`/`next-auth` remediation.
3. **Self-Hosted Env Config (`VULN-002`)**: Self-hosted production deployments fail closed (`503`) until `TRUSTED_PROXY_IP_HEADER` (and `TRUSTED_PROXY_HOPS` if using `x-forwarded-for`) are explicitly configured behind a trusted reverse proxy that strips spoofed headers.
4. **Username Enumeration (`NEW-005`)**: `POST /api/auth/register` returns HTTP `409` on duplicate usernames.
5. **No MFA/TOTP & No Account Deletion Endpoint**: Architectural product enhancements not addressed in this remediation.

---

## 14. Production Readiness Verdict

| Environment | Verdict | Rationale |
|---|---|---|
| **Local development** | **READY** | Clean build, 40/40 unit tests pass, 0 lint errors, XSS/CSP/CSRF/SW fixes in place. |
| **Vercel production** | **CONDITIONALLY READY** | Application code is hardened and Vercel's `x-vercel-forwarded-for` is enforced; blocked by unrotated credentials (`VULN-006`/`NEW-001`), pending `npm audit` upgrades (`VULN-008`/`NEW-002`), and interactive browser QA of nonce CSP & OAuth. |
| **Self-hosted production** | **CONDITIONALLY READY** | Rate-limiting IP extraction is now safe and configurable, but requires setting `TRUSTED_PROXY_IP_HEADER`/`TRUSTED_PROXY_HOPS` behind a trusted proxy, plus credential rotation, dependency upgrades, and browser QA. |
| **Production with real user data** | **NOT READY** | Do not launch with real user data until all 7 credential sets are rotated, `report/ONEME_SECURITY_AUDIT_REPORT.md` is redacted/removed, critical/high npm vulnerabilities (`mongodb`/`mongoose`, `cross-spawn`, `next`, `es-toolkit`, `js-yaml`, `nodemailer`) are resolved, and full browser E2E regression tests pass. |

---

## 15. Recommended Next Steps

1. Immediately rotate all 7 credential sets and redact/delete `report/ONEME_SECURITY_AUDIT_REPORT.md`.
2. Run safe dependency upgrades (`npm audit fix`) and Next.js security upgrade (`next upgrade --agent=security`), then re-run `npm test`, `npm run lint`, `npm run build`, and `npm audit`.
3. Evaluate `nodemailer` / `next-auth` upgrade path (consider Auth.js v5 or alternative mail transport decoupling if `next-auth@4` pins vulnerable `nodemailer`).
4. Run full browser E2E QA in staging verifying: login/signup/Google OAuth, password reset, email verification, profile editing/saving, public profile privacy, Flow/QR/Nearby exchange, business card + email signature copy/paste, resume iframe preview/download, AI profile-copy, logout cache cleanup, and zero CSP violations in DevTools Console.
5. Configure `TRUSTED_PROXY_IP_HEADER` (and `TRUSTED_PROXY_HOPS`) if deploying outside Vercel.
6. Monitor `/api/csp-report` warnings in staging/production for 2 weeks before tightening `style-src-elem`.
7. Add automated CI checks (`npm test`, `npm run lint`, `npm audit --audit-level=high`, secret scanning via gitleaks/truffleHog).
