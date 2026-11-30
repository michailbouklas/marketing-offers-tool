import { error, fail, redirect } from "@sveltejs/kit";
import { message, superValidate } from "sveltekit-superforms/server";
import { zod4 } from "sveltekit-superforms/adapters";
import { requirePermission } from "$lib/server/auth-guards";
import { isIsoDate, todayIso } from "$lib/services/calendar/calendar";
import { getCalendarIdea } from "$lib/services/calendar/calendar-ideas.server";
import {
  postFormSchema,
  postToForm,
  type PostForm,
} from "$lib/services/calendar/calendar-posts";
import {
  deleteCalendarPost,
  getCalendarPost,
  getPostAccessContext,
  PostAccessError,
  saveCalendarPost,
} from "$lib/services/calendar/calendar-posts.server";
import type { Actions, PageServerLoad } from "./$types";

const NEW = "new";
const backTo = (date: string) =>
  `/copywriter/calendar?view=list&date=${encodeURIComponent(date)}`;

export const load: PageServerLoad = async (event) => {
  const { user } = await requirePermission(event, {
    copywriter: ["generate"],
  });
  const { brands, users } = await getPostAccessContext(user!.id);
  const params = event.url.searchParams;

  let initial: Partial<PostForm>;
  let idea: { id: string; title: string } | null = null;

  if (event.params.postId === NEW) {
    const date = params.get("date");
    const brandId = Number(params.get("brand"));
    initial = {
      publishDate: isIsoDate(date) ? date : todayIso(),
      brandId: brands.some((b) => b.id === brandId)
        ? brandId
        : (brands[0]?.id ?? 0),
      ownerId: users.some((u) => u.id === user!.id) ? user!.id : "",
    };
    const ideaId = params.get("idea");
    const found = ideaId ? await getCalendarIdea(user!.id, ideaId) : null;
    if (found) {
      idea = { id: found.id, title: found.title };
      initial = {
        ...initial,
        ideaId: found.id,
        brandId: found.brandId,
        publishDate: found.date,
        title: found.title,
        pillar: found.category === "brand_moment" ? "product" : "occasion",
        hashtags: found.hashtags.map((h) => `#${h}`).join(" "),
        notes: `${found.summary}\n\nAngle: ${found.angle}`,
      };
    }
  } else {
    const post = await getCalendarPost(user!.id, event.params.postId);
    if (!post) error(404, "Post not found");
    initial = postToForm(post);
    if (post.ideaId) {
      const found = await getCalendarIdea(user!.id, post.ideaId);
      if (found) idea = { id: found.id, title: found.title };
    }
  }

  const form = await superValidate(initial, zod4(postFormSchema), {
    errors: false,
  });
  return { form, brands, users, idea, isNew: event.params.postId === NEW };
};

export const actions: Actions = {
  save: async (event) => {
    const { user } = await requirePermission(event, {
      copywriter: ["generate"],
    });
    const form = await superValidate(event, zod4(postFormSchema));
    if (!form.valid) return fail(400, { form });
    if (event.params.postId !== NEW && form.data.id !== event.params.postId) {
      return message(form, "The form does not match this post.", {
        status: 400,
      });
    }
    try {
      await saveCalendarPost(
        user!.id,
        form.data,
        await getPostAccessContext(user!.id),
      );
    } catch (err) {
      if (err instanceof PostAccessError) {
        return message(form, err.message, { status: 403 });
      }
      throw err;
    }
    redirect(303, backTo(form.data.publishDate));
  },

  delete: async (event) => {
    const { user } = await requirePermission(event, {
      copywriter: ["generate"],
    });
    const post = await getCalendarPost(user!.id, event.params.postId);
    if (!post) error(404, "Post not found");
    const { brandIds } = await getPostAccessContext(user!.id);
    await deleteCalendarPost(post.id, brandIds);
    redirect(303, backTo(post.publishDate));
  },
};
