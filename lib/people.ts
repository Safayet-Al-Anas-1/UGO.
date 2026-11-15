import { backend } from "@/lib/backend";
import { bdLocalPhone } from "@/lib/phone";
import { isDemoMode, supabase } from "@/lib/supabase";
import { displayName, type Profile } from "@/lib/types";

export const MIN_PEOPLE_QUERY = 2;

function terms(query: string): string[] {
  return query.toLowerCase().trim().split(/\s+/).filter(Boolean);
}

/** Multi-word AND match across name, email, roll, phone and address. */
export function matchesPerson(profile: Profile, query: string): boolean {
  const needles = terms(query);
  if (needles.length === 0) return false;
  const haystack = [
    profile.first_name,
    profile.middle_name,
    profile.last_name,
    displayName(profile),
    profile.university_id,
    profile.phone,
    profile.email,
    profile.address,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return needles.every((needle) => haystack.includes(needle));
}

export function rankPerson(profile: Profile, query: string): number {
  const needle = query.trim().toLowerCase();
  if (!needle) return 1;
  const localPhone = bdLocalPhone(query);
  const phoneExact = localPhone.length >= 10 && bdLocalPhone(profile.phone) === localPhone;
  return phoneExact || profile.university_id.toLowerCase() === needle ? 0 : 1;
}

export async function searchPeople(query: string, limit = 20): Promise<Profile[]> {
  const q = query.trim();
  if (q.length < MIN_PEOPLE_QUERY) return [];
  if (isDemoMode) {
    const all = await backend.listProfiles();
    return all
      .filter((p) => matchesPerson(p, q))
      .sort((a, b) => rankPerson(a, q) - rankPerson(b, q) || displayName(a).localeCompare(displayName(b)))
      .slice(0, limit);
  }
  const { data, error } = await supabase.rpc("search_people", { q, max_rows: limit });
  if (error) throw new Error(error.message);
  return (data ?? []) as Profile[];
}
