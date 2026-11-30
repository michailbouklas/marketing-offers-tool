import { writeFile } from "node:fs/promises";
import { error, redirect } from "@sveltejs/kit";
import { requireApiPermission } from "$lib/server/auth-guards";
import { exportCsvAsXlsx } from "$lib/server/csv-to-xlsx.server";
import { isIsoDate } from "$lib/services/calendar/calendar";
import {
  POST_SHEET_COLUMNS,
  postSheetRow,
} from "$lib/services/calendar/calendar-posts";
import {
  getPostAccessContext,
  listCalendarPosts,
} from "$lib/services/calendar/calendar-posts.server";
import { csvField } from "$lib/services/management-accounts";
import type { RequestHandler } from "./$types";

const MAX_RANGE_DAYS = 400;

/**
 * GET ?from&to[&brands=1,2] — the posts in range as the import template, so
 * the file round-trips (edit, import back). No posts = an empty template.
 */
export const GET: RequestHandler = async (event) => {
  const { user } = await requireApiPermission(event, {
    copywriter: ["generate"],
  });
  const params = event.url.searchParams;
  const from = params.get("from");
  const to = params.get("to");
  if (!isIsoDate(from) || !isIsoDate(to) || from > to) {
    error(400, "from and to must be YYYY-MM-DD, from <= to");
  }
  if ((Date.parse(to) - Date.parse(from)) / 86_400_000 > MAX_RANGE_DAYS) {
    error(400, `At most ${MAX_RANGE_DAYS} days per export`);
  }

  const { brands, users } = await getPostAccessContext(user.id);
  const wanted = (params.get("brands") ?? "")
    .split(",")
    .map(Number)
    .filter((id) => brands.some((b) => b.id === id));
  const brandIds = wanted.length ? wanted : brands.map((b) => b.id);
  const posts = await listCalendarPosts(brandIds, from, to);

  const brandName = new Map(brands.map((b) => [b.id, b.name]));
  const email = new Map(users.map((u) => [u.id, u.email]));
  const csv = [
    Object.values(POST_SHEET_COLUMNS),
    ...posts.map((p) =>
      postSheetRow(
        p,
        brandName.get(p.brandId) ?? "",
        p.ownerId ? (email.get(p.ownerId) ?? "") : "",
      ),
    ),
  ]
    .map((row) => row.map(csvField).join(","))
    .join("\r\n");

  let downloadUrl: string;
  try {
    ({ downloadUrl } = await exportCsvAsXlsx(
      `social-posts-${from}-${to}`,
      (path) => writeFile(path, csv, "utf8"),
    ));
  } catch (cause) {
    console.error("[calendar] posts export failed:", cause);
    error(500, "The export could not be generated");
  }
  redirect(303, downloadUrl);
};
