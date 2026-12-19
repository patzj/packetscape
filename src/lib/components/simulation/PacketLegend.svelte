<script lang="ts">
  import { LAYER_COLORS } from "$lib/renderer/MessageSprite.svelte";
  import { LAYER_LABELS, type PacketLayer } from "$lib/renderer/packet";

  interface Props {
    layers?: readonly PacketLayer[];
    /** Names to use instead of the usual ones, such as for a stream. */
    labels?: Partial<Record<PacketLayer, string>>;
  }

  let {
    layers = ["framing", "header", "auth", "payload"],
    labels = {},
  }: Props = $props();
</script>

<!-- What the colours inside a packet mean. It sits in a window's ink title
     bar, so its text and swatch outlines are light. -->
<ul class="flex items-center gap-4 text-line" aria-label="Packet colours">
  {#each layers as layer (layer)}
    <li class="flex items-center gap-2 whitespace-nowrap">
      <span
        class="size-4 flex-none border-2 border-card"
        style:background={LAYER_COLORS[layer].base}
      ></span>
      {labels[layer] ?? LAYER_LABELS[layer]}
    </li>
  {/each}
</ul>
