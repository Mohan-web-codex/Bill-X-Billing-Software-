/**
 * Input sanitization utilities to strip control characters, zero-width chars,
 * and angle-bracket HTML/script injections before persistence or logging.
 */

const CONTROL_CHARS_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const HTML_TAG_REGEX = /<[^>]*>/g;

export function sanitizeText(value: string, maxLength?: number): string {
  const cleaned = value
    .replace(CONTROL_CHARS_REGEX, '')
    .replace(HTML_TAG_REGEX, '')
    .trim();
  if (typeof maxLength === 'number' && cleaned.length > maxLength) {
    return cleaned.slice(0, maxLength);
  }
  return cleaned;
}

export function sanitizeOptionalText(value: string | null | undefined, maxLength?: number): string | null {
  if (value === null || value === undefined) return null;
  const cleaned = sanitizeText(value, maxLength);
  return cleaned.length > 0 ? cleaned : null;
}

export function sanitizeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = raw.replace(CONTROL_CHARS_REGEX, '');
  // Neutralize spreadsheet formula injection (=, +, -, @)
  const neutralized = /^[=+\-@\t\r]/.test(safe) ? `'${safe}` : safe;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}
