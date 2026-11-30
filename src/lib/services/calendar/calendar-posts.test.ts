import { describe, expect, it } from "vitest";
import {
  POST_SHEET_COLUMNS,
  parseHashtags,
  parsePostsSheet,
  postFormSchema,
  postSheetRow,
  postToForm,
  type CalendarPostDTO,
  type PostSheetCell,
} from "./calendar-posts";

const ctx = {
  brands: [
    { id: 1, name: "Pizza Hut", alias: "PH" },
    { id: 2, name: "Burger King", alias: "BK" },
  ],
  users: [
    { id: "u1", name: "Anna", email: "anna@example.com", brandIds: [1] },
    { id: "u2", name: "Bob", email: "bob@example.com", brandIds: [2] },
  ],
};

const header = Object.values(POST_SHEET_COLUMNS);
const row = (
  values: Partial<Record<keyof typeof POST_SHEET_COLUMNS, PostSheetCell>>,
) =>
  (Object.keys(POST_SHEET_COLUMNS) as (keyof typeof POST_SHEET_COLUMNS)[]).map(
    (key) => values[key] ?? null,
  );

const base = {
  brand: "Pizza Hut",
  publishDate: "2026-12-04",
  channel: "Instagram",
  format: "Reel",
  pillar: "Promo / offer",
  title: "Friday deal",
};

describe("parsePostsSheet", () => {
  it("parses labels, values, dates, times and owners", () => {
    const { posts, errors } = parsePostsSheet(
      [
        header,
        row({
          ...base,
          publishDate: new Date("2026-12-04T00:00:00Z"),
          publishTime: 0.75,
          status: "In progress",
          owner: "ANNA@example.com",
          hashtags: "#pizza, friday",
          paid: "Yes",
          budgetEur: "25,5",
        }),
        row({
          ...base,
          brand: "bk",
          publishDate: "5/12/2026",
          publishTime: "9:05",
          channel: "tiktok",
          pillar: "behind_scenes",
        }),
      ],
      ctx,
    );
    expect(errors).toEqual([]);
    expect(posts[0]).toMatchObject({
      brandId: 1,
      publishDate: "2026-12-04",
      publishTime: "18:00",
      channel: "instagram",
      format: "reel",
      pillar: "promo_offer",
      status: "in_progress",
      ownerId: "u1",
      paid: true,
      budgetEur: 25.5,
    });
    expect(posts[1]).toMatchObject({
      brandId: 2,
      publishDate: "2026-12-05",
      publishTime: "09:05",
      channel: "tiktok",
      status: "planned",
    });
  });

  it("skips blank rows and reports every problem with its row", () => {
    const { posts, errors } = parsePostsSheet(
      [
        header,
        row({}),
        row({ ...base, brand: "Wendys", channel: "Myspace" }),
        row({ ...base, owner: "bob@example.com" }),
        row({ ...base, budgetEur: 10 }),
        row({ ...base, assetUrl: "javascript:alert(1)" }),
        row({ ...base, publishTime: "25:00" }),
      ],
      ctx,
    );
    expect(posts).toEqual([]);
    expect(errors.map((e) => e.row)).toEqual([3, 3, 4, 5, 6, 7]);
    expect(errors[0]!.message).toContain("Wendys");
    expect(errors[1]!.message).toContain("Myspace");
    expect(errors[2]!.message).toContain("no access");
    expect(errors[3]!.message).toContain("only for paid");
    expect(errors[4]!.message).toContain("http");
  });

  it("requires the core columns and unique IDs", () => {
    expect(parsePostsSheet([["Brand", "Title"]], ctx).errors).toHaveLength(4);
    const dup = parsePostsSheet(
      [header, row({ ...base, id: "x1" }), row({ ...base, id: "x1" })],
      ctx,
    );
    expect(dup.errors).toEqual([
      { row: 3, message: "ID x1 appears more than once" },
    ]);
  });
});

describe("round trip", () => {
  it("an exported row imports back to the same form", () => {
    const post: CalendarPostDTO = {
      id: "p1",
      brandId: 1,
      publishDate: "2026-12-04",
      publishTime: "18:30",
      channel: "facebook",
      format: "carousel",
      pillar: "ugc_review",
      title: "=Reviews",
      status: "scheduled",
      ownerId: "u1",
      ownerName: "Anna",
      captionEl: "Γεια",
      captionEn: "Hi",
      hashtags: ["pizza", "cy"],
      assetUrl: "https://example.com/a.png",
      offerCode: "OFF10",
      paid: true,
      budgetEur: 40,
      postUrl: null,
      reach: 1200,
      engagements: null,
      clicks: 3,
      notes: null,
      ideaId: null,
    };
    const { posts, errors } = parsePostsSheet(
      [header, postSheetRow(post, "Pizza Hut", "anna@example.com")],
      ctx,
    );
    expect(errors).toEqual([]);
    expect(posts[0]).toEqual(postToForm(post));
  });
});

it("parseHashtags strips #, splits and dedupes", () => {
  expect(parseHashtags("#a  b,#a ,, c")).toEqual(["a", "b", "c"]);
});

it("postFormSchema rejects a missing title", () => {
  const result = postFormSchema.safeParse({
    brandId: 1,
    publishDate: "2026-12-04",
    channel: "instagram",
    format: "post",
    pillar: "product",
    title: " ",
  });
  expect(result.success).toBe(false);
});
