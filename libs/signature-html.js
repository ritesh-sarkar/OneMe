/**
 * Safe signature field helpers and HTML builder for the email signature tool.
 *
 * The live preview in `components/Tools.jsx` renders pure React JSX elements
 * using `getSignatureFields()` so no HTML string is ever injected into the DOM.
 * `buildSignatureHtml()` is used solely for copying HTML markup to the
 * clipboard, with every interpolated value HTML-escaped and every URL
 * scheme-validated.
 */

const HTML_ESCAPE = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => HTML_ESCAPE[char]);
}

/**
 * Returns a URL that is safe to place in an `href`/`src` attribute, or the
 * fallback when the value is empty, contains control characters, or uses a
 * disallowed scheme. Only absolute http(s) URLs with a hostname are accepted.
 */
export function sanitizeSignatureUrl(value, fallback = '') {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw || /[\u0000-\u001f\u007f]/.test(raw)) return fallback;
  if (raw.startsWith('//')) return fallback;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return fallback;
    if (!url.hostname) return fallback;
    return url.toString();
  } catch {
    return fallback;
  }
}

export const DEFAULT_SIGNATURE_AVATAR =
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=200';

function profileField(value, fallback) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return trimmed || fallback;
}

/**
 * Returns normalized, URL-validated signature fields shared by both the React
 * preview and clipboard HTML exporter.
 */
export function getSignatureFields(profile, profileUrl) {
  return {
    name: profileField(profile?.name, 'John Doe'),
    title: profileField(profile?.title, 'Full-Stack Developer'),
    location: profileField(profile?.location, 'Dhaka, Bangladesh'),
    email: profileField(profile?.email, 'john.doe@example.com'),
    phone: profileField(profile?.phone, '+880 1234567890'),
    avatar: sanitizeSignatureUrl(profile?.avatar, DEFAULT_SIGNATURE_AVATAR),
    pageUrl: sanitizeSignatureUrl(profileUrl, ''),
  };
}

/**
 * Builds the email signature HTML string for clipboard export only.
 * Never pass the returned string into `dangerouslySetInnerHTML`.
 */
export function buildSignatureHtml(profile, profileUrl) {
  const { name, title, location, email, phone, avatar, pageUrl } = getSignatureFields(
    profile,
    profileUrl,
  );
  const safePageUrl = escapeHtml(pageUrl);

  return `
      <table
        cellpadding="0"
        cellspacing="0"
        border="0"
        style="font-family: Arial, sans-serif; font-size: 13px; color: #333333; line-height: 1.4;"
      >
        <tr>
          <td style="padding-right: 16px; vertical-align: top;">
            <img
              src="${escapeHtml(avatar)}"
              alt="${escapeHtml(name)}"
              width="70"
              height="70"
              style="border-radius: 50%; display: block; object-fit: cover;"
            />
          </td>

          <td style="border-left: 2px solid #6366f1; padding-left: 16px; vertical-align: top;">
            <div style="font-size: 16px; font-weight: bold; color: #111827;">
              ${escapeHtml(name)}
            </div>

            <div style="font-size: 13px; color: #6366f1; font-weight: 600; margin-top: 2px;">
              ${escapeHtml(title)}
            </div>

            <div style="font-size: 12px; color: #6b7280; margin-top: 4px;">
              📍 ${escapeHtml(location)}
            </div>

            <div style="margin-top: 8px; font-size: 12px;">
              <span style="color: #4b5563;">
                ✉️ ${escapeHtml(email)}
              </span>
              &nbsp;|&nbsp;
              <span style="color: #4b5563;">
                📞 ${escapeHtml(phone)}
              </span>
            </div>

            <div style="margin-top: 6px; font-size: 12px;">
              ${
                safePageUrl
                  ? `<a
                href="${safePageUrl}"
                style="color: #6366f1; text-decoration: none; font-weight: bold;"
              >
                ⚡ OneMe: ${safePageUrl}
              </a>`
                  : ''
              }
            </div>
          </td>
        </tr>
      </table>
    `;
}
