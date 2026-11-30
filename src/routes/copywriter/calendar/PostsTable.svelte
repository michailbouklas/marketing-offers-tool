<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import { toast } from "svelte-sonner";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import * as Table from "$lib/components/ui/table/index.js";
  import type { CalendarBrand } from "$lib/services/calendar/calendar";
  import {
    POST_CHANNEL_LABELS,
    POST_FORMAT_LABELS,
    POST_PILLAR_LABELS,
    POST_PILLARS,
    POST_STATUS_LABELS,
    POST_STATUSES,
    type CalendarPostDTO,
    type CalendarUser,
    type PostStatus,
  } from "$lib/services/calendar/calendar-posts";

  let {
    posts,
    brands,
    users,
    today,
  }: {
    posts: CalendarPostDTO[];
    brands: CalendarBrand[];
    users: CalendarUser[];
    today: string;
  } = $props();

  const brandById = $derived(new Map(brands.map((b) => [b.id, b])));
  /** Ids with a PATCH in flight, so their selects are disabled. */
  let saving = $state<string[]>([]);

  const mix = $derived.by(() => {
    const live = posts.filter((p) => p.status !== "cancelled");
    return POST_PILLARS.map((pillar) => {
      const count = live.filter((p) => p.pillar === pillar).length;
      return {
        pillar,
        count,
        share: live.length ? Math.round((count / live.length) * 100) : 0,
      };
    }).filter((m) => m.count > 0);
  });

  const fmtDate = (iso: string) =>
    new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    }).format(new Date(`${iso}T00:00:00Z`));

  const overdue = (p: CalendarPostDTO) =>
    p.publishDate < today && p.status !== "posted" && p.status !== "cancelled";

  async function patch(
    post: CalendarPostDTO,
    body: { status?: PostStatus; ownerId?: string | null },
  ) {
    saving = [...saving, post.id];
    try {
      const res = await fetch(`/api/calendar/posts/${post.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`);
      await invalidateAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      // Puts the select back to the stored value.
      await invalidateAll();
    } finally {
      saving = saving.filter((id) => id !== post.id);
    }
  }
</script>

{#if mix.length > 0}
  <p class="text-muted-foreground text-sm">
    Content mix:
    {#each mix as m, i (m.pillar)}
      <span class="text-foreground font-medium"
        >{POST_PILLAR_LABELS[m.pillar]} {m.share}%</span
      >{i < mix.length - 1 ? " · " : ""}
    {/each}
  </p>
{/if}

<div class="overflow-x-auto rounded-lg border">
  <Table.Root>
    <Table.Header>
      <Table.Row>
        <Table.Head>When</Table.Head>
        <Table.Head>Brand</Table.Head>
        <Table.Head>Channel</Table.Head>
        <Table.Head>Title</Table.Head>
        <Table.Head>Pillar</Table.Head>
        <Table.Head>Owner</Table.Head>
        <Table.Head>Status</Table.Head>
        <Table.Head class="text-right">Reach</Table.Head>
      </Table.Row>
    </Table.Header>
    <Table.Body>
      {#each posts as post (post.id)}
        {@const brand = brandById.get(post.brandId)}
        {@const owners = users.filter((u) => u.brandIds.includes(post.brandId))}
        <Table.Row>
          <Table.Cell class="whitespace-nowrap">
            <span class={overdue(post) ? "text-destructive font-medium" : ""}
              >{fmtDate(post.publishDate)}</span
            >
            {#if post.publishTime}
              <span class="text-muted-foreground"> {post.publishTime}</span>
            {/if}
          </Table.Cell>
          <Table.Cell class="whitespace-nowrap">
            <span class="inline-flex items-center gap-1.5">
              <span
                class="size-2.5 rounded-full"
                style:background-color={brand?.color}
                aria-hidden="true"
              ></span>
              {brand?.name}
            </span>
          </Table.Cell>
          <Table.Cell class="whitespace-nowrap">
            {POST_CHANNEL_LABELS[post.channel]}
            <span class="text-muted-foreground"
              >· {POST_FORMAT_LABELS[post.format]}</span
            >
          </Table.Cell>
          <Table.Cell class="max-w-72">
            <a
              href={`/copywriter/calendar/posts/${post.id}`}
              class="line-clamp-2 font-medium hover:underline">{post.title}</a
            >
          </Table.Cell>
          <Table.Cell class="whitespace-nowrap"
            >{POST_PILLAR_LABELS[post.pillar]}</Table.Cell
          >
          <Table.Cell>
            <NativeSelect.Root
              size="sm"
              aria-label={`Owner of ${post.title}`}
              value={post.ownerId ?? ""}
              disabled={saving.includes(post.id)}
              onchange={(e) =>
                patch(post, {
                  ownerId: e.currentTarget.value || null,
                })}
            >
              <NativeSelect.Option value="">Unassigned</NativeSelect.Option>
              {#each owners as owner (owner.id)}
                <NativeSelect.Option value={owner.id}
                  >{owner.name || owner.email}</NativeSelect.Option
                >
              {/each}
            </NativeSelect.Root>
          </Table.Cell>
          <Table.Cell>
            <NativeSelect.Root
              size="sm"
              aria-label={`Status of ${post.title}`}
              value={post.status}
              disabled={saving.includes(post.id)}
              onchange={(e) =>
                patch(post, {
                  status: e.currentTarget.value as PostStatus,
                })}
            >
              {#each POST_STATUSES as value (value)}
                <NativeSelect.Option {value}
                  >{POST_STATUS_LABELS[value]}</NativeSelect.Option
                >
              {/each}
            </NativeSelect.Root>
          </Table.Cell>
          <Table.Cell class="text-right tabular-nums"
            >{post.reach?.toLocaleString("en-GB") ?? "–"}</Table.Cell
          >
        </Table.Row>
      {:else}
        <Table.Row>
          <Table.Cell
            colspan={8}
            class="text-muted-foreground py-6 text-center"
          >
            No posts planned this week yet. Plan one of the AI ideas below, add
            a post, or import a sheet.
          </Table.Cell>
        </Table.Row>
      {/each}
    </Table.Body>
  </Table.Root>
</div>
