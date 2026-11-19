import { backend } from "@/lib/backend";
import { bdLocalPhone } from "@/lib/phone";
import { isDemoMode, supabase } from "@/lib/supabase";
import { displayName, type Profile } from "@/lib/types";

export const MIN_PEOPLE_QUERY = 1;

function terms(query: string): string[] {
  return query.toLowerCase().trim().split(/\s+/).filter(Boolean);
}

function allowedDistance(token: string): number {
  if (token.length >= 5) return 2;
  if (token.length >= 3) return 1;
  return 0;
}

/** Levenshtein distance capped at max, so long strings stay cheap. */
function boundedDistance(a: string, b: string, max: number): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > max) return max + 1;
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function fuzzyTier(value: string, token: string): number | null {
  const max = allowedDistance(token);
  if (max === 0 || !value) return null;
  const d = boundedDistance(value, token, max);
  return d <= max ? d : null;
}

/** Lower is better; null means the token does not match this person at all. */
function tokenTier(profile: Profile, token: string): number | null {
  const full = displayName(profile).toLowerCase();
  const first = (profile.first_name ?? "").toLowerCase();
  const middle = (profile.middle_name ?? "").toLowerCase();
  const last = (profile.last_name ?? "").toLowerCase();
  const email = (profile.email ?? "").toLowerCase();
  const local = email.split("@")[0] ?? "";
  const roll = (profile.university_id ?? "").toLowerCase();
  const phone = bdLocalPhone(profile.phone ?? "");
  const address = (profile.address ?? "").toLowerCase();

  const typedPhone = bdLocalPhone(token);
  if (typedPhone.length >= 10 && phone === typedPhone) return 0;
  if (roll && roll === token) return 0;
  if (full === token) return 0;
  if (first === token || middle === token || last === token) return 0.5;

  if (full.startsWith(token)) return 1;
  if (first.startsWith(token) || middle.startsWith(token) || last.startsWith(token)) return 1;
  if (email.startsWith(token) || local.startsWith(token)) return 1.2;
  if (address.split(/[\s,]+/).some((word) => word.startsWith(token))) return 2.5;

  // One or two letters should only suggest names/emails that start with them,
  // not every address that happens to contain the letter.
  if (token.length <= 2) return null;

  if (full.includes(token)) return 2;
  if (roll.startsWith(token)) return 2.1;
  if (email.includes(token)) return 2.2;

  const nameDistance =
    fuzzyTier(full, token) ?? fuzzyTier(first, token) ?? fuzzyTier(middle, token) ?? fuzzyTier(last, token);
  if (nameDistance !== null) return 3 + nameDistance * 0.1;
  const emailDistance = fuzzyTier(email, token) ?? fuzzyTier(local, token);
  if (emailDistance !== null) return 3.5 + emailDistance * 0.1;

  if (address.includes(token)) return 4;
  if (phone && phone.includes(token)) return 4;
  return null;
}

/** Multi-token AND match; every word must land on the name, email, roll, phone or address. */
export function scorePerson(profile: Profile, query: string): number | null {
  const list = terms(query);
  if (list.length === 0) return null;
  let worst = 0;
  let sum = 0;
  for (const token of list) {
    const tier = tokenTier(profile, token);
    if (tier === null) return null;
    worst = Math.max(worst, tier);
    sum += tier;
  }
  return Math.round(worst * 1000 + sum * 10);
}

export function matchesPerson(profile: Profile, query: string): boolean {
  return scorePerson(profile, query) !== null;
}

/**
 * Prefix matches come first, typos are tolerated on names and emails, and an
 * exact full name or email narrows the list to just that account.
 */
export function rankPeople(profiles: Profile[], query: string): Profile[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const exact = profiles.filter(
    (p) => displayName(p).toLowerCase() === q || (p.email ?? "").toLowerCase() === q,
  );
  const pool = exact.length > 0 ? exact : profiles;
  return pool
    .map((profile) => ({ profile, score: scorePerson(profile, q) }))
    .filter((row): row is { profile: Profile; score: number } => row.score !== null)
    .sort((a, b) => a.score - b.score || displayName(a.profile).localeCompare(displayName(b.profile)))
    .map((row) => row.profile);
}

export async function searchPeople(query: string, limit = 20): Promise<Profile[]> {
  const q = query.trim();
  if (q.length < MIN_PEOPLE_QUERY) return [];
  if (isDemoMode) {
    const all = await backend.listProfiles();
    return rankPeople(all, q).slice(0, limit);
  }
  const { data, error } = await supabase.rpc("search_people", { q, max_rows: Math.max(limit, 50) });
  if (error) throw new Error(error.message);
  return rankPeople((data ?? []) as Profile[], q).slice(0, limit);
}
