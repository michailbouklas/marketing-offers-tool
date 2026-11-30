<script lang="ts">
  import { zod4Client } from "sveltekit-superforms/adapters";
  import { superForm } from "sveltekit-superforms/client";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import { formatBrandLabel } from "$lib/services/brands";
  import {
    POST_CHANNEL_LABELS,
    POST_CHANNELS,
    POST_FORMAT_LABELS,
    POST_FORMATS,
    POST_PILLAR_LABELS,
    POST_PILLARS,
    POST_STATUS_LABELS,
    POST_STATUSES,
    postFormSchema,
  } from "$lib/services/calendar/calendar-posts";
  import type { PageData } from "./$types";

  let { data }: { data: PageData } = $props();

  // svelte-ignore state_referenced_locally
  const { form, errors, message, enhance, submitting } = superForm(data.form, {
    dataType: "json",
    validators: zod4Client(postFormSchema),
  });

  const owners = $derived(
    data.users.filter((u) => u.brandIds.includes($form.brandId)),
  );
  const backHref = $derived(
    `/copywriter/calendar?view=list&date=${$form.publishDate}`,
  );

  function confirmDelete(event: SubmitEvent) {
    if (!confirm("Delete this post? This cannot be undone.")) {
      event.preventDefault();
    }
  }
</script>

<svelte:head>
  <title>{data.isNew ? "New post" : $form.title} | Content calendar</title>
</svelte:head>

