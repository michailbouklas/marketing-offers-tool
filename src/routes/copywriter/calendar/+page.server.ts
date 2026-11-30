import { calendarGenerateRoles, hasAnyRole } from "$lib/auth/roles";
import {
  getAuthenticatedUserRole,
  requirePermission,
} from "$lib/server/auth-guards";
import {
  calendarRange,
  isIsoDate,
  todayIso,
} from "$lib/services/calendar/calendar";
import {
  listCalendarBrands,
  listCalendarIdeas,
} from "$lib/services/calendar/calendar-ideas.server";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  const { user } = await requirePermission(event, {
    copywriter: ["generate"],
  });

  const params = event.url.searchParams;
  const view = params.get("view") === "month" ? "month" : "week";
  const today = todayIso();
  const date = isIsoDate(params.get("date")) ? params.get("date")! : today;
  const { days } = calendarRange(view, date);

  const brands = await listCalendarBrands(user!.id);
  const ideas = await listCalendarIdeas(
    user!.id,
    brands.map((b) => b.id),
    days[0]!,
    days.at(-1)!,
  );

  const mayGenerate = hasAnyRole(
    await getAuthenticatedUserRole(event),
    calendarGenerateRoles,
  );

  return { view, date, today, days, brands, ideas, mayGenerate };
};
