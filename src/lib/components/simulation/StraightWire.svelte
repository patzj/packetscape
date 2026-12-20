<script lang="ts">
  import { PIPE_PARTS, PIXEL_SCALE } from "$lib/renderer/sprites";
  import PipeNetwork, { type PacketView } from "./PipeNetwork.svelte";

  let { packets }: { packets: readonly PacketView[] } = $props();
  const CELL = PIPE_PARTS.size * PIXEL_SCALE;
  let width = $state(0);
  const cols = $derived(Math.max(4, Math.floor(width / CELL)));
  const runs = $derived([
    [
      [0, 1],
      [cols - 1, 1],
    ] as const,
  ]);
</script>

<div class="wire relative flex-none" bind:clientWidth={width}>
  <span class="absolute inset-x-0 -top-8 text-center text-mute">Network</span>
  <PipeNetwork {cols} rows={2} {runs} {packets} />
</div>
