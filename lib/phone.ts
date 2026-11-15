export function phoneDigits(input: string): string {
  return input.replace(/\D/g, "");
}

/** 8801XXXXXXXXX / 01XXXXXXXXX / 1XXXXXXXXX -> 10 digit local part. */
export function bdLocalPhone(input: string): string {
  const digits = phoneDigits(input);
  if (digits.startsWith("880")) return digits.slice(3);
  if (digits.startsWith("0")) return digits.slice(1);
  return digits;
}

export function isValidPhone(input: string): boolean {
  return /^1[3-9]\d{8}$/.test(bdLocalPhone(input));
}

export function normalizePhone(input: string): string {
  return isValidPhone(input) ? `+880${bdLocalPhone(input)}` : input.trim();
}

export function formatPhone(input: string): string {
  const local = bdLocalPhone(input);
  if (!/^1[3-9]\d{8}$/.test(local)) return input.trim();
  return `+880 ${local.slice(0, 4)} ${local.slice(4)}`;
}
