import { describe, expect, it, vi } from "vitest";

vi.mock("$lib/server/prisma", () => ({ prisma: {} }));
vi.mock("$lib/server/mastra", () => ({ getMastra: vi.fn() }));
vi.mock("$lib/server/pg-advisory-lock", () => ({
  tryAcquireAdvisoryLock: vi.fn(),
}));
vi.mock("$lib/services/brand-context/brand-context.server", () => ({
  getBrandGuidelines: vi.fn(),
}));

import {
  collectSearchUrls,
  formatCategoryWeights,
  sanitizeIdeas,
} from "./calendar-ideas.server";
import { calendarRange, mondayOf } from "./calendar";

const idea = (over: Record<string, unknown> = {}) => ({
  date: "2026-12-02",
  category: "food_day",
  title: "Burger day",
  summary: "s",
  angle: "a",
  hashtags: ["#burger", "food"],
  sources: [{ title: "src", url: "https://example.com/day/" }],
  ...over,
});

describe("sanitizeIdeas", () => {
  const urls = new Set(["https://example.com/day"]);

  it("keeps in-week sourced ideas and strips # from hashtags", () => {
    const out = sanitizeIdeas({ ideas: [idea()] }, "2026-11-30", urls);
    expect(out).toHaveLength(1);
    expect(out[0]!.hashtags).toEqual(["burger", "food"]);
  });

  it("drops ideas outside the week", () => {
    const out = sanitizeIdeas(
      { ideas: [idea({ date: "2026-12-07" }), idea({ date: "2026-11-29" })] },
      "2026-11-30",
      urls,
    );
    expect(out).toEqual([]);
  });

  it("drops occasion ideas whose sources were not in the search results", () => {
    const fake = idea({
      sources: [{ title: "x", url: "https://invented.example" }],
    });
    expect(sanitizeIdeas({ ideas: [fake] }, "2026-11-30", urls)).toEqual([]);
  });

  it("allows seasonal ideas without sources", () => {
    const seasonal = idea({ category: "seasonal", sources: [] });
    expect(
      sanitizeIdeas({ ideas: [seasonal] }, "2026-11-30", urls),
    ).toHaveLength(1);
  });

  it("dedupes titles, caps at 5 and rejects malformed output", () => {
    const many = Array.from({ length: 8 }, (_, i) =>
      idea({ title: `Idea ${i % 6}` }),
    );
    expect(sanitizeIdeas({ ideas: many }, "2026-11-30", urls)).toHaveLength(5);
    expect(sanitizeIdeas({ nope: 1 }, "2026-11-30", urls)).toEqual([]);
  });
});

describe("collectSearchUrls", () => {
  it("finds urls in tool results across steps", () => {
    const response = {
      toolResults: [],
      steps: [
        {
          toolResults: [
            {
              payload: {
                result: { ok: true, results: [{ url: "https://a.com/x/" }] },
              },
            },
          ],
        },
      ],
    };
    expect([...collectSearchUrls(response)]).toEqual(["https://a.com/x"]);
  });
});

describe("formatCategoryWeights", () => {
  it("sums net votes per category and marks unexplored ones", () => {
    const text = formatCategoryWeights([
      { category: "food_day", score: 3 },
      { category: "food_day", score: 2 },
      { category: "charity", score: -1 },
    ]);
    expect(text).toContain("food_day: +5 net votes (2 ideas)");
    expect(text).toContain("charity: -1 net votes (1 ideas)");
    expect(text).toContain("trend: no ideas yet (explore)");
  });
});

describe("calendar dates", () => {
  it("aligns weeks to Monday and months to a 6-week grid", () => {
    expect(mondayOf("2026-12-06")).toBe("2026-11-30"); // Sunday
    expect(mondayOf("2026-11-30")).toBe("2026-11-30");
    const month = calendarRange("month", "2026-12-15");
    expect(month.days[0]).toBe("2026-11-30");
    expect(month.days).toHaveLength(42);
  });
});
