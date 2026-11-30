import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../env", () => ({
  getCalendarIdeasEnv: () => ({
    SEARXNG_URL: "http://searx.test",
    CALENDAR_IDEAS_MODEL: "openai/x",
  }),
}));

import { searchWeb } from "./web-search";

afterEach(() => vi.unstubAllGlobals());

describe("searchWeb", () => {
  it("maps SearXNG JSON results", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          results: [
            {
              title: "Burger day",
              url: "https://a.com",
              content: "c",
              publishedDate: null,
            },
            { title: "bad", url: "javascript:alert(1)" },
          ],
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const out = await searchWeb("burger day", "month");

    expect(out).toEqual({
      ok: true,
      results: [
        {
          title: "Burger day",
          url: "https://a.com",
          content: "c",
          publishedDate: null,
        },
      ],
    });
    const called = new URL(String(fetchMock.mock.calls[0]![0]));
    expect(called.searchParams.get("format")).toBe("json");
    expect(called.searchParams.get("time_range")).toBe("month");
  });

  it("returns ok:false instead of throwing on network errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("timeout")));
    expect(await searchWeb("x")).toEqual({
      ok: false,
      error: "Search failed: timeout",
    });
  });
});
