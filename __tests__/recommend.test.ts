import {
  EMPTY_INTEREST,
  applyDwell,
  applyInteraction,
  applyMomentView,
  buildEngagement,
  extractTopics,
  rankForYou,
  rankLatest,
  type InterestProfile,
} from "@/lib/recommend";
import type { Moment, Post } from "@/lib/types";

const NOW = Date.parse("2026-11-20T12:00:00Z");

function post(id: string, user_id: string, text: string, minutesAgo = 10, images: string[] = []): Post {
  return {
    id,
    user_id,
    text,
    image_paths: images,
    created_at: new Date(NOW - minutesAgo * 60000).toISOString(),
  };
}

describe("extractTopics", () => {
  it("reads hashtags and keywords without duplicates", () => {
    const topics = extractTopics("Best biryani in Dhaka! #food #ULABLife lunch with the campus club");
    expect(topics).toContain("food");
    expect(topics).toContain("campus");
    expect(topics).toContain("#food");
    expect(topics).toContain("#ulablife");
    expect(new Set(topics).size).toBe(topics.length);
  });

  it("handles empty text", () => {
    expect(extractTopics("")).toEqual([]);
    expect(extractTopics(null)).toEqual([]);
  });

  it("matches whole words instead of fragments", () => {
    const topics = extractTopics("The cafeteria finally added milk tea. You're welcome!");
    expect(topics).toContain("food");
    expect(topics).not.toContain("study");
  });

  it("reads common inflections of sell and club posts", () => {
    expect(extractTopics("Selling my calculator, campus pickup only")).toEqual(
      expect.arrayContaining(["shopping", "campus"]),
    );
  });
});

describe("learning loop", () => {
  it("liking a post raises its topics and author", () => {
    const p = post("p1", "u1", "Kacchi biryani run after class");
    const profile = applyInteraction(EMPTY_INTEREST, p, "like");
    expect(profile.topics.food).toBeGreaterThan(0);
    expect(profile.topics.study).toBeGreaterThan(0);
    expect(profile.authors.u1).toBeGreaterThan(0);
  });

  it("a different reaction removes interest softly", () => {
    const p = post("p1", "u1", "food review");
    const liked = applyInteraction(EMPTY_INTEREST, p, "like");
    const undone = applyInteraction(liked, p, "unlike");
    expect(undone.topics.food).toBeLessThan(liked.topics.food as number);
  });

  it("only a full minute of dwell teaches the profile", () => {
    const p = post("p1", "u1", "Cricket match tonight");
    const short = applyDwell(EMPTY_INTEREST, p, 30000);
    expect(short.topics.sports).toBeUndefined();
    expect(short.dwellMs.p1).toBe(30000);

    const long = applyDwell(short, p, 40000);
    expect(long.topics.sports).toBe(2);
    expect(long.dwellMs.p1).toBe(70000);
  });

  it("caps dwell learning at three minutes per post", () => {
    let profile: InterestProfile = EMPTY_INTEREST;
    const p = post("p1", "u1", "music concert");
    for (let i = 0; i < 6; i++) profile = applyDwell(profile, p, 60000);
    expect(profile.topics.music).toBe(6);
    expect(profile.dwellMs.p1).toBe(360000);
  });

  it("a moment watched to the end counts once", () => {
    const moment: Moment = {
      id: "m1",
      user_id: "u2",
      media: "text",
      media_path: null,
      text: "Study session at the ULAB library",
      bg_color: null,
      caption: "exam week",
      created_at: new Date(NOW).toISOString(),
      expires_at: new Date(NOW + 3600000).toISOString(),
    };
    const once = applyMomentView(EMPTY_INTEREST, moment, true);
    expect(once.topics.study).toBeGreaterThan(0);
    expect(once.moments.m1).toBe(1);
    expect(applyMomentView(once, moment, true)).toBe(once);
  });
});

describe("ranking", () => {
  const engagement = buildEngagement(
    [{ post_id: "plain" }, { post_id: "plain" }],
    [{ post_id: "plain" }],
  );

  it("sorts latest by time", () => {
    const older = post("older", "u1", "old", 60);
    const newer = post("newer", "u2", "new", 1);
    expect(rankLatest([older, newer]).map((p) => p.id)).toEqual(["newer", "older"]);
  });

  it("puts posts matching learned topics on top", () => {
    const learned = applyInteraction(EMPTY_INTEREST, post("seed", "u9", "biryani food"), "like");
    const food = post("food", "u1", "More biryani for lunch", 30);
    const travel = post("travel", "u2", "Trip to Sylhet", 30);
    const ranked = rankForYou([travel, food], learned, {}, NOW);
    expect(ranked[0].id).toBe("food");
  });

  it("boosts authors the user interacts with", () => {
    const learned = applyInteraction(EMPTY_INTEREST, post("seed", "u1", "hello"), "share");
    const sameAuthor = post("a", "u1", "another update", 20);
    const otherAuthor = post("b", "u2", "another update", 20);
    expect(rankForYou([otherAuthor, sameAuthor], learned, {}, NOW)[0].id).toBe("a");
  });

  it("uses engagement to break ties", () => {
    const plain = post("plain", "u1", "generic", 45);
    const quiet = post("quiet", "u2", "generic", 45);
    expect(rankForYou([quiet, plain], EMPTY_INTEREST, engagement, NOW)[0].id).toBe("plain");
  });

  it("demotes posts the user already stared at", () => {
    const watched = post("watched", "u1", "generic", 45);
    const fresh = post("fresh", "u2", "generic", 45);
    const profile = applyDwell(EMPTY_INTEREST, watched, 180000);
    expect(rankForYou([watched, fresh], profile, {}, NOW)[0].id).toBe("fresh");
  });

  it("keeps every post and does not mutate the input", () => {
    const list = [post("a", "u1", "one", 1), post("b", "u2", "two", 2)];
    const ranked = rankForYou(list, EMPTY_INTEREST, {}, NOW);
    expect(ranked).toHaveLength(2);
    expect(list.map((p) => p.id)).toEqual(["a", "b"]);
  });
});
