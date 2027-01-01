const SPECIAL_URI_VALUES = new Set([
  'inline',
  'eval',
  'data',
  'blob',
  'about',
  'self',
  'wasm-eval',
  'trusted-types-sink',
]);

function cleanText(value, maxLength = 120) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLength);
}

/**
 * Strips query strings, fragments, and userinfo from URIs reported by browsers
 * so tokens, emails, or personal parameters are never written to server logs.
 */
export function sanitizeCspUri(rawUri) {
  const cleaned = cleanText(rawUri, 512);
  if (!cleaned) return '';
  if (SPECIAL_URI_VALUES.has(cleaned.toLowerCase())) {
    return cleaned.toLowerCase();
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return `${parsed.origin}${parsed.pathname}`.slice(0, 160);
    }
    return parsed.protocol;
  } catch {
    // Relative path fallback: drop query string and hash
    return cleaned.split(/[?#]/)[0].slice(0, 120);
  }
}

function normalizeViolation(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const violatedDirective = cleanText(
    entry['effective-directive'] || entry.effectiveDirective || entry['violated-directive'] || entry.violatedDirective,
    80,
  );
  if (!violatedDirective) return null;

  return {
    disposition: cleanText(entry.disposition, 20) || 'unknown',
    directive: violatedDirective,
    documentPath: sanitizeCspUri(entry['document-uri'] || entry.documentURL),
    blockedUri: sanitizeCspUri(entry['blocked-uri'] || entry.blockedURL),
    sourceFile: sanitizeCspUri(entry['source-file'] || entry.sourceFile),
    lineNumber: Number.isInteger(entry['line-number'] ?? entry.lineNumber)
      ? (entry['line-number'] ?? entry.lineNumber)
      : undefined,
  };
}

/**
 * Extracts bounded, sanitized CSP violations from either legacy
 * `application/csp-report` payloads or Reporting API v1 arrays.
 */
export function extractSanitizedCspReports(payload) {
  if (!payload || typeof payload !== 'object') return [];

  if (Array.isArray(payload)) {
    return payload
      .slice(0, 5)
      .filter((item) => item && item.type === 'csp-violation' && item.body)
      .map((item) => normalizeViolation(item.body))
      .filter(Boolean);
  }

  const report = payload['csp-report'] || payload;
  const normalized = normalizeViolation(report);
  return normalized ? [normalized] : [];
}
