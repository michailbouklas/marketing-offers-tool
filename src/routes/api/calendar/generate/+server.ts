import { error, json } from "@sveltejs/kit";
import { z } from "zod";
import { calendarGenerateRoles, hasAnyRole } from "$lib/auth/roles";
import {
  getAuthenticatedUserRole,
  requireApiPermission,
} from "$lib/server/auth-guards";
import { isIsoDate, mondayOf, todayIso } from "$lib/services/calendar/calendar";
import {
  generateWeekIdeas,
  listCalendarBrands,
} from "$lib/services/calendar/calendar-ideas.server";
import type { RequestHandler } from "./$types";

const bodySchema = z.object({
  weekStart: z.string().refine(isIsoDate, "weekStart must be YYYY-MM-DD"),
  brandIds: z.array(z.number().int().positive()).min(1).max(30),
});

/** Manual "Generate ideas" for the current or a future week, on the user's brands. */
export const POST: RequestHandler = async (event) => {
  const { user } = await requireApiPermission(event, {
    copywriter: ["generate"],
  });
  if (
    !hasAnyRole(await getAuthenticatedUserRole(event), calendarGenerateRoles)
  ) {
    error(403, "Only brand managers and admins can generate ideas");
  }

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

  const week = mondayOf(parsed.data.weekStart);
  if (week < mondayOf(todayIso())) {
    error(400, "Past weeks are read-only");
  }

  const allowed = new Set((await listCalendarBrands(user.id)).map((b) => b.id));
  const brandIds = [...new Set(parsed.data.brandIds)];
  if (brandIds.some((id) => !allowed.has(id))) {
    error(403, "One or more brands are not assigned to you");
  }

  const settled = await Promise.allSettled(
    brandIds.map((id) => generateWeekIdeas(id, week)),
  );
  const results = settled.map((s, i) =>
    s.status === "fulfilled"
      ? { brandId: brandIds[i]!, ...s.value }
      : {
          brandId: brandIds[i]!,
          status: "failed" as const,
          error:
            s.reason instanceof Error ? s.reason.message : String(s.reason),
        },
  );
  for (const r of results) {
    if (r.status === "failed")
      console.error(`[calendar] brand ${r.brandId}:`, r.error);
  }
  return json({ week, results });
};
