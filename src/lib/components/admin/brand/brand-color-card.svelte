<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import { toast } from "svelte-sonner";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Label } from "$lib/components/ui/label/index.js";

  interface Props {
    brandId: number;
    /** Stored colour, or null when the palette default is used. */
    color: string | null;
    /** What the calendar shows right now (stored or palette default). */
    effectiveColor: string;
  }

  let { brandId, color, effectiveColor }: Props = $props();

  // svelte-ignore state_referenced_locally
  let value = $state(effectiveColor);
  let saving = $state(false);

  $effect(() => {
    value = effectiveColor;
  });

  async function save(next: string | null) {
    if (saving) return;
    saving = true;
    try {
      const res = await fetch(`/api/admin/brands/${brandId}/color`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ color: next }),
      });
      if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`);
      toast.success(next ? "Brand colour saved." : "Brand colour reset.");
      await invalidateAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      saving = false;
    }
  }
</script>

<Card.Root>
  <Card.Header>
    <Card.Title>Brand colour</Card.Title>
    <Card.Description>
      Colour of this brand's ideas on the content calendar.
      {color ? "" : "Currently an automatic default."}
    </Card.Description>
  </Card.Header>
  <Card.Content class="flex flex-wrap items-end gap-3">
    <div class="grid gap-2">
      <Label for="brand-color">Colour</Label>
      <input
        id="brand-color"
        type="color"
        class="h-9 w-16 cursor-pointer rounded border"
        bind:value
      />
    </div>
    <Button onclick={() => save(value)} disabled={saving}>
      {saving ? "Saving…" : "Save colour"}
    </Button>
    {#if color}
      <Button variant="outline" onclick={() => save(null)} disabled={saving}>
        Reset to default
      </Button>
    {/if}
  </Card.Content>
</Card.Root>
