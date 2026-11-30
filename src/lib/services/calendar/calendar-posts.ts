/**
 * Browser-safe contracts for planned social posts on /copywriter/calendar:
 * enums + labels, the post form schema (also used to validate every imported
 * xlsx row), the xlsx column layout, and the pure sheet parser.
 */
import { z } from "zod";
import { isIsoDate } from "./calendar";

export const POST_CHANNELS = ["instagram", "facebook", "tiktok"] as const;
export const POST_FORMATS = [
  "post",
  "carousel",
  "reel",
  "story",
  "video",
] as const;
export const POST_PILLARS = [
  "promo_offer",
  "product",
  "occasion",
  "community",
  "behind_scenes",
  "ugc_review",
] as const;
export const POST_STATUSES = [
  "planned",
  "in_progress",
  "ready",
  "scheduled",
  "posted",
  "cancelled",
] as const;

export type PostChannel = (typeof POST_CHANNELS)[number];
export type PostFormat = (typeof POST_FORMATS)[number];
export type PostPillar = (typeof POST_PILLARS)[number];
export type PostStatus = (typeof POST_STATUSES)[number];

export const POST_CHANNEL_LABELS: Record<PostChannel, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
};
export const POST_FORMAT_LABELS: Record<PostFormat, string> = {
  post: "Post",
  carousel: "Carousel",
  reel: "Reel",
  story: "Story",
  video: "Video",
};
export const POST_PILLAR_LABELS: Record<PostPillar, string> = {
  promo_offer: "Promo / offer",
  product: "Product",
  occasion: "Occasion",
  community: "Community",
  behind_scenes: "Behind the scenes",
  ugc_review: "UGC / review",
};
export const POST_STATUS_LABELS: Record<PostStatus, string> = {
  planned: "Planned",
  in_progress: "In progress",
  ready: "Ready",
  scheduled: "Scheduled",
  posted: "Posted",
  cancelled: "Cancelled",
};

/** Statuses that still need work before the publish date. */
export const NOT_READY_STATUSES: readonly PostStatus[] = [
  "planned",
  "in_progress",
];
/** Statuses that need nothing more. */
export const DONE_STATUSES: readonly PostStatus[] = ["posted", "cancelled"];

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
// http(s) only: these render as links, so javascript: URLs must never pass.
const httpUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "Use an http(s) URL")
  .default("");
const optionalCount = z.number().int().min(0).max(1e9).nullable().default(null);

export const postFormSchema = z
  .object({
    /** Empty = new post. */
    id: z.string().max(40).default(""),
    brandId: z.number().int().positive("Pick a brand"),
    publishDate: z
      .string()
      .refine((v) => isIsoDate(v), "Use a date like 2026-12-01"),
    publishTime: z
      .string()
      .trim()
      .refine((v) => v === "" || TIME_PATTERN.test(v), "Use HH:MM, e.g. 18:30")
      .default(""),
    channel: z.enum(POST_CHANNELS),
    format: z.enum(POST_FORMATS),
    pillar: z.enum(POST_PILLARS),
    title: z.string().trim().min(1, "Title is required").max(200),
    status: z.enum(POST_STATUSES).default("planned"),
    /** Empty = unassigned. */
    ownerId: z.string().max(100).default(""),
    captionEl: z.string().max(5000).default(""),
    captionEn: z.string().max(5000).default(""),
    /** Free text: "#a #b" or "a, b". */
    hashtags: z.string().max(2000).default(""),
    assetUrl: httpUrl,
    offerCode: z.string().trim().max(100).default(""),
    paid: z.boolean().default(false),
    budgetEur: z.number().min(0).max(10_000_000).nullable().default(null),
    postUrl: httpUrl,
    reach: optionalCount,
    engagements: optionalCount,
    clicks: optionalCount,
    notes: z.string().max(5000).default(""),
    ideaId: z.string().max(40).default(""),
  })
  .refine((v) => v.paid || v.budgetEur === null, {
    path: ["budgetEur"],
    message: "Budget is only for paid posts",
  });

