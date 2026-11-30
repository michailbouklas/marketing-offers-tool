import { hasAnyRole, type UserRole } from "$lib/auth/roles";
import { getCalendarPostEmailsEnv, getPublicBaseUrl } from "$lib/server/env";
import { sendEmail } from "$lib/server/mailer.server";
import { prisma } from "$lib/server/prisma";
import { escapeHtml } from "$lib/services/releases/release-email.server";
import { addDays } from "./calendar";
import { listCalendarBrands } from "./calendar-ideas.server";
import {
  DONE_STATUSES,
  NOT_READY_STATUSES,
  POST_CHANNEL_LABELS,
  POST_STATUSES,
  parseHashtags,
  type CalendarPostDTO,
  type CalendarUser,
  type PostForm,
  type PostStatus,
} from "./calendar-posts";

const toDbDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const fromDbDate = (d: Date) => d.toISOString().slice(0, 10);

/** A user-facing rejection (bad brand, owner or idea); the message is safe to show. */
export class PostAccessError extends Error {}

const postSelect = {
  id: true,
  brandId: true,
  publishDate: true,
  publishTime: true,
  channel: true,
  format: true,
  pillar: true,
  title: true,
  status: true,
  ownerId: true,
  owner: { select: { name: true } },
  captionEl: true,
  captionEn: true,
  hashtags: true,
  assetUrl: true,
  offerCode: true,
  paid: true,
  budgetEur: true,
  postUrl: true,
  reach: true,
  engagements: true,
  clicks: true,
  notes: true,
  ideaId: true,
} as const;

type PostRow = Omit<
  CalendarPostDTO,
  "publishDate" | "ownerName" | "budgetEur"
> & {
  publishDate: Date;
  owner: { name: string } | null;
  budgetEur: { toNumber(): number } | null;
};

function toDTO({ owner, ...row }: PostRow): CalendarPostDTO {
  return {
    ...row,
    publishDate: fromDbDate(row.publishDate),
    ownerName: owner?.name ?? null,
    budgetEur: row.budgetEur === null ? null : row.budgetEur.toNumber(),
  };
}

/** Roles holding `copywriter: ["generate"]`, i.e. who can open the calendar at all. */
export const CALENDAR_ROLES: UserRole[] = ["copywriter", "superUser"];

/**
 * Users who can open the calendar, are not banned and are assigned to any of
 * `brandIds`, with which of those brands. Only they may own a post.
 */
export async function listCalendarUsers(
  brandIds: number[],
): Promise<CalendarUser[]> {
  const rows = await prisma.user.findMany({
    where: {
      OR: [{ banned: false }, { banned: null }],
      brand_assignments: { some: { brandId: { in: brandIds } } },
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      brand_assignments: {
        where: { brandId: { in: brandIds } },
        select: { brandId: true },
      },
    },
    orderBy: [{ name: "asc" }, { email: "asc" }],
  });
  // Roles are a comma-separated string, so filter here rather than in SQL.
  return rows
    .filter((user) => hasAnyRole(user.role, CALENDAR_ROLES))
    .map(({ brand_assignments, role: _role, ...user }) => ({
      ...user,
      brandIds: brand_assignments.map((a) => a.brandId),
    }));
}

export async function listCalendarPosts(
  brandIds: number[],
  from: string,
  to: string,
): Promise<CalendarPostDTO[]> {
  const rows = await prisma.calendarPost.findMany({
    where: {
      brandId: { in: brandIds },
      publishDate: { gte: toDbDate(from), lte: toDbDate(to) },
    },
    select: postSelect,
    orderBy: [
      { publishDate: "asc" },
      { publishTime: { sort: "asc", nulls: "last" } },
      { createdAt: "asc" },
    ],
  });
  return rows.map(toDTO);
}

/** The post, or null when missing or its brand is not assigned to the user. */
export async function getCalendarPost(
  userId: string,
  id: string,
): Promise<CalendarPostDTO | null> {
  const row = await prisma.calendarPost.findFirst({
    where: { id, brand: { user_assignments: { some: { userId } } } },
    select: postSelect,
  });
  return row ? toDTO(row) : null;
}

/** Not-done posts the user owns, overdue first, up to `days` ahead. */
export async function listMyUpcomingPosts(
  userId: string,
  today: string,
  days = 7,
): Promise<CalendarPostDTO[]> {
  const rows = await prisma.calendarPost.findMany({
    where: {
      ownerId: userId,
      status: { notIn: [...DONE_STATUSES] },
      publishDate: { lte: toDbDate(addDays(today, days)) },
      brand: { active: true, user_assignments: { some: { userId } } },
    },
    select: postSelect,
    orderBy: [{ publishDate: "asc" }, { publishTime: "asc" }],
    take: 10,
  });
  return rows.map(toDTO);
}

