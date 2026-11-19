export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const ULAB_EMAIL_DOMAIN = "ulab.edu.bd";

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Sign-in is limited to the campus domain; demo quick accounts bypass typing. */
export function isUlabEmail(raw: string): boolean {
  const email = normalizeEmail(raw);
  return EMAIL_RE.test(email) && email.endsWith(`@${ULAB_EMAIL_DOMAIN}`);
}
