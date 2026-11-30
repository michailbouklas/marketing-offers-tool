/** Browser-safe types and helpers for the content calendar (/copywriter/calendar). */

export const CALENDAR_CATEGORIES = [
  "food_day",
  "holiday",
  "local_event",
  "charity",
  "seasonal",
  "trend",
  "brand_moment",
] as const;
export type CalendarCategory = (typeof CALENDAR_CATEGORIES)[number];

export const CALENDAR_CATEGORY_LABELS: Record<CalendarCategory, string> = {
  food_day: "Food day",
  holiday: "Holiday",
  local_event: "Local event",
  charity: "Charity",
  seasonal: "Seasonal",
  trend: "Trend",
  brand_moment: "Brand moment",
};

/** Categories that claim a real dated occasion and therefore need a source. */
export const SOURCED_CATEGORIES: ReadonlySet<CalendarCategory> = new Set([
  "food_day",
  "holiday",
  "local_event",
  "charity",
  "trend",
]);

export type CalendarIdeaSource = { title: string; url: string };

export type CalendarIdeaDTO = {
  id: string;
  brandId: number;
  date: string; // YYYY-MM-DD
  weekStart: string; // YYYY-MM-DD (Monday)
  category: CalendarCategory;
  title: string;
  summary: string;
  angle: string;
  hashtags: string[];
  sources: CalendarIdeaSource[];
  score: number;
  /** The current user's vote: 1, -1 or 0. */
  myVote: number;
};

export type CalendarBrand = {
  id: number;
  name: string;
  alias: string;
  slug: string;
  active: boolean;
  color: string;
};

const PALETTE = [
  "#e11d48",
  "#2563eb",
  "#16a34a",
  "#d97706",
  "#7c3aed",
  "#0891b2",
  "#db2777",
  "#65a30d",
];

/** Stored brand colour, or a stable palette colour by brand id. */
export function brandColor(brand: {
  id: number;
  color: string | null;
}): string {
  return brand.color && /^#[0-9a-f]{6}$/i.test(brand.color)
    ? brand.color
    : PALETTE[brand.id % PALETTE.length]!;
}

// Dates travel as YYYY-MM-DD and are computed in UTC so no timezone can shift a day.
export function isIsoDate(value: string | null | undefined): value is string {
  return (
    !!value &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value))
  );
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Monday of the week `iso` falls in. */
export function mondayOf(iso: string): string {
  const day = new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(iso, -((day + 6) % 7));
}

export function firstOfMonth(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

export function addMonths(iso: string, months: number): string {
  const d = new Date(`${firstOfMonth(iso)}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

/** Visible range: one week, or the Monday-aligned 6-week grid around a month. */
export function calendarRange(
  view: "week" | "month",
  iso: string,
): { from: string; days: string[] } {
  const from = view === "week" ? mondayOf(iso) : mondayOf(firstOfMonth(iso));
  const count = view === "week" ? 7 : 42;
  return {
    from,
    days: Array.from({ length: count }, (_, i) => addDays(from, i)),
  };
}

/** Today as YYYY-MM-DD in the business timezone. */
export function todayIso(timeZone = "Europe/Nicosia"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
}