/** Every field the form and the import both own (ideaId is set on create only). */
function toData(form: PostForm) {
  return {
    brandId: form.brandId,
    publishDate: toDbDate(form.publishDate),
    publishTime: form.publishTime || null,
    channel: form.channel,
    format: form.format,
    pillar: form.pillar,
    title: form.title,
    status: form.status,
    ownerId: form.ownerId || null,
    captionEl: form.captionEl || null,
    captionEn: form.captionEn || null,
    hashtags: parseHashtags(form.hashtags),
    assetUrl: form.assetUrl || null,
    offerCode: form.offerCode || null,
    paid: form.paid,
    budgetEur: form.paid ? form.budgetEur : null,
    postUrl: form.postUrl || null,
    reach: form.reach,
    engagements: form.engagements,
    clicks: form.clicks,
    notes: form.notes || null,
  };
}

type AccessContext = { brandIds: number[]; users: CalendarUser[] };

/** The user's active brands and everyone a post on them may be assigned to. */
export async function getPostAccessContext(userId: string) {
  const brands = await listCalendarBrands(userId);
  const brandIds = brands.map((b) => b.id);
  return { brands, brandIds, users: await listCalendarUsers(brandIds) };
}

function checkAccess(form: PostForm, ctx: AccessContext) {
  if (!ctx.brandIds.includes(form.brandId)) {
    throw new PostAccessError("That brand is not assigned to you.");
  }
  if (form.ownerId) {
    const owner = ctx.users.find((u) => u.id === form.ownerId);
    if (!owner?.brandIds.includes(form.brandId)) {
      throw new PostAccessError("The owner has no access to this brand.");
    }
  }
}

/** Ids of the given posts that exist under one of `brandIds`. */
async function existingIds(ids: string[], brandIds: number[]) {
  const rows = await prisma.calendarPost.findMany({
    where: { id: { in: ids }, brandId: { in: brandIds } },
    select: { id: true, ownerId: true },
  });
  return new Map(rows.map((r) => [r.id, r.ownerId]));
}

/** Create (`form.id` empty) or update one post. Emails a newly assigned owner. */
export async function saveCalendarPost(
  actorId: string,
  form: PostForm,
  ctx: AccessContext,
): Promise<string> {
  checkAccess(form, ctx);
  const data = toData(form);
  let id = form.id;
  let previousOwner: string | null = null;

  if (id) {
    const existing = await existingIds([id], ctx.brandIds);
    if (!existing.has(id)) throw new PostAccessError("Post not found.");
    previousOwner = existing.get(id) ?? null;
    await prisma.calendarPost.update({ where: { id }, data });
  } else {
    let ideaId: string | null = null;
    if (form.ideaId) {
      const idea = await prisma.calendarIdea.findFirst({
        where: { id: form.ideaId, brandId: form.brandId },
        select: { id: true },
      });
      if (!idea)
        throw new PostAccessError("The idea belongs to another brand.");
      ideaId = idea.id;
    }
    ({ id } = await prisma.calendarPost.create({
      data: { ...data, ideaId, createdById: actorId },
      select: { id: true },
    }));
  }

  if (data.ownerId && data.ownerId !== previousOwner) {
    void notifyAssigned(actorId, [id]);
  }
  return id;
}

/** Inline edit from the list view: status and/or owner only. */
export async function patchCalendarPost(
  actorId: string,
  id: string,
  patch: { status?: PostStatus; ownerId?: string | null },
  ctx: AccessContext,
): Promise<CalendarPostDTO> {
  const post = await prisma.calendarPost.findFirst({
    where: { id, brandId: { in: ctx.brandIds } },
    select: { brandId: true, ownerId: true },
  });
  if (!post) throw new PostAccessError("Post not found.");
  if (patch.status && !POST_STATUSES.includes(patch.status)) {
    throw new PostAccessError("Unknown status.");
  }
  if (patch.ownerId) {
    const owner = ctx.users.find((u) => u.id === patch.ownerId);
    if (!owner?.brandIds.includes(post.brandId)) {
      throw new PostAccessError("The owner has no access to this brand.");
    }
  }
  const row = await prisma.calendarPost.update({
    where: { id },
    data: patch,
    select: postSelect,
  });
  if (patch.ownerId && patch.ownerId !== post.ownerId) {
    void notifyAssigned(actorId, [id]);
  }
  return toDTO(row);
}

export async function deleteCalendarPost(
  id: string,
  brandIds: number[],
): Promise<boolean> {
  const { count } = await prisma.calendarPost.deleteMany({
    where: { id, brandId: { in: brandIds } },
  });
  return count > 0;
}

/**
 * All-or-nothing import: rows with an ID update that post (it must be one of
 * the user's), rows without create one. Returns counts, or throws
 * PostAccessError listing the unknown IDs.
 */
