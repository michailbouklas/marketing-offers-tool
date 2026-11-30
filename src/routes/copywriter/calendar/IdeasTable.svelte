<script lang="ts">
  import CalendarPlusIcon from "@lucide/svelte/icons/calendar-plus";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Table from "$lib/components/ui/table/index.js";
  import {
    CALENDAR_CATEGORY_LABELS,
    type CalendarBrand,
    type CalendarIdeaDTO,
  } from "$lib/services/calendar/calendar";

  let { ideas, brands }: { ideas: CalendarIdeaDTO[]; brands: CalendarBrand[] } =
    $props();

  const brandById = $derived(new Map(brands.map((b) => [b.id, b])));

  const fmtDate = (iso: string) =>
    new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    }).format(new Date(`${iso}T00:00:00Z`));
</script>

<h3 class="text-base font-medium">AI ideas not planned yet</h3>
<div class="overflow-x-auto rounded-lg border border-dashed">
  <Table.Root>
    <Table.Header>
      <Table.Row>
        <Table.Head>When</Table.Head>
        <Table.Head>Brand</Table.Head>
        <Table.Head>Category</Table.Head>
        <Table.Head>Idea</Table.Head>
        <Table.Head class="text-right">Score</Table.Head>
        <Table.Head><span class="sr-only">Actions</span></Table.Head>
      </Table.Row>
    </Table.Header>
    <Table.Body>
      {#each ideas as idea (idea.id)}
        {@const brand = brandById.get(idea.brandId)}
        <Table.Row>
          <Table.Cell class="whitespace-nowrap">{fmtDate(idea.date)}</Table.Cell
          >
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
          <Table.Cell class="whitespace-nowrap"
            >{CALENDAR_CATEGORY_LABELS[idea.category]}</Table.Cell
          >
          <Table.Cell class="max-w-80">
            <a
              href={`/copywriter/calendar/${idea.id}`}
              class="line-clamp-2 hover:underline">{idea.title}</a
            >
          </Table.Cell>
          <Table.Cell class="text-right tabular-nums">{idea.score}</Table.Cell>
          <Table.Cell class="text-right">
            <Button
              href={`/copywriter/calendar/posts/new?idea=${idea.id}`}
              variant="outline"
              size="sm"
            >
              <CalendarPlusIcon />
              Plan
            </Button>
          </Table.Cell>
        </Table.Row>
      {:else}
        <Table.Row>
          <Table.Cell
            colspan={6}
            class="text-muted-foreground py-6 text-center"
          >
            No unplanned AI ideas this week.
          </Table.Cell>
        </Table.Row>
      {/each}
    </Table.Body>
  </Table.Root>
</div>
