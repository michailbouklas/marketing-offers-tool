import { error, json } from "@sveltejs/kit";
import { z } from "zod";
import { requireApiPermission } from "$lib/server/auth-guards";
import {
  getCalendarIdea,
  voteCalendarIdea,
} from "$lib/services/calendar/calendar-ideas.server";
import type { RequestHandler } from "./$types";

const bodySchema = z.object({
  value: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
});

/** Thumbs up (1) / down (-1) / clear (0) on an idea of one of the user's brands. */
export const PUT: RequestHandler = async (event) => {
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
    error(400, "value must be -1, 0 or 1");
  }

  const idea = await getCalendarIdea(user.id, event.params.id);
  if (!idea) {
    error(404, "Idea not found");
  }

  const score = await voteCalendarIdea(user.id, idea.id, parsed.data.value);
  return json({ score, myVote: parsed.data.value });
};
