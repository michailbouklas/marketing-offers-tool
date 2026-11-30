<script lang="ts">
  import CalendarPlusIcon from "@lucide/svelte/icons/calendar-plus";
  import ThumbsDownIcon from "@lucide/svelte/icons/thumbs-down";
  import ThumbsUpIcon from "@lucide/svelte/icons/thumbs-up";
  import { toast } from "svelte-sonner";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import {
    CALENDAR_CATEGORY_LABELS,
    mondayOf,
  } from "$lib/services/calendar/calendar";
  import {
    POST_CHANNEL_LABELS,
    POST_STATUS_LABELS,
  } from "$lib/services/calendar/calendar-posts";
  import type { GeneratedCopyDTO } from "$lib/services/copywriter/copywriter";
  import {
    fetchBrandGuidelines,
    rateVariant,
    submitCopyGeneration,
  } from "$lib/services/copywriter/copywriter-client";
  import CopyComposer from "../../CopyComposer.svelte";
  import CopyResultCard from "../../CopyResultCard.svelte";
  import type { CopySubmitPayload } from "../../composer-types";
  import type { PageData } from "./$types";

  let { data }: { data: PageData } = $props();

  const idea = $derived(data.idea);
  // svelte-ignore state_referenced_locally
  let score = $state(data.idea.score);
  // svelte-ignore state_referenced_locally
  let myVote = $state(data.idea.myVote);
  // svelte-ignore state_referenced_locally
  let items = $state<GeneratedCopyDTO[]>(data.copies);
  let voting = $state(false);
  let busy = $state(false);
  let guidelines = $state<string | null>(null);

  const dateLabel = $derived(
    new Intl.DateTimeFormat("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${idea.date}T00:00:00Z`)),
  );

  // svelte-ignore state_referenced_locally
  const initialBrief = [
    `Post idea for ${new Date(`${data.idea.date}T00:00:00Z`).toDateString()}: ${data.idea.title}`,
    data.idea.summary,
    `Angle: ${data.idea.angle}`,
    data.idea.hashtags.length
      ? `Hashtags: ${data.idea.hashtags.map((h) => `#${h}`).join(" ")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  $effect(() => {
    const brandId = data.brand.id;
    fetchBrandGuidelines(brandId)
      .then((markdown) => (guidelines = markdown))
      .catch(() => (guidelines = ""));
  });

  async function vote(value: 1 | -1) {
    if (voting) return;
    const next = myVote === value ? 0 : value;
    voting = true;
    try {
      const res = await fetch(`/api/calendar/ideas/${idea.id}/vote`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ value: next }),
      });
      if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`);
      const body = (await res.json()) as { score: number; myVote: number };
      score = body.score;
      myVote = body.myVote;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      voting = false;
    }
  }

  async function handleSubmit(payload: CopySubmitPayload) {
    if (busy) return;
    busy = true;
    try {
      const { item } = await submitCopyGeneration({
        copyType: payload.copyType,
        channel: payload.channel,
        brief: payload.brief,
        tone: payload.tone.length > 0 ? payload.tone : undefined,
        variantCount: payload.variantCount,
        provider: "openai",
        brandId: data.brand.id,
        brandGuidelines: payload.brandGuidelines,
        calendarIdeaId: idea.id,
      });
      items = [item, ...items];
      if (item.status === "failed") {
        toast.error(item.errorMessage ?? "Copy generation failed");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      busy = false;
    }
  }

  async function handleFeedback(
    item: GeneratedCopyDTO,
    variantIndex: number,
    feedback: { rating?: number | null; picked?: boolean },
  ) {
    try {
      const { item: updated } = await rateVariant(
        item.id,
        variantIndex,
        feedback,
      );
      items = items.map((e) => (e.id === updated.id ? updated : e));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }
</script>

<svelte:head>
  <title>{idea.title} | Content calendar</title>
</svelte:head>

<main class="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
  <a
    class="text-muted-foreground text-sm hover:underline"
    href={`/copywriter/calendar?view=week&date=${mondayOf(idea.date)}`}
  >
    ← Back to the week
  </a>

  <Card.Root
    class="border-l-4"
    style={`border-left-color: ${data.brand.color}`}
  >
    <Card.Header>
      <div class="flex flex-wrap items-center gap-2 text-sm">
        <Badge style={`background-color: ${data.brand.color}; color: white`}
          >{data.brand.name}</Badge
        >
        <Badge variant="outline"
          >{CALENDAR_CATEGORY_LABELS[idea.category]}</Badge
        >
        <span class="text-muted-foreground">{dateLabel}</span>
      </div>
      <Card.Title class="text-2xl">{idea.title}</Card.Title>
      <Card.Description>{idea.summary}</Card.Description>
    </Card.Header>
    <Card.Content class="space-y-4 text-sm">
      <div>
        <p class="font-medium">Angle</p>
        <p class="text-muted-foreground">{idea.angle}</p>
      </div>
      {#if idea.hashtags.length}
        <div class="flex flex-wrap gap-1.5">
          {#each idea.hashtags as tag (tag)}
            <Badge variant="secondary">#{tag}</Badge>
          {/each}
        </div>
      {/if}
      {#if idea.sources.length}
        <div>
          <p class="font-medium">Sources</p>
          <ul class="list-disc pl-5">
            {#each idea.sources as source (source.url)}
              <li>
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-primary break-all hover:underline"
                  >{source.title || source.url}</a
                >
              </li>
            {/each}
          </ul>
        </div>
      {/if}
      <div class="flex items-center gap-2">
        <Button
          variant={myVote === 1 ? "default" : "outline"}
          size="sm"
          aria-pressed={myVote === 1}
          aria-label="Good idea"
          disabled={voting}
          onclick={() => vote(1)}
        >
          <ThumbsUpIcon />
        </Button>
        <Button
          variant={myVote === -1 ? "default" : "outline"}
          size="sm"
          aria-pressed={myVote === -1}
          aria-label="Not useful"
          disabled={voting}
          onclick={() => vote(-1)}
        >
          <ThumbsDownIcon />
        </Button>
        <span class="text-muted-foreground text-xs">
          Net score {score}. Votes steer which kinds of ideas this brand gets
          next.
        </span>
      </div>
      <div class="flex flex-wrap items-center gap-2 border-t pt-4">
        <Button
          href={`/copywriter/calendar/posts/new?idea=${idea.id}`}
          size="sm"
        >
          <CalendarPlusIcon />
          Plan as post
        </Button>
        {#each data.posts as post (post.id)}
          <a
            href={`/copywriter/calendar/posts/${post.id}`}
            class="text-primary text-xs hover:underline"
          >
            {POST_CHANNEL_LABELS[post.channel]} · {POST_STATUS_LABELS[
              post.status
            ]}
          </a>
        {/each}
      </div>
    </Card.Content>
  </Card.Root>

  <section class="space-y-3">
    <h2 class="text-lg font-semibold">Generate copy</h2>
    <CopyComposer
      {busy}
      brandSelected
      brandGuidelines={guidelines}
      offers={[]}
      initialCopyType="social_caption"
      {initialBrief}
      onSubmit={handleSubmit}
    />
  </section>

  {#if items.length}
    <section class="grid gap-4">
      {#each items as item (item.id)}
        <CopyResultCard
          {item}
          onFeedback={(variantIndex, feedback) =>
            handleFeedback(item, variantIndex, feedback)}
        />
      {/each}
    </section>
  {/if}
</main>
