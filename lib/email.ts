export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export type DomainCheck = "ok" | "no-mail" | "unknown";

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

type DnsAnswer = { type: number; data?: string };
type DnsResponse = { Status?: number; Answer?: DnsAnswer[] };

async function resolve(domain: string, type: "MX" | "A"): Promise<DnsResponse | null> {
  try {
    const res = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=${type}`);
    if (!res.ok) return null;
    return (await res.json()) as DnsResponse;
  } catch {
    return null;
  }
}

/**
 * Blocks domains that don't resolve at all (deleted or misspelled TLDs), and
 * prefers domains with MX records. A domain with only an A record can still
 * accept mail through implicit MX, and a parked typo like "gmial.com" also
 * resolves, so neither is rejected here. Proving one mailbox exists is not
 * possible from the client — only the code arriving in that inbox does it.
 */
export async function checkEmailDomain(email: string): Promise<DomainCheck> {
  const domain = email.split("@")[1];
  if (!domain) return "unknown";
  const mx = await resolve(domain, "MX");
  if (!mx) return "unknown";
  if ((mx.Answer ?? []).some((a) => a.type === 15)) return "ok";
  // Domains without MX still accept mail via their A record (implicit MX).
  const a = await resolve(domain, "A");
  if (!a) return "unknown";
  return (a.Answer ?? []).some((x) => x.type === 1) ? "ok" : "no-mail";
}
