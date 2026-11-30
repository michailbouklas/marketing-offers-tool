<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import ChevronLeftIcon from "@lucide/svelte/icons/chevron-left";
  import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
  import SparklesIcon from "@lucide/svelte/icons/sparkles";
  import ThumbsUpIcon from "@lucide/svelte/icons/thumbs-up";
  import { toast } from "svelte-sonner";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as ButtonGroup from "$lib/components/ui/button-group/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import MultiSelectFilter from "$lib/components/sales/multi-select-filter.svelte";
  import { formatBrandLabel } from "$lib/services/brands";
  import {
    CALENDAR_CATEGORY_LABELS,
    addDays,
    addMonths,
    mondayOf,
    type CalendarIdeaDTO,
  } from "$lib/services/calendar/calendar";
  import type { PageData } from "./$types";

  let { data }: { data: PageData } = $props();

  const MONTH_CHIPS = 3;

  /** Brand ids shown on the calendar; empty = all. */
  let shownIds = $state<string[]>([]);
  let generating = $state(false);
  let dialogOpen = $state(false);
  /** Brands ticked in the Generate dialog. */
  let picked = $state<number[]>([]);

  const isShown = (id: number) =>
    shownIds.length === 0 || shownIds.includes(String(id));

  const brandById = $derived(new Map(data.brands.map((b) => [b.id, b])));
  const ideasByDay = $derived.by(() => {
    const map = new Map<string, CalendarIdeaDTO[]>();
    for (const idea of data.ideas) {
      if (!isShown(idea.brandId)) continue;
      map.set(idea.date, [...(map.get(idea.date) ?? []), idea]);
    }
    return map;
  });

  const isWeek = $derived(data.view === "week");
  const weekStart = $derived(mondayOf(data.date));
  const canGenerate = $derived(
    data.mayGenerate && isWeek && weekStart >= mondayOf(data.today),
  );
  const shownBrands = $derived(data.brands.filter((b) => isShown(b.id)));

  const utc = (iso: string) => new Date(`${iso}T00:00:00Z`);
  const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-GB", { ...opts, timeZone: "UTC" }).format(
      utc(iso),
    );

  const heading = $derived(
    isWeek
      ? `${fmt(data.days[0]!, { day: "numeric", month: "short" })} – ${fmt(data.days[6]!, { day: "numeric", month: "short", year: "numeric" })}`
      : fmt(data.date, { month: "long", year: "numeric" }),
  );

  function href(view: string, date?: string) {
    const params = new URLSearchParams({ view });
    if (date) params.set("date", date);
    return `/copywriter/calendar?${params}`;
  }

  const prevHref = $derived(
    href(data.view, isWeek ? addDays(data.date, -7) : addMonths(data.date, -1)),
  );
  const nextHref = $derived(
    href(data.view, isWeek ? addDays(data.date, 7) : addMonths(data.date, 1)),
  );

  function openGenerateDialog() {
    picked = data.brands.map((b) => b.id);
    dialogOpen = true;
  }

  function togglePicked(id: number) {
    picked = picked.includes(id)
      ? picked.filter((p) => p !== id)
      : [...picked, id];
  }

  async function generate() {
    const brandIds = [...picked];
    if (generating || brandIds.length === 0) return;
    dialogOpen = false;
    generating = true;
    const pending = toast.loading(
      "Researching ideas… this can take a minute per brand.",
    );
    try {
      const res = await fetch("/api/calendar/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ weekStart, brandIds }),
      });
      if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`);
      const body = (await res.json()) as {
        results: { brandId: number; status: string; error?: string }[];
      };
      const failed = body.results.filter((r) => r.status === "failed");
      const busy = body.results.filter((r) => r.status === "busy");
      for (const f of failed) {
        toast.error(
          `${brandById.get(f.brandId)?.name ?? f.brandId}: ${f.error ?? "failed"}`,
        );
      }
      if (busy.length) toast.info(`${busy.length} brand(s) already running.`);
      if (failed.length < body.results.length) toast.success("Ideas updated.");
      await invalidateAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      toast.dismiss(pending);
      generating = false;
    }
  }

  const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
</script>

<svelte:head>
  <title>Content calendar | Copywriter</title>
</svelte:head>

<main class="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 sm:px-6 lg:px-8">
  <div class="flex flex-wrap items-start justify-between gap-3">
    <div class="space-y-1">
      <h1 class="text-2xl font-semibold tracking-tight">Content calendar</h1>
      <p class="text-muted-foreground text-sm">
        Weekly post ideas per brand, researched by AI. Open an idea to generate
        Greek/English copy. Thumbs up the ones you like so future weeks lean
        that way.
      </p>
    </div>
    <Button href="/copywriter" variant="outline" size="sm">Copywriter</Button>
  </div>

  <div class="flex flex-wrap items-center justify-between gap-3">
    <div class="flex items-center gap-2">
      <Button
        href={prevHref}
        variant="outline"
        size="icon-sm"
        aria-label="Previous"
      >
        <ChevronLeftIcon />
      </Button>
      <Button href={href(data.view)} variant="outline" size="sm">Today</Button>
      <Button
        href={nextHref}
        variant="outline"
        size="icon-sm"
        aria-label="Next"
      >
        <ChevronRightIcon />
      </Button>
      <h2 class="ml-2 text-lg font-medium">{heading}</h2>
    </div>
    <div class="flex items-center gap-2">
      <ButtonGroup.Root aria-label="Calendar view">
        <Button
          href={href("week", data.date)}
          variant={isWeek ? "default" : "outline"}
          size="sm"
          aria-current={isWeek ? "page" : undefined}>Week</Button
        >
        <Button
          href={href("month", data.date)}
          variant={isWeek ? "outline" : "default"}
          size="sm"
          aria-current={isWeek ? undefined : "page"}>Month</Button
        >
      </ButtonGroup.Root>
      {#if canGenerate}
        <Button
          size="sm"
          onclick={openGenerateDialog}
          disabled={generating || data.brands.length === 0}
        >
          <SparklesIcon />
          {generating ? "Generating…" : "Generate ideas"}
        </Button>
      {/if}
    </div>
  </div>

  {#if data.brands.length === 0}
    <p class="text-muted-foreground text-sm">
      No active brands are assigned to your account.
    </p>
  {:else}
    <div class="flex flex-wrap items-end gap-4">
      <MultiSelectFilter
        label="Brands"
        noun="brands"
        searchable={data.brands.length > 8}
        options={data.brands.map((b) => ({
          value: String(b.id),
          label: formatBrandLabel(b),
        }))}
        selected={shownIds}
        onApply={(next) => (shownIds = next)}
      />
      <ul
        class="flex flex-wrap gap-x-4 gap-y-1 pb-2"
        aria-label="Brand colours"
      >
        {#each shownBrands as brand (brand.id)}
          <li class="flex items-center gap-1.5 text-sm">
            <span
              class="size-3 rounded-full"
              style:background-color={brand.color}
              aria-hidden="true"
            ></span>
            {formatBrandLabel(brand)}
          </li>
        {/each}
      </ul>
    </div>
  {/if}

  <Dialog.Root bind:open={dialogOpen}>
    <Dialog.Content class="sm:max-w-md">
      <Dialog.Header>
        <Dialog.Title>Generate ideas</Dialog.Title>
        <Dialog.Description>
          Which brands should get ideas for {heading}? Ideas nobody voted on or
          wrote copy from are replaced. This can take a minute per brand.
        </Dialog.Description>
      </Dialog.Header>
      <div class="flex items-center justify-between gap-2 border-b pb-2">
        <button
          type="button"
          class="text-sm font-medium underline-offset-4 hover:underline"
          onclick={() => (picked = data.brands.map((b) => b.id))}
        >
          Select all
        </button>
        <button
          type="button"
          class="text-muted-foreground hover:text-foreground text-sm font-medium underline-offset-4 hover:underline"
          onclick={() => (picked = [])}
        >
          Select none
        </button>
      </div>
      <div class="max-h-72 overflow-y-auto">
        {#each data.brands as brand (brand.id)}
          <button
            type="button"
            role="checkbox"
            aria-checked={picked.includes(brand.id)}
            class="hover:bg-accent/50 flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm"
            onclick={() => togglePicked(brand.id)}
          >
            <Checkbox
              checked={picked.includes(brand.id)}
              class="pointer-events-none"
              tabindex={-1}
              aria-hidden="true"
            />
            <span
              class="size-3 rounded-full"
              style:background-color={brand.color}
              aria-hidden="true"
            ></span>
            {formatBrandLabel(brand)}
          </button>
        {/each}
      </div>
      <Dialog.Footer class="items-center sm:justify-between">
        <p class="text-muted-foreground text-xs">
          {picked.length} / {data.brands.length} selected
        </p>
        <Button onclick={generate} disabled={picked.length === 0}>
          <SparklesIcon />
          Generate
        </Button>
      </Dialog.Footer>
    </Dialog.Content>
  </Dialog.Root>

  <div class="grid grid-cols-7 overflow-hidden rounded-lg border">
    {#each WEEKDAYS as wd (wd)}
      <div
        class="bg-muted/50 text-muted-foreground border-b px-2 py-1.5 text-xs font-medium"
      >
        {wd}
      </div>
    {/each}
    {#each data.days as day, i (day)}
      {@const ideas = ideasByDay.get(day) ?? []}
      {@const shown = isWeek ? ideas : ideas.slice(0, MONTH_CHIPS)}
      {@const outside = !isWeek && day.slice(0, 7) !== data.date.slice(0, 7)}
      <div
        class={[
          "flex flex-col gap-1 p-1.5",
          isWeek ? "min-h-64" : "min-h-28",
          i % 7 !== 6 && "border-r",
          i < data.days.length - 7 && "border-b",
          outside && "bg-muted/30",
        ]}
      >
        <div
          class={[
            "text-xs",
            day === data.today
              ? "bg-primary text-primary-foreground w-fit rounded px-1.5 font-semibold"
              : outside
                ? "text-muted-foreground/60"
                : "text-muted-foreground",
          ]}
        >
          {fmt(
            day,
            isWeek ? { day: "numeric", month: "short" } : { day: "numeric" },
          )}
        </div>
        {#each shown as idea (idea.id)}
          {@const brand = brandById.get(idea.brandId)}
          <a
            href={`/copywriter/calendar/${idea.id}`}
            class="hover:bg-accent block rounded border-l-4 px-1.5 py-1 text-xs leading-snug"
            style:border-left-color={brand?.color}
            style:background-color={`color-mix(in srgb, ${brand?.color} 12%, transparent)`}
            title={`${brand?.name}: ${idea.title} (${CALENDAR_CATEGORY_LABELS[idea.category]})`}
          >
            <span class={isWeek ? "line-clamp-3" : "line-clamp-1"}
              >{idea.title}</span
            >
            {#if isWeek}
              <span
                class="text-muted-foreground mt-0.5 flex items-center gap-1 text-[10px]"
              >
                {brand?.name} · {CALENDAR_CATEGORY_LABELS[idea.category]}
                {#if idea.score !== 0}
                  <span class="ml-auto flex items-center gap-0.5">
                    <ThumbsUpIcon class="size-3" />{idea.score}
                  </span>
                {/if}
              </span>
            {/if}
          </a>
        {/each}
        {#if ideas.length > shown.length}
          <a
            href={href("week", day)}
            class="text-muted-foreground text-xs hover:underline"
          >
            +{ideas.length - shown.length} more
          </a>
        {/if}
      </div>
    {/each}
  </div>

  {#if data.ideas.length === 0 && data.brands.length > 0}
    <p class="text-muted-foreground text-sm">
      {canGenerate
        ? 'No ideas yet for this week. Click "Generate ideas" to research some.'
        : isWeek && weekStart < mondayOf(data.today)
          ? "No ideas were generated for this week."
          : "No ideas in this period."}
    </p>
  {/if}
</main>
