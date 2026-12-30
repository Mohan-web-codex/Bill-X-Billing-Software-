const CONTROL_CHARS_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;

/**
 * Escapes a value for safe CSV export by neutralizing spreadsheet formula injection
 * prefixes (`=`, `+`, `-`, `@`, tab, CR, including leading-whitespace bypasses).
 */
export function sanitizeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = raw.replace(CONTROL_CHARS_REGEX, '');
  const neutralized = /^\s*[=+\-@\t\r]/.test(safe) ? `'${safe}` : safe;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}
