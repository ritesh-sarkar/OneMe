# OneMe — Owner Security & Deployment Checklist

Complete every item below **before** launching OneMe to production with real user data.  
*Never paste real credentials into Git, reports, or chat.*

---

## 1. Mandatory Credential Rotation (All 7 Categories)

Plaintext values were previously present in the untracked original audit report (`report/ONEME_SECURITY_AUDIT_REPORT.md`, now redacted). Rotate every credential below immediately and revoke the old ones:

- [ ] **MongoDB Atlas (`MONGODB_URI`)**: Create a new database user password (least privilege: `readWrite` on the OneMe database only), update `MONGODB_URI`, revoke the old password, and review Atlas IP access list.
- [ ] **Brevo (`BREVO_SMTP_PASSWORD` / `BREVO_API_KEY`)**: Revoke the exposed SMTP key in Brevo. **Recommended:** Generate a **Brevo API key** instead of SMTP so email delivery uses Brevo's HTTPS API directly without relying on Nodemailer SMTP (`VULN-008` mitigation).
- [ ] **Upstash Redis (`UPSTASH_REDIS_REST_TOKEN`)**: Reset the REST token in the Upstash dashboard and verify TLS/REST URL matches your production database.
- [ ] **Cloudinary (`CLOUDINARY_API_SECRET`)**: Regenerate the API secret (or create a new API key pair and delete the old one). Also verify your Cloudinary upload presets enforce maximum file sizes and allowed formats (`jpg,png,webp,avif` for images; `pdf` with `type: authenticated` for resumes).
- [ ] **Google OAuth (`GOOGLE_CLIENT_SECRET`)**: Rotate the OAuth client secret in Google Cloud Console, confirm authorized redirect URIs match only your exact staging/production domains, and verify OAuth consent screen settings.
- [ ] **Gemini API (`GEMINI_API_KEY`)**: Revoke the exposed key in Google AI Studio / Cloud Console, issue a restricted replacement key (API restriction: Generative Language API only), and set quota/billing alerts.
- [ ] **NextAuth (`AUTH_SECRET`)**: Generate a fresh 32+ byte secret (`openssl rand -base64 32`). Rotating `AUTH_SECRET` intentionally invalidates all existing sessions.

### Environment File Reminders
- [ ] Update local `.env.local` (never commit it).
- [ ] Update all environment variables in **Vercel Project Settings → Environment Variables** (or your self-hosted secret manager), using separate credentials for staging and production.
- [ ] Verify `NEXT_PUBLIC_APP_URL` is set to your exact `https://` origin in production.
- [ ] Confirm `report/ONEME_SECURITY_AUDIT_REPORT.md` stays untracked (or delete it once no longer needed) and verify none of the earlier drafts in `report/` are accidentally committed with sensitive internal details.

---

## 2. Self-Hosted Deployment Proxy Configuration

*(Not needed on Vercel, which sets `VERCEL=1` and trusts `x-vercel-forwarded-for`.)*

If deploying via Docker, Kubernetes, VM, or Nginx/Caddy/Cloudflare:

- [ ] Set `TRUSTED_PROXY_IP_HEADER` to the **single** header your trusted reverse proxy overwrites or appends (allowed values: `x-forwarded-for`, `x-real-ip`, `cf-connecting-ip`, `true-client-ip`, `fly-client-ip`).
- [ ] If using `x-forwarded-for`, set `TRUSTED_PROXY_HOPS` (`1`–`10`, default `1`) to the exact number of trusted reverse-proxy hops appending to the header.
- [ ] Configure your edge/reverse proxy to strip or overwrite untrusted client-supplied IP headers so attackers cannot spoof rate-limit keys.
- [ ] Confirm `NODE_ENV=production` and TLS termination sends HTTPS traffic to users (HSTS + `Secure` cookies + WebRTC Nearby require HTTPS).

---

## 3. Dependency & Nodemailer Decision

- [ ] Decide on `nodemailer@7.0.13` (`VULN-008`):
  - **Recommended immediate option:** Switch production email delivery to `BREVO_API_KEY` (HTTPS API in `libs/brevo.js`), so Nodemailer SMTP is never invoked in production.
  - **Long-term option:** Plan a dedicated Auth.js v5 migration so `nodemailer` is no longer pinned by `next-auth@4`'s peer dependency range.
- [ ] Consider enabling GitHub Dependabot / `npm audit --audit-level=high` and secret scanning (e.g., `gitleaks`) in CI.

---

## 4. Authenticated Staging E2E QA Checklist

The automated browser QA verified unauthenticated pages (`/`, `/login`, `/signup`, `/forgot-password`, `/discover`, `/dashboard` redirect, mobile width). Complete these **authenticated** checks in staging using a test account:

- [ ] **Auth:** Registration → verification email → verify email (confirm new ≠ old password enforced) → login → Google OAuth round-trip → password reset request & confirm (confirm new ≠ old password enforced) → session persistence across refresh.
- [ ] **Profile & Privacy:** Edit/save profile, toggle privacy controls (`showEmail`, `showPhone`, `showLocation`, `showResume`, `allowDiscovery`, `allowContactExchange`, `allowAnalytics`), inspect public `/@username` in an incognito window.
- [ ] **Uploads & Resume:** Upload avatar, banner, credential image, and PDF resume; confirm `/<username>/resume` renders the PDF inside the same-origin `<iframe>` and `?download=1` downloads it cleanly; verify private resume returns `404` when unpublished/hidden.
- [ ] **Tools:** Flip Digital Business Card; test Email Signature preview with harmless test string (e.g., `<b>test</b>`) ensuring it renders as literal text; copy and paste exported HTML signature into Gmail/Outlook.
- [ ] **OneMe Flow:** Generate QR code, claim from a second test account, accept/decline exchange, verify selected-fields-only sharing, test Nearby WebRTC discovery/exchange over HTTPS.
- [ ] **AI Assistant:** Test `/api/ai/profile-copy` with valid prompt, short prompt (expect `400`), unauthenticated request (expect `401`), and rate-limit response (`429`).
- [ ] **PWA & Logout:** Confirm Service Worker `oneme-shell-v2` registers in production; confirm logout clears `oneme_*_account_<userId>` keys from `localStorage` and triggers `CLEAR_CACHES`; verify switching accounts does not leak previous account drafts.
- [ ] **Browser Console & CSP:** Verify zero console errors, zero hydration warnings, and monitor `/api/csp-report` logs for 2 weeks before tightening `style-src-elem` from Report-Only to enforced.
- [ ] *(Optional UX fix)* Update `components/LandingNavbar.jsx` hash links (`#...` → `/#...`) so they navigate back to the landing page from `/discover`.

---

## 5. Final Go-Live Verification

- [ ] All 7 credentials rotated and old keys revoked.
- [ ] `npm test`, `npm run lint`, and `npm run build` green on the release commit.
- [ ] `GET /api/profiles/<test>/resume` returns `Content-Security-Policy: default-src 'none'; frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: no-referrer`, and `X-Content-Type-Options: nosniff`.
- [ ] `GET /` returns a unique nonce on every refresh (`script-src 'self' 'nonce-...' 'strict-dynamic'`).
- [ ] Cross-origin `POST`/`PUT` to `/api/profile` returns `403`.
- [ ] `POST /api/csp-report` returns `204` (not `503`) once Upstash Redis (and `TRUSTED_PROXY_IP_HEADER` if self-hosted) are configured.
- [ ] Upstash Redis rate limiting verified live (triggering `429` with `Retry-After` on a test endpoint).
- [ ] Review and commit changes on `security/remediation-and-audit` manually when satisfied.