export type PostForm = z.infer<typeof postFormSchema>;

/** "#a b, #c" -> ["a", "b", "c"] (deduped, order kept). */
export function parseHashtags(text: string): string[] {
  const tags = text
    .split(/[\s,]+/)
    .map((t) => t.replace(/^#+/, "").trim())
    .filter(Boolean);
  return [...new Set(tags)];
}

export const formatHashtags = (tags: string[]) =>
  tags.map((t) => `#${t}`).join(" ");

export type CalendarPostDTO = {
  id: string;
  brandId: number;
  publishDate: string; // YYYY-MM-DD
  publishTime: string | null; // HH:MM
  channel: PostChannel;
  format: PostFormat;
  pillar: PostPillar;
  title: string;
  status: PostStatus;
  ownerId: string | null;
  ownerName: string | null;
  captionEl: string | null;
  captionEn: string | null;
  hashtags: string[];
  assetUrl: string | null;
  offerCode: string | null;
  paid: boolean;
  budgetEur: number | null;
  postUrl: string | null;
  reach: number | null;
  engagements: number | null;
  clicks: number | null;
  notes: string | null;
  ideaId: string | null;
};

/** A user a post can be assigned to: assigned to at least one of `brandIds`. */
export type CalendarUser = {
  id: string;
  name: string;
  email: string;
  brandIds: number[];
};

export function postToForm(post: CalendarPostDTO): PostForm {
  return {
    id: post.id,
    brandId: post.brandId,
    publishDate: post.publishDate,
    publishTime: post.publishTime ?? "",
    channel: post.channel,
    format: post.format,
    pillar: post.pillar,
    title: post.title,
    status: post.status,
    ownerId: post.ownerId ?? "",
    captionEl: post.captionEl ?? "",
    captionEn: post.captionEn ?? "",
    hashtags: formatHashtags(post.hashtags),
    assetUrl: post.assetUrl ?? "",
    offerCode: post.offerCode ?? "",
    paid: post.paid,
    budgetEur: post.budgetEur,
    postUrl: post.postUrl ?? "",
    reach: post.reach,
    engagements: post.engagements,
    clicks: post.clicks,
    notes: post.notes ?? "",
    ideaId: post.ideaId ?? "",
  };
}

// ---------------------------------------------------------------------------
// xlsx template: export and import share this layout so a file round-trips.

export const POST_SHEET_COLUMNS = {
  id: "ID",
  brand: "Brand",
  publishDate: "Publish date",
  publishTime: "Publish time",
  channel: "Channel",
  format: "Format",
  pillar: "Pillar",
  title: "Title",
  status: "Status",
  owner: "Owner email",
  captionEl: "Caption (Greek)",
  captionEn: "Caption (English)",
  hashtags: "Hashtags",
  assetUrl: "Asset URL",
  offerCode: "Offer code",
  paid: "Paid",
  budgetEur: "Budget (EUR)",
  postUrl: "Post URL",
  reach: "Reach",
  engagements: "Engagements",
  clicks: "Clicks",
  notes: "Notes",
} as const;
type SheetKey = keyof typeof POST_SHEET_COLUMNS;

const REQUIRED_COLUMNS: SheetKey[] = [
  "brand",
  "publishDate",
  "channel",
  "format",
  "pillar",
  "title",
];

export const MAX_POST_IMPORT_ROWS = 5_000;
export const MAX_POST_IMPORT_BYTES = 5 * 1024 * 1024;

export type PostSheetCell = string | number | boolean | Date | null;

const norm = (value: string) =>
  value
    .trim()
    .replace(/[\s_/]+/g, " ")
    .toLowerCase();

/** Accepts the stored value or its label, any case ("In progress", "in_progress"). */
function enumLookup<T extends string>(labels: Record<T, string>) {
  const map = new Map<string, T>();
  for (const [value, label] of Object.entries(labels) as [T, string][]) {
    map.set(norm(value), value);
    map.set(norm(label), value);
  }
  return map;
}
const LOOKUPS = {
  channel: enumLookup(POST_CHANNEL_LABELS),
  format: enumLookup(POST_FORMAT_LABELS),
  pillar: enumLookup(POST_PILLAR_LABELS),
  status: enumLookup(POST_STATUS_LABELS),
};

function text(cell: PostSheetCell | undefined): string {
  if (cell === null || cell === undefined) return "";
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  return String(cell).trim();
}

/** Date cell, YYYY-MM-DD, or DD/MM/YYYY (Cyprus order). "" when blank. */
function dateCell(cell: PostSheetCell | undefined): string {
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  const value = text(cell);
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value);
  return dmy
    ? `${dmy[3]}-${dmy[2]!.padStart(2, "0")}-${dmy[1]!.padStart(2, "0")}`
    : value;
}

/** "18:30", "9:05", a time cell (Date on 1899-12-30) or a day fraction. */
function timeCell(cell: PostSheetCell | undefined): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  if (cell instanceof Date) {
    return `${pad(cell.getUTCHours())}:${pad(cell.getUTCMinutes())}`;
  }
  if (typeof cell === "number" && cell >= 0 && cell < 1) {
    const minutes = Math.round(cell * 24 * 60);
    return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
  }
  const value = text(cell);
  const hm = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value);
  return hm ? `${hm[1]!.padStart(2, "0")}:${hm[2]}` : value;
}