export async function importCalendarPosts(
  actorId: string,
  posts: PostForm[],
  ctx: AccessContext,
): Promise<{ created: number; updated: number }> {
  for (const post of posts) checkAccess(post, ctx);
  const ids = posts.map((p) => p.id).filter(Boolean);
  const existing = await existingIds(ids, ctx.brandIds);
  const unknown = ids.filter((id) => !existing.has(id));
  if (unknown.length > 0) {
    throw new PostAccessError(
      `Unknown post ID(s): ${unknown.slice(0, 5).join(", ")}${unknown.length > 5 ? "…" : ""}. Clear the ID cell to create a new post.`,
    );
  }

  const assigned: string[] = [];
  let created = 0;
  await prisma.$transaction(
    async (tx) => {
      for (const post of posts) {
        const data = toData(post);
        let id = post.id;
        if (id) {
          await tx.calendarPost.update({ where: { id }, data });
        } else {
          ({ id } = await tx.calendarPost.create({
            data: { ...data, createdById: actorId },
            select: { id: true },
          }));
          created += 1;
        }
        if (data.ownerId && data.ownerId !== (existing.get(id) ?? null)) {
          assigned.push(id);
        }
      }
    },
    { timeout: 60_000 },
  );

  if (assigned.length > 0) void notifyAssigned(actorId, assigned);
  return { created, updated: posts.length - created };
}

// ---------------------------------------------------------------------------
// Emails (best effort: never throw, gated by CALENDAR_POST_EMAILS_ENABLED)

type EmailPost = {
  id: string;
  title: string;
  publishDate: Date;
  publishTime: string | null;
  channel: CalendarPostDTO["channel"];
  brand: { name: string };
};

const emailPostSelect = {
  id: true,
  title: true,
  publishDate: true,
  publishTime: true,
  channel: true,
  brand: { select: { name: true } },
} as const;

/** Pure: the email for one owner listing `posts`. Exported for tests. */
export function buildPostsEmail(
  heading: string,
  intro: string,
  posts: EmailPost[],
  appUrl: string | null,
): { subject: string; html: string; text: string } {
  const line = (p: EmailPost) =>
    `${fromDbDate(p.publishDate)}${p.publishTime ? ` ${p.publishTime}` : ""} · ${p.brand.name} · ${POST_CHANNEL_LABELS[p.channel]} · ${p.title}`;
  const link = (p: EmailPost) =>
    appUrl ? `${appUrl}/copywriter/calendar/posts/${p.id}` : null;

  const text = [
    intro,
    "",
    ...posts.map((p) => `- ${line(p)}${link(p) ? `\n  ${link(p)}` : ""}`),
  ].join("\n");
  const items = posts
    .map((p) => {
      const url = link(p);
      const label = escapeHtml(line(p));
      return `<li>${url ? `<a href="${escapeHtml(url)}">${label}</a>` : label}</li>`;
    })
    .join("");
  const html = `<div style="font-family:system-ui,sans-serif;font-size:14px;line-height:1.5;color:#111"><h1 style="font-size:18px">${escapeHtml(heading)}</h1><p>${escapeHtml(intro)}</p><ul>${items}</ul></div>`;
  return { subject: heading, html, text };
}

async function mailOwners(
  posts: (EmailPost & { owner: { email: string; name: string } | null })[],
  heading: string,
  intro: (name: string) => string,
): Promise<number> {
  const byOwner = new Map<string, typeof posts>();
  for (const post of posts) {
    if (!post.owner) continue;
    byOwner.set(post.owner.email, [
      ...(byOwner.get(post.owner.email) ?? []),
      post,
    ]);
  }
  let sent = 0;
  for (const [email, own] of byOwner) {
    try {
      await sendEmail({
        to: email,
        ...buildPostsEmail(
          heading,
          intro(own[0]!.owner!.name),
          own,
          getPublicBaseUrl(),
        ),
      });
      sent += 1;
    } catch (error) {
      console.error(`[calendar] post email to ${email} failed:`, error);
    }
  }
  return sent;
}

async function notifyAssigned(actorId: string, postIds: string[]) {
  try {
    if (!getCalendarPostEmailsEnv().CALENDAR_POST_EMAILS_ENABLED) return;
    const posts = await prisma.calendarPost.findMany({
      // Nobody needs an email about assigning a post to themselves.
      where: { id: { in: postIds }, ownerId: { not: actorId } },
      select: {
        ...emailPostSelect,
        owner: { select: { email: true, name: true } },
      },
      orderBy: { publishDate: "asc" },
    });
    await mailOwners(
      posts,
      "Social posts assigned to you",
      (name) => `Hi ${name}, these posts were assigned to you:`,
    );
  } catch (error) {
    console.error("[calendar] assignment email failed:", error);
  }
}

/** Cron: one email per owner listing tomorrow's posts that are not ready. */
export async function sendPostReminders(today: string): Promise<number> {
  const posts = await prisma.calendarPost.findMany({
    where: {
      publishDate: toDbDate(addDays(today, 1)),
      status: { in: [...NOT_READY_STATUSES] },
      ownerId: { not: null },
      brand: { active: true },
    },
    select: {
      ...emailPostSelect,
      owner: { select: { email: true, name: true } },
    },
    orderBy: [{ publishTime: "asc" }],
  });
  return mailOwners(
    posts,
    "Posts due tomorrow are not ready",
    (name) =>
      `Hi ${name}, these posts go out tomorrow and are not marked ready yet:`,
  );
}