{#snippet fieldError(messages: string[] | undefined)}
  {#if messages?.length}
    <p class="text-destructive text-xs">{messages[0]}</p>
  {/if}
{/snippet}

<main class="mx-auto flex max-w-4xl flex-col gap-4 px-4 py-6 sm:px-6 lg:px-8">
  <div class="flex flex-wrap items-start justify-between gap-3">
    <div class="space-y-1">
      <h1 class="text-2xl font-semibold tracking-tight">
        {data.isNew ? "New post" : "Edit post"}
      </h1>
      {#if data.idea}
        <p class="text-muted-foreground text-sm">
          From idea
          <a
            class="underline underline-offset-4"
            href={`/copywriter/calendar/${data.idea.id}`}>{data.idea.title}</a
          >
        </p>
      {/if}
    </div>
    <Button href={backHref} variant="outline" size="sm">Back to plan</Button>
  </div>

  {#if $message}
    <p class="text-destructive text-sm" role="alert">{$message}</p>
  {/if}

  <form method="POST" action="?/save" use:enhance class="flex flex-col gap-4">
    <Card.Root>
      <Card.Header>
        <Card.Title>When and where</Card.Title>
      </Card.Header>
      <Card.Content class="grid gap-4 sm:grid-cols-3">
        <div class="space-y-1.5">
          <Label for="brand">Brand</Label>
          <NativeSelect.Root
            id="brand"
            class="w-full"
            bind:value={$form.brandId}
            onchange={() => {
              if (!owners.some((u) => u.id === $form.ownerId))
                $form.ownerId = "";
            }}
          >
            {#each data.brands as brand (brand.id)}
              <NativeSelect.Option value={brand.id}
                >{formatBrandLabel(brand)}</NativeSelect.Option
              >
            {/each}
          </NativeSelect.Root>
          {@render fieldError($errors.brandId)}
        </div>
        <div class="space-y-1.5">
          <Label for="publishDate">Publish date</Label>
          <Input id="publishDate" type="date" bind:value={$form.publishDate} />
          {@render fieldError($errors.publishDate)}
        </div>
        <div class="space-y-1.5">
          <Label for="publishTime">Time (optional)</Label>
          <Input id="publishTime" type="time" bind:value={$form.publishTime} />
          {@render fieldError($errors.publishTime)}
        </div>
        <div class="space-y-1.5">
          <Label for="channel">Channel</Label>
          <NativeSelect.Root
            id="channel"
            class="w-full"
            bind:value={$form.channel}
          >
            {#each POST_CHANNELS as value (value)}
              <NativeSelect.Option {value}
                >{POST_CHANNEL_LABELS[value]}</NativeSelect.Option
              >
            {/each}
          </NativeSelect.Root>
        </div>
        <div class="space-y-1.5">
          <Label for="format">Format</Label>
          <NativeSelect.Root
            id="format"
            class="w-full"
            bind:value={$form.format}
          >
            {#each POST_FORMATS as value (value)}
              <NativeSelect.Option {value}
                >{POST_FORMAT_LABELS[value]}</NativeSelect.Option
              >
            {/each}
          </NativeSelect.Root>
        </div>
        <div class="space-y-1.5">
          <Label for="pillar">Pillar</Label>
          <NativeSelect.Root
            id="pillar"
            class="w-full"
            bind:value={$form.pillar}
          >
            {#each POST_PILLARS as value (value)}
              <NativeSelect.Option {value}
                >{POST_PILLAR_LABELS[value]}</NativeSelect.Option
              >
            {/each}
          </NativeSelect.Root>
        </div>
      </Card.Content>
    </Card.Root>

    <Card.Root>
      <Card.Header>
        <Card.Title>Content</Card.Title>
      </Card.Header>
      <Card.Content class="grid gap-4 sm:grid-cols-2">
        <div class="space-y-1.5 sm:col-span-2">
          <Label for="title">Working title</Label>
          <Input id="title" bind:value={$form.title} maxlength={200} />
          {@render fieldError($errors.title)}
        </div>
        <div class="space-y-1.5">
          <Label for="status">Status</Label>
          <NativeSelect.Root
            id="status"
            class="w-full"
            bind:value={$form.status}
          >
            {#each POST_STATUSES as value (value)}
              <NativeSelect.Option {value}
                >{POST_STATUS_LABELS[value]}</NativeSelect.Option
              >
            {/each}
          </NativeSelect.Root>
        </div>
        <div class="space-y-1.5">
          <Label for="owner">Owner</Label>
          <NativeSelect.Root
            id="owner"
            class="w-full"
            bind:value={$form.ownerId}
          >
            <NativeSelect.Option value="">Unassigned</NativeSelect.Option>
            {#each owners as owner (owner.id)}
              <NativeSelect.Option value={owner.id}
                >{owner.name || owner.email}</NativeSelect.Option
              >
            {/each}
          </NativeSelect.Root>
        </div>
        <div class="space-y-1.5">
          <Label for="captionEl">Caption (Greek)</Label>
          <Textarea id="captionEl" rows={6} bind:value={$form.captionEl} />
        </div>
        <div class="space-y-1.5">
          <Label for="captionEn">Caption (English)</Label>
          <Textarea id="captionEn" rows={6} bind:value={$form.captionEn} />
        </div>
        <div class="space-y-1.5">
          <Label for="hashtags">Hashtags</Label>
          <Input
            id="hashtags"
            bind:value={$form.hashtags}
            placeholder="#pizza #friday"
          />
        </div>
        <div class="space-y-1.5">
          <Label for="assetUrl">Asset URL</Label>
          <Input
            id="assetUrl"
            type="url"
            bind:value={$form.assetUrl}
            placeholder="https://drive.google.com/…"
          />
          {@render fieldError($errors.assetUrl)}
        </div>
        <div class="space-y-1.5">
          <Label for="offerCode">Offer code (promo posts)</Label>
          <Input id="offerCode" bind:value={$form.offerCode} />
        </div>
        <div class="flex items-end gap-4">
          <div class="flex items-center gap-2 pb-2">
            <Checkbox
              id="paid"
              bind:checked={$form.paid}
              onCheckedChange={(checked) => {
                if (!checked) $form.budgetEur = null;
              }}
            />
            <Label for="paid">Paid boost</Label>
          </div>
          <div class="flex-1 space-y-1.5">
            <Label for="budgetEur">Budget (EUR)</Label>
            <Input
              id="budgetEur"
              type="number"
              min="0"
              step="0.01"
              disabled={!$form.paid}
              bind:value={$form.budgetEur}
            />
            {@render fieldError($errors.budgetEur)}
          </div>
        </div>
        <div class="space-y-1.5 sm:col-span-2">
          <Label for="notes">Notes</Label>
          <Textarea id="notes" rows={3} bind:value={$form.notes} />
        </div>
      </Card.Content>
    </Card.Root>

    <Card.Root>
      <Card.Header>
        <Card.Title>Results</Card.Title>
        <Card.Description>
          Fill in about 48 hours after posting, from the platform insights.
        </Card.Description>
      </Card.Header>
      <Card.Content class="grid gap-4 sm:grid-cols-4">
        <div class="space-y-1.5 sm:col-span-4">
          <Label for="postUrl">Post URL</Label>
          <Input id="postUrl" type="url" bind:value={$form.postUrl} />
          {@render fieldError($errors.postUrl)}
        </div>
        <div class="space-y-1.5">
          <Label for="reach">Reach</Label>
          <Input id="reach" type="number" min="0" bind:value={$form.reach} />
        </div>
        <div class="space-y-1.5">
          <Label for="engagements">Engagements</Label>
          <Input
            id="engagements"
            type="number"
            min="0"
            bind:value={$form.engagements}
          />
        </div>
        <div class="space-y-1.5">
          <Label for="clicks">Clicks</Label>
          <Input id="clicks" type="number" min="0" bind:value={$form.clicks} />
        </div>
      </Card.Content>
    </Card.Root>

    <div class="flex items-center justify-between gap-2">
      <Button type="submit" disabled={$submitting}>
        {$submitting ? "Saving…" : data.isNew ? "Create post" : "Save"}
      </Button>
    </div>
  </form>

  {#if !data.isNew}
    <form method="POST" action="?/delete" onsubmit={confirmDelete}>
      <Button type="submit" variant="destructive" size="sm">Delete post</Button>
    </form>
  {/if}
</main>
