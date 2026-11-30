import { error, json } from "@sveltejs/kit";
import { z } from "zod";
import { requireApiPermission } from "$lib/server/auth-guards";
import { POST_STATUSES } from "$lib/services/calendar/calendar-posts";
import {
  getPostAccessContext,
  patchCalendarPost,
  PostAccessError,
} from "$lib/services/calendar/calendar-posts.server";
import type { RequestHandler } from "./$types";

const bodySchema = z
  .object({
    status: z.enum(POST_STATUSES).optional(),
    /** null = unassign. */
    ownerId: z.string().min(1).max(100).nullable().optional(),
  })
  .refine((b) => b.status !== undefined || b.ownerId !== undefined, {
    message: "Nothing to change",
  });

/** Inline status / owner change from the calendar list view. */
export const PATCH: RequestHandler = async (event) => {
  const { user } = await requireApiPermission(event, {
    copywriter: ["generate"],
  });
  let raw: unknown;
  try {
    raw = await event.request.json();
  } catch {
    error(400, "Expected JSON body");
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    error(400, parsed.error.issues.map((i) => i.message).join("; "));
  }

  try {
    const post = await patchCalendarPost(
      user.id,
      event.params.id,
      parsed.data,
      await getPostAccessContext(user.id),
    );
    return json(post);
  } catch (err) {
    if (err instanceof PostAccessError) error(403, err.message);
    throw err;
  }
};
