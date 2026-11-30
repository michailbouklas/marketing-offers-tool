import { error, json } from "@sveltejs/kit";
import { readSheet } from "read-excel-file/node";
import { requireApiPermission } from "$lib/server/auth-guards";
import {
  MAX_POST_IMPORT_BYTES,
  MAX_POST_IMPORT_ROWS,
  parsePostsSheet,
  type PostSheetCell,
} from "$lib/services/calendar/calendar-posts";
import {
  getPostAccessContext,
  importCalendarPosts,
  PostAccessError,
} from "$lib/services/calendar/calendar-posts.server";
import type { RequestHandler } from "./$types";

/**
 * POST multipart `file` (.xlsx, first sheet in the export layout). All or
 * nothing: any row problem answers 400 `{ errors }` and writes nothing;
 * otherwise `{ created, updated }`.
 */
export const POST: RequestHandler = async (event) => {
  const { user } = await requireApiPermission(event, {
    copywriter: ["generate"],
  });
  const form = await event.request.formData();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    error(400, "Choose an .xlsx file to import");
  }
  if (!file.name.toLowerCase().endsWith(".xlsx")) {
    error(400, "Only .xlsx files are supported");
  }
  if (file.size > MAX_POST_IMPORT_BYTES) {
    error(
      413,
      `The file is larger than ${MAX_POST_IMPORT_BYTES / 1024 / 1024} MB`,
    );
  }

  let sheet: PostSheetCell[][];
  try {
    // Date cells arrive as Date instances at runtime.
    sheet = (await readSheet(
      Buffer.from(await file.arrayBuffer()),
    )) as PostSheetCell[][];
  } catch {
    error(400, "The file could not be read as .xlsx");
  }
  if (sheet.length - 1 > MAX_POST_IMPORT_ROWS) {
    error(400, `At most ${MAX_POST_IMPORT_ROWS} rows per import`);
  }

  const ctx = await getPostAccessContext(user.id);
  const { posts, errors } = parsePostsSheet(sheet, ctx);
  if (errors.length > 0) return json({ errors }, { status: 400 });
  if (posts.length === 0) error(400, "The sheet has no post rows");

  try {
    return json(await importCalendarPosts(user.id, posts, ctx));
  } catch (err) {
    if (err instanceof PostAccessError) {
      return json(
        { errors: [{ row: 0, message: err.message }] },
        { status: 400 },
      );
    }
    throw err;
  }
};
