import { error } from "@sveltejs/kit";
import { requirePermission } from "$lib/server/auth-guards";
import { prisma } from "$lib/server/prisma";
import {
  getCalendarIdea,
  listCalendarBrands,
} from "$lib/services/calendar/calendar-ideas.server";
import { toGeneratedCopyDTO } from "$lib/services/copywriter/generate.server";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  const { user } = await requirePermission(event, {
    copywriter: ["generate"],
  });

  const idea = await getCalendarIdea(user!.id, event.params.id);
  if (!idea) {
    error(404, "Idea not found");
  }

  const [brands, copies, posts] = await Promise.all([
    listCalendarBrands(user!.id),
    prisma.generatedCopy.findMany({
      where: { calendarIdeaId: idea.id },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    prisma.calendarPost.findMany({
      where: { ideaId: idea.id },
      select: { id: true, channel: true, status: true },
      orderBy: { publishDate: "asc" },
    }),
  ]);
  const brand = brands.find((b) => b.id === idea.brandId);
  if (!brand) {
    error(404, "This idea's brand is no longer active");
  }

  return { idea, brand, copies: copies.map(toGeneratedCopyDTO), posts };
};
