import { MIN_PEOPLE_QUERY, matchesPerson, rankPerson } from "@/lib/people";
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

describe("people search", () => {
  it("matches name, roll, phone, email and address", () => {
    expect(MIN_PEOPLE_QUERY).toBe(2);
    expect(matchesPerson(rafi, "rafi")).toBe(true);
    expect(matchesPerson(rafi, "RAFI")).toBe(true);
    expect(matchesPerson(rafi, "211014202")).toBe(true);
    expect(matchesPerson(rafi, "1711002202")).toBe(true);
    expect(matchesPerson(rafi, "rafi@ulab")).toBe(true);
    expect(matchesPerson(rafi, "dhanmondi")).toBe(true);
    expect(matchesPerson(rafi, "hasan 1711")).toBe(true);
    expect(matchesPerson(rafi, "nusrat")).toBe(false);
  });

  it("ignores empty queries and ranks exact roll/phone matches first", () => {
    expect(matchesPerson(rafi, "   ")).toBe(false);
    expect(rankPerson(rafi, "211014202")).toBe(0);
    expect(rankPerson(rafi, "1711002202")).toBe(0);
    expect(rankPerson(rafi, "rafi")).toBe(1);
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
