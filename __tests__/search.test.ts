import { MIN_PEOPLE_QUERY, matchesPerson, rankPeople, scorePerson } from "@/lib/people";
import { bdLocalPhone, formatPhone, isValidPhone, normalizePhone } from "@/lib/phone";
import { localSuggestions, parseGoogleSuggestions, parseNominatimPlaces } from "@/lib/places";
import type { Profile } from "@/lib/types";

const rafi: Profile = {
  id: "u1",
  first_name: "Rafi",
  middle_name: null,
  last_name: "Hasan",
  university_id: "211014202",
  email: "rafi@ulab.demo",
  phone: "+8801711002202",
  address: "Dhanmondi 27, Dhaka",
  avatar_path: null,
  rating: 4.8,
  is_provider: true,
  created_at: "2026-01-01T00:00:00Z",
};

const nusrat: Profile = {
  id: "u2",
  first_name: "Nusrat",
  middle_name: null,
  last_name: "Jahan",
  university_id: "211014203",
  email: "nusrat@ulab.demo",
  phone: "+8801711002203",
  address: "Mirpur 10, Dhaka",
  avatar_path: null,
  rating: 4.7,
  is_provider: true,
  created_at: "2026-01-01T00:00:00Z",
};

const tanvir: Profile = {
  id: "u3",
  first_name: "Tanvir",
  middle_name: null,
  last_name: "Ahmed",
  university_id: "211014204",
  email: "tanvir@ulab.demo",
  phone: "+8801711002204",
  address: "Mohakhali, Dhaka",
  avatar_path: null,
  rating: 4.6,
  is_provider: true,
  created_at: "2026-01-01T00:00:00Z",
};

describe("people search", () => {
  it("matches name, roll, phone, email and address", () => {
    expect(MIN_PEOPLE_QUERY).toBe(1);
    expect(matchesPerson(rafi, "rafi")).toBe(true);
    expect(matchesPerson(rafi, "RAFI")).toBe(true);
    expect(matchesPerson(rafi, "211014202")).toBe(true);
    expect(matchesPerson(rafi, "1711002202")).toBe(true);
    expect(matchesPerson(rafi, "rafi@ulab")).toBe(true);
    expect(matchesPerson(rafi, "dhanmondi")).toBe(true);
    expect(matchesPerson(rafi, "hasan 1711")).toBe(true);
    expect(matchesPerson(rafi, "nusrat")).toBe(false);
  });

  it("suggests by first letter and ranks name prefixes above email prefixes", () => {
    const rows = rankPeople([rafi, nusrat, tanvir], "n");
    expect(rows[0].first_name).toBe("Nusrat");
    expect(rows.map((p) => p.first_name)).toEqual(["Nusrat"]);
  });

  it("tolerates typos in names and emails", () => {
    expect(rankPeople([rafi, nusrat, tanvir], "nesrat")[0].first_name).toBe("Nusrat");
    expect(rankPeople([rafi, nusrat, tanvir], "nasrut")[0].first_name).toBe("Nusrat");
    expect(rankPeople([rafi, nusrat, tanvir], "nusratt@ulab.demo")[0].first_name).toBe("Nusrat");
    expect(scorePerson(nusrat, "nusrat")).toBeLessThan(scorePerson(rafi, "nusrat") ?? Infinity);
  });

  it("narrows to the single account when the full name or email is exact", () => {
    const rows = rankPeople([rafi, nusrat, tanvir], "nusrat jahan");
    expect(rows.map((p) => p.first_name)).toEqual(["Nusrat"]);
    const byEmail = rankPeople([rafi, nusrat, tanvir], "rafi@ulab.demo");
    expect(byEmail.map((p) => p.first_name)).toEqual(["Rafi"]);
  });

  it("still ranks exact roll/phone matches first", () => {
    expect(scorePerson(rafi, "211014202")).toBe(0);
    expect(scorePerson(rafi, "1711002202")).toBe(0);
    expect(scorePerson(rafi, "rafi")).toBe(505);
  });
});

describe("BD phone helpers", () => {
  it("accepts local and international mobile formats", () => {
    expect(isValidPhone("01712345678")).toBe(true);
    expect(isValidPhone("+880 1712 345678")).toBe(true);
    expect(isValidPhone("8801712345678")).toBe(true);
    expect(isValidPhone("01712345")).toBe(false);
    expect(isValidPhone("021234567")).toBe(false);
    expect(isValidPhone("abc")).toBe(false);
  });

  it("normalizes for storage and formats for display", () => {
    expect(bdLocalPhone("+8801712345678")).toBe("1712345678");
    expect(normalizePhone("01712-345678")).toBe("+8801712345678");
    expect(formatPhone("+8801712345678")).toBe("+880 1712 345678");
  });
});

describe("place suggestions", () => {
  it("parses Google Places (New) autocomplete payloads", () => {
    const payload = {
      suggestions: [
        {
          placePrediction: {
            placeId: "ChIJabc123",
            text: { text: "Mirpur 10, Dhaka, Bangladesh" },
            structuredFormat: { mainText: { text: "Mirpur 10" }, secondaryText: { text: "Dhaka, Bangladesh" } },
          },
        },
        { queryPrediction: { text: { text: "mirpur" } } },
      ],
    };
    expect(parseGoogleSuggestions(payload)).toEqual([
      { id: "ChIJabc123", source: "google", primary: "Mirpur 10", secondary: "Dhaka, Bangladesh" },
    ]);
    expect(parseGoogleSuggestions(null)).toEqual([]);
  });

  it("parses Nominatim rows and drops ones without coordinates", () => {
    const parsed = parseNominatimPlaces([
      { place_id: 1, name: "Dhanmondi", display_name: "Dhanmondi, Dhaka, Bangladesh", lat: "23.7461", lon: "90.3742" },
      { place_id: 2 },
    ]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({
      source: "osm",
      primary: "Dhanmondi",
      secondary: "Dhaka, Bangladesh",
      lat: 23.7461,
      lng: 90.3742,
    });
  });

  it("falls back to curated Dhaka places", () => {
    const local = localSuggestions("mirpur");
    expect(local.length).toBeGreaterThan(0);
    expect(local.every((place) => place.source === "local")).toBe(true);
    expect(local[0].primary.toLowerCase()).toContain("mirpur");
    expect(typeof local[0].lat).toBe("number");
  });
});
