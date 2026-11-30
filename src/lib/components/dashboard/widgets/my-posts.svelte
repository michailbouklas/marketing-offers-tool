<script lang="ts">
  import type { MyPostsData } from "$lib/dashboard/widgets";
  import {
    POST_CHANNEL_LABELS,
    POST_STATUS_LABELS,
  } from "$lib/services/calendar/calendar-posts";

  let { data }: { data: MyPostsData } = $props();

  const fmt = (iso: string) =>
    new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    }).format(new Date(`${iso}T00:00:00Z`));
</script>

<ul class="divide-y text-sm">
  {#each data.items as post (post.id)}
    <li>
      <a
        href={`/copywriter/calendar/posts/${post.id}`}
        class="hover:bg-muted/50 flex items-center justify-between gap-3 rounded px-1 py-1.5"
      >
        <span class="min-w-0">
          <span class="block truncate">{post.title}</span>
          <span class="text-muted-foreground block text-xs">
            {post.brandName} · {POST_CHANNEL_LABELS[post.channel]} · {POST_STATUS_LABELS[
              post.status
            ]}
          </span>
        </span>
        <span
          class={[
            "shrink-0 text-xs",
            post.publishDate < data.today
              ? "text-destructive font-medium"
              : "text-muted-foreground",
          ]}
        >
          {post.publishDate < data.today ? "Overdue · " : ""}{fmt(
            post.publishDate,
          )}{post.publishTime ? ` ${post.publishTime}` : ""}
        </span>
      </a>
    </li>
  {/each}
</ul>
<a href={data.href} class="text-muted-foreground text-xs hover:underline"
  >Open the plan</a
>
