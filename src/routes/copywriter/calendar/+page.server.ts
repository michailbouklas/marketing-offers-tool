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
import { listCalendarIdeas } from "$lib/services/calendar/calendar-ideas.server";
import {
  getPostAccessContext,
  listCalendarPosts,
} from "$lib/services/calendar/calendar-posts.server";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  const { user } = await requirePermission(event, {
    copywriter: ["generate"],
  });

  const params = event.url.searchParams;
  const rawView = params.get("view");
  const view = rawView === "month" || rawView === "list" ? rawView : "week";
  const today = todayIso();
  const date = isIsoDate(params.get("date")) ? params.get("date")! : today;
  // The list view covers the same week as the week grid.
  const { days } = calendarRange(view === "month" ? "month" : "week", date);

  const { brands, brandIds, users } = await getPostAccessContext(user!.id);
  const [ideas, posts] = await Promise.all([
    listCalendarIdeas(user!.id, brandIds, days[0]!, days.at(-1)!),
    listCalendarPosts(brandIds, days[0]!, days.at(-1)!),
  ]);

  const mayGenerate = hasAnyRole(
    await getAuthenticatedUserRole(event),
    calendarGenerateRoles,
  );

  return {
    view,
    date,
    today,
    days,
    brands,
    users,
    ideas,
    posts,
    mayGenerate,
  };
};