/** null when blank; NaN (fails validation) when not a number. */
function numberCell(cell: PostSheetCell | undefined): number | null {
  if (typeof cell === "number") return cell;
  const value = text(cell).replace(",", ".");
  return value === "" ? null : Number(value);
}

function boolCell(cell: PostSheetCell | undefined): boolean | null {
  if (typeof cell === "boolean") return cell;
  const value = norm(text(cell));
  if (["", "no", "n", "false", "0"].includes(value)) return false;
  if (["yes", "y", "true", "1"].includes(value)) return true;
  return null;
}

export type PostImportError = { row: number; message: string };
export type PostImportContext = {
  brands: { id: number; name: string; alias: string }[];
  users: CalendarUser[];
};

/**
 * Sheet rows -> validated post forms (row 1 = header). Fully blank rows are
 * skipped. Every problem is reported with its 1-based sheet row; the caller
 * writes nothing when there is any error.
 */
export function parsePostsSheet(
  sheet: PostSheetCell[][],
  ctx: PostImportContext,
): { posts: PostForm[]; errors: PostImportError[] } {
  const header = (sheet[0] ?? []).map((cell) => norm(text(cell)));
  const col = Object.fromEntries(
    (Object.entries(POST_SHEET_COLUMNS) as [SheetKey, string][]).map(
      ([key, title]) => [key, header.indexOf(norm(title))],
    ),
  ) as Record<SheetKey, number>;
  const missing = REQUIRED_COLUMNS.filter((key) => col[key] < 0);
  if (missing.length > 0) {
    return {
      posts: [],
      errors: missing.map((key) => ({
        row: 1,
        message: `Missing column "${POST_SHEET_COLUMNS[key]}"`,
      })),
    };
  }

  const brandByName = new Map<string, number>();
  for (const brand of ctx.brands) {
    brandByName.set(norm(brand.name), brand.id);
    if (brand.alias) brandByName.set(norm(brand.alias), brand.id);
  }
  const userByEmail = new Map(ctx.users.map((u) => [norm(u.email), u]));

  const posts: PostForm[] = [];
  const postRows: number[] = [];
  const errors: PostImportError[] = [];

  sheet.slice(1).forEach((cells, index) => {
    const row = index + 2;
    const at = (key: SheetKey) => (col[key] < 0 ? null : cells[col[key]]);
    if (cells.every((cell) => text(cell) === "")) return;

    const problems: string[] = [];
    const brandText = text(at("brand"));
    const brandId = brandByName.get(norm(brandText)) ?? 0;
    if (!brandId) {
      problems.push(
        brandText
          ? `Brand "${brandText}" is not one of your brands`
          : "Brand is required",
      );
    }

    const pick = <K extends keyof typeof LOOKUPS>(key: K, fallback = "") => {
      const raw = text(at(key));
      if (!raw) return fallback;
      const value = LOOKUPS[key].get(norm(raw));
      if (!value) problems.push(`Unknown ${key} "${raw}"`);
      return value ?? "";
    };

    const ownerEmail = text(at("owner"));
    const owner = ownerEmail ? userByEmail.get(norm(ownerEmail)) : undefined;
    if (ownerEmail && (!owner || !owner.brandIds.includes(brandId))) {
      problems.push(`Owner "${ownerEmail}" has no access to this brand`);
    }

    const paid = boolCell(at("paid"));
    if (paid === null) problems.push(`Paid must be Yes or No`);

    const candidate = {
      id: text(at("id")),
      brandId,
      publishDate: dateCell(at("publishDate")),
      publishTime: timeCell(at("publishTime")),
      channel: pick("channel"),
      format: pick("format"),
      pillar: pick("pillar"),
      title: text(at("title")),
      status: pick("status", "planned"),
      ownerId: owner?.id ?? "",
      captionEl: text(at("captionEl")),
      captionEn: text(at("captionEn")),
      hashtags: text(at("hashtags")),
      assetUrl: text(at("assetUrl")),
      offerCode: text(at("offerCode")),
      paid: paid ?? false,
      budgetEur: numberCell(at("budgetEur")),
      postUrl: text(at("postUrl")),
      reach: numberCell(at("reach")),
      engagements: numberCell(at("engagements")),
      clicks: numberCell(at("clicks")),
      notes: text(at("notes")),
      ideaId: "",
    };

    const parsed = postFormSchema.safeParse(candidate);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        // Brand/enum problems are already reported in plain words above.
        if (key === "brandId" || LOOKUPS[key as keyof typeof LOOKUPS]) {
          if (!problems.length) problems.push(issue.message);
          continue;
        }
        const label =
          POST_SHEET_COLUMNS[key as SheetKey] ?? String(key ?? "Row");
        problems.push(`${label}: ${issue.message}`);
      }
    }
    if (problems.length > 0) {
      errors.push(...problems.map((message) => ({ row, message })));
    } else if (parsed.success) {
      posts.push(parsed.data);
      postRows.push(row);
    }
  });

  const seen = new Set<string>();
  posts.forEach((post, i) => {
    if (!post.id) return;
    if (seen.has(post.id)) {
      errors.push({
        row: postRows[i]!,
        message: `ID ${post.id} appears more than once`,
      });
    }
    seen.add(post.id);
  });

  return { posts, errors };
}

/** One export row in POST_SHEET_COLUMNS order (labels, not enum values). */
export function postSheetRow(
  post: CalendarPostDTO,
  brandName: string,
  ownerEmail: string,
): (string | number)[] {
  return [
    post.id,
    brandName,
    post.publishDate,
    post.publishTime ?? "",
    POST_CHANNEL_LABELS[post.channel],
    POST_FORMAT_LABELS[post.format],
    POST_PILLAR_LABELS[post.pillar],
    post.title,
    POST_STATUS_LABELS[post.status],
    ownerEmail,
    post.captionEl ?? "",
    post.captionEn ?? "",
    formatHashtags(post.hashtags),
    post.assetUrl ?? "",
    post.offerCode ?? "",
    post.paid ? "Yes" : "No",
    post.budgetEur ?? "",
    post.postUrl ?? "",
    post.reach ?? "",
    post.engagements ?? "",
    post.clicks ?? "",
    post.notes ?? "",
  ];
}
