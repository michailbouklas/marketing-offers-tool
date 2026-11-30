import { z } from "zod";
import { getMastra } from "$lib/server/mastra";
import { CALENDAR_IDEAS_AGENT_ID } from "$lib/server/mastra/agents/calendar-ideas-agent";
import { getCalendarIdeasEnv } from "$lib/server/mastra/env";
import { tryAcquireAdvisoryLock } from "$lib/server/pg-advisory-lock";
import { prisma } from "$lib/server/prisma";
import { getBrandGuidelines } from "$lib/services/brand-context/brand-context.server";
import {
  CALENDAR_CATEGORIES,
  SOURCED_CATEGORIES,
  addDays,
  brandColor,
  mondayOf,
  type CalendarBrand,
  type CalendarCategory,
  type CalendarIdeaDTO,
  type CalendarIdeaSource,
} from "./calendar";

const IDEAS_PER_WEEK = 5;
const WEIGHT_WEEKS = 12;
const RECENT_WEEKS = 4;
const MAX_GUIDELINES_CHARS = 4000;
const LOCK_KEY_1 = 0x4361_4964 | 0; // "CaId"
const LOCK_KEY_2 = 0x5765_656b | 0; // "Week"

const toDbDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const fromDbDate = (d: Date) => d.toISOString().slice(0, 10);

// ---------------------------------------------------------------------------
// Agent output → validated ideas (pure, tested)

const ideaSchema = z.object({
  date: z.string(),
  category: z.enum(CALENDAR_CATEGORIES),
  title: z.string(),
  summary: z.string(),
  angle: z.string(),
  hashtags: z.array(z.string()),
  sources: z.array(z.object({ title: z.string(), url: z.string() })),
});
export const agentOutputSchema = z.object({ ideas: z.array(ideaSchema) });

export type ValidIdea = z.infer<typeof ideaSchema>;

const normalizeUrl = (url: string) => url.trim().replace(/\/+$/, "");

/**
 * Keep ideas dated inside the week. Ideas that claim a real occasion must cite
 * at least one URL the search tool actually returned; uncited sources are
 * dropped so the agent cannot invent "International X Day" links.
 */
export function sanitizeIdeas(
  raw: unknown,
  weekStart: string,
  searchUrls: ReadonlySet<string>,
): ValidIdea[] {
  const parsed = agentOutputSchema.safeParse(raw);
  if (!parsed.success) return [];
  const weekEnd = addDays(weekStart, 6);
  const seen = new Set<string>();
  const ideas: ValidIdea[] = [];

  for (const idea of parsed.data.ideas) {
    const date = idea.date.slice(0, 10);
    if (date < weekStart || date > weekEnd) continue;
    const title = idea.title.trim();
    if (!title || seen.has(title.toLowerCase())) continue;
    const sources = idea.sources.filter((s) =>
      searchUrls.has(normalizeUrl(s.url)),
    );
    if (SOURCED_CATEGORIES.has(idea.category) && sources.length === 0) continue;
    seen.add(title.toLowerCase());
    ideas.push({
      ...idea,
      date,
      title: title.slice(0, 120),
      hashtags: idea.hashtags
        .map((h) => h.trim().replace(/^#/, ""))
        .filter(Boolean)
        .slice(0, 8),
      sources,
    });
  }
  return ideas.slice(0, IDEAS_PER_WEEK);
}

/** Every `url` found in the search tool results of an agent response. */
export function collectSearchUrls(response: unknown): Set<string> {
  const urls = new Set<string>();
  const walk = (value: unknown, depth: number) => {
    if (depth > 8 || value === null || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const item of value) walk(item, depth + 1);
      return;
    }
    for (const [key, child] of Object.entries(value)) {
      if (key === "url" && typeof child === "string")
        urls.add(normalizeUrl(child));
      else walk(child, depth + 1);
    }
  };
  const r = response as {
    toolResults?: unknown;
    steps?: { toolResults?: unknown }[];
  };
  walk(r.toolResults, 0);
  for (const step of r.steps ?? []) walk(step.toolResults, 0);
  return urls;
}

/** "food_day +7 (12 ideas)" lines from past ideas' net votes. */
export function formatCategoryWeights(
  rows: { category: CalendarCategory; score: number }[],
): string {
  const totals = new Map<CalendarCategory, { score: number; count: number }>();
  for (const row of rows) {
    const t = totals.get(row.category) ?? { score: 0, count: 0 };
    t.score += row.score;
    t.count += 1;
    totals.set(row.category, t);
  }
  return CALENDAR_CATEGORIES.map((category) => {
    const t = totals.get(category);
    if (!t) return `- ${category}: no ideas yet (explore)`;
    const sign = t.score > 0 ? "+" : "";
    return `- ${category}: ${sign}${t.score} net votes (${t.count} ideas)`;
  }).join("\n");
}

function parseJsonText(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const match = /\{[\s\S]*\}/.exec(trimmed);
    if (!match) throw new Error("The model did not return JSON");
    return JSON.parse(match[0]);
  }
}

