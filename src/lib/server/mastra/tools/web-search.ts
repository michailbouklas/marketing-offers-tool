import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { getCalendarIdeasEnv } from "../env";

const MAX_RESULTS = 8;
const TIMEOUT_MS = 15_000;

export type WebSearchResult = {
  title: string;
  url: string;
  content: string;
  publishedDate: string | null;
};

export type WebSearchOutput =
  | { ok: true; results: WebSearchResult[] }
  | { ok: false; error: string };

/** Query the self-hosted SearXNG JSON API (`SEARXNG_URL`). Never throws. */
export async function searchWeb(
  query: string,
  timeRange?: "day" | "week" | "month" | "year" | null,
): Promise<WebSearchOutput> {
  const baseUrl = getCalendarIdeasEnv().SEARXNG_URL;
  if (!baseUrl) {
    return { ok: false, error: "SEARXNG_URL is not configured" };
  }

  const url = new URL(`${baseUrl}/search`);
  url.searchParams.set("q", query);
  url.searchParams.set("format", "json");
  if (timeRange) url.searchParams.set("time_range", timeRange);

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) {
      return { ok: false, error: `Search failed: HTTP ${res.status}` };
    }
    const body = (await res.json()) as { results?: unknown };
    const rows = Array.isArray(body.results) ? body.results : [];
    const results = rows
      .slice(0, MAX_RESULTS)
      .map((row) => {
        const r = row as Record<string, unknown>;
        return {
          title: String(r.title ?? ""),
          url: String(r.url ?? ""),
          content: String(r.content ?? "").slice(0, 500),
          publishedDate:
            typeof r.publishedDate === "string" ? r.publishedDate : null,
        };
      })
      .filter((r) => r.url.startsWith("http"));
    return { ok: true, results };
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    return { ok: false, error: `Search failed: ${message}` };
  }
}

export const webSearch = createTool({
  id: "web-search",
  description:
    "Search the web (SearXNG). Returns up to 8 results with title, url, snippet and published date. " +
    "Use specific queries, e.g. 'food days December 2026', 'Cyprus events Limassol December 2026', " +
    "'charity campaign Cyprus December 2026'.",
  inputSchema: z.object({
    query: z.string().min(2).describe("Search query"),
    // OpenAI strict schemas force a value on optional enums; nullable lets it send null.
    timeRange: z
      .enum(["day", "week", "month", "year"])
      .nullable()
      .optional()
      .describe("Only results newer than this; null for any time"),
  }),
  execute: async ({ query, timeRange }) => searchWeb(query, timeRange),
});