// ---------------------------------------------------------------------------
// Generation

const WEEKDAY = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

async function buildPrompt(brandId: number, weekStart: string) {
  const brand = await prisma.brand.findUniqueOrThrow({
    where: { id: brandId },
    select: { name: true, description: true, slug: true },
  });
  const guidelines = brand.slug ? await getBrandGuidelines(brand.slug) : null;
  const past = await prisma.calendarIdea.findMany({
    where: {
      brandId,
      weekStart: {
        gte: toDbDate(addDays(weekStart, -7 * WEIGHT_WEEKS)),
        lt: toDbDate(weekStart),
      },
    },
    select: { category: true, score: true, title: true, weekStart: true },
  });
  const recentFrom = addDays(weekStart, -7 * RECENT_WEEKS);
  const recent = past
    .filter((p) => fromDbDate(p.weekStart) >= recentFrom)
    .map((p) => `- ${p.title}`);

  const days = Array.from({ length: 7 }, (_, i) => {
    const iso = addDays(weekStart, i);
    return `- ${iso} (${WEEKDAY.format(toDbDate(iso))})`;
  });

  return [
    `Brand: ${brand.name}`,
    brand.description?.trim()
      ? `About the brand: ${brand.description.trim()}`
      : null,
    guidelines?.trim()
      ? `Brand guidelines:\n${guidelines.trim().slice(0, MAX_GUIDELINES_CHARS)}`
      : null,
    `Week (market: Cyprus):\n${days.join("\n")}`,
    `Category guidance from the team's thumbs up/down on past ideas (last ${WEIGHT_WEEKS} weeks):\n${formatCategoryWeights(past)}`,
    recent.length
      ? `Recent ideas (do not repeat):\n${recent.join("\n")}`
      : null,
    `Return exactly ${IDEAS_PER_WEEK} ideas.`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export type GenerateWeekResult =
  | { status: "ran"; created: number; kept: number }
  | { status: "busy" };

const globalForCalendar = globalThis as typeof globalThis & {
  calendarIdeasInFlight?: Map<string, Promise<GenerateWeekResult>>;
};

/**
 * Research and store one brand's ideas for the week starting `weekStart`.
 * Replaces the week's ideas nobody voted on or wrote copy from; voted or used
 * ideas are kept. Returns "busy" if the same brand-week is already running.
 */
export function generateWeekIdeas(
  brandId: number,
  weekStart: string,
): Promise<GenerateWeekResult> {
  const inFlight = (globalForCalendar.calendarIdeasInFlight ??= new Map());
  const monday = mondayOf(weekStart);
  const key = `${brandId}|${monday}`;
  if (inFlight.has(key)) return Promise.resolve({ status: "busy" });
  const run = runGenerateWeekIdeas(brandId, monday).finally(() =>
    inFlight.delete(key),
  );
  inFlight.set(key, run);
  return run;
}

async function runGenerateWeekIdeas(
  brandId: number,
  weekStart: string,
): Promise<GenerateWeekResult> {
  if (!getCalendarIdeasEnv().SEARXNG_URL) {
    throw new Error("SEARXNG_URL is not configured");
  }
  const prompt = await buildPrompt(brandId, weekStart);
  const agent = getMastra().getAgentById(CALENDAR_IDEAS_AGENT_ID);
  const response = await agent.generate(prompt, {
    structuredOutput: { schema: agentOutputSchema },
    maxSteps: 10,
  });
  const raw = response.object ?? parseJsonText(response.text ?? "");
  const ideas = sanitizeIdeas(raw, weekStart, collectSearchUrls(response));
  if (ideas.length === 0) {
    throw new Error("The agent returned no usable ideas");
  }

  const weekWhere = { brandId, weekStart: toDbDate(weekStart) };
  return prisma.$transaction(async (tx) => {
    await tx.calendarIdea.deleteMany({
      where: {
        ...weekWhere,
        votes: { none: {} },
        copies: { none: {} },
        posts: { none: {} },
      },
    });
    const kept = await tx.calendarIdea.findMany({
      where: weekWhere,
      select: { title: true },
    });
    const keptTitles = new Set(kept.map((k) => k.title.toLowerCase()));
    const fresh = ideas
      .filter((i) => !keptTitles.has(i.title.toLowerCase()))
      .slice(0, Math.max(0, IDEAS_PER_WEEK - kept.length));
    await tx.calendarIdea.createMany({
      data: fresh.map((i) => ({
        brandId,
        weekStart: toDbDate(weekStart),
        date: toDbDate(i.date),
        category: i.category,
        title: i.title,
        summary: i.summary,
        angle: i.angle,
        hashtags: i.hashtags,
        sources: i.sources,
      })),
    });
    return { status: "ran", created: fresh.length, kept: kept.length } as const;
  });
}

/**
 * Cron / CLI: every active brand (or one) for a week, one brand at a time.
 * Returns null when another process holds the run lock.
 */
export async function generateWeekIdeasForBrands(
  weekStart: string,
  brandIds?: number[],
): Promise<
  | {
      brandId: number;
      result: GenerateWeekResult | { status: "failed"; error: string };
    }[]
  | null
> {
  const lock = await tryAcquireAdvisoryLock(LOCK_KEY_1, LOCK_KEY_2);
  if (!lock) return null;
  try {
    const brands = await prisma.brand.findMany({
      where: { active: true, ...(brandIds ? { id: { in: brandIds } } : {}) },
      select: { id: true },
      orderBy: { id: "asc" },
    });
    const out = [];
    for (const { id } of brands) {
      try {
        out.push({
          brandId: id,
          result: await generateWeekIdeas(id, weekStart),
        });
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        console.error(
          `[calendar] brand ${id} week ${weekStart} failed:`,
          error,
        );
        out.push({ brandId: id, result: { status: "failed" as const, error } });
      }
    }
    return out;
  } finally {
    await lock.release();
  }
}

// ---------------------------------------------------------------------------
// Reads + votes (always scoped to the user's assigned brands)

export async function listCalendarBrands(
  userId: string,
): Promise<CalendarBrand[]> {
  const rows = await prisma.brand.findMany({
    where: { active: true, user_assignments: { some: { userId } } },
    select: {
      id: true,
      name: true,
      alias: true,
      slug: true,
      active: true,
      color: true,
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  return rows.map((b) => ({ ...b, color: brandColor(b) }));
}

const ideaSelect = (userId: string) =>
  ({
    id: true,
    brandId: true,
    date: true,
    weekStart: true,
    category: true,
    title: true,
    summary: true,
    angle: true,
    hashtags: true,
    sources: true,
    score: true,
    votes: { where: { userId }, select: { value: true } },
  }) as const;

type IdeaRow = {
  id: string;
  brandId: number;
  date: Date;
  weekStart: Date;
  category: CalendarCategory;
  title: string;
  summary: string;
  angle: string;
  hashtags: string[];
  sources: unknown;
  score: number;
  votes: { value: number }[];
};

function toDTO(row: IdeaRow): CalendarIdeaDTO {
  return {
    id: row.id,
    brandId: row.brandId,
    date: fromDbDate(row.date),
    weekStart: fromDbDate(row.weekStart),
    category: row.category,
    title: row.title,
    summary: row.summary,
    angle: row.angle,
    hashtags: row.hashtags,
    sources: Array.isArray(row.sources)
      ? (row.sources as CalendarIdeaSource[])
      : [],
    score: row.score,
    myVote: row.votes[0]?.value ?? 0,
  };
}

export async function listCalendarIdeas(
  userId: string,
  brandIds: number[],
  from: string,
  to: string,
): Promise<CalendarIdeaDTO[]> {
  const rows = await prisma.calendarIdea.findMany({
    where: {
      brandId: { in: brandIds },
      date: { gte: toDbDate(from), lte: toDbDate(to) },
    },
    select: ideaSelect(userId),
    orderBy: [{ date: "asc" }, { score: "desc" }, { createdAt: "asc" }],
  });
  return rows.map(toDTO);
}

/** The idea, or null when missing or its brand is not assigned to the user. */
export async function getCalendarIdea(
  userId: string,
  id: string,
): Promise<CalendarIdeaDTO | null> {
  const row = await prisma.calendarIdea.findFirst({
    where: { id, brand: { user_assignments: { some: { userId } } } },
    select: ideaSelect(userId),
  });
  return row ? toDTO(row) : null;
}

/** value 1 / -1 sets the vote, 0 removes it. Returns the new net score. */
export async function voteCalendarIdea(
  userId: string,
  ideaId: string,
  value: -1 | 0 | 1,
): Promise<number> {
  return prisma.$transaction(async (tx) => {
    if (value === 0) {
      await tx.calendarIdeaVote.deleteMany({ where: { ideaId, userId } });
    } else {
      await tx.calendarIdeaVote.upsert({
        where: { ideaId_userId: { ideaId, userId } },
        create: { ideaId, userId, value },
        update: { value },
      });
    }
    const { _sum } = await tx.calendarIdeaVote.aggregate({
      where: { ideaId },
      _sum: { value: true },
    });
    const score = _sum.value ?? 0;
    await tx.calendarIdea.update({ where: { id: ideaId }, data: { score } });
    return score;
  });
}
