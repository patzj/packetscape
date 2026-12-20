<script lang="ts">
  import type { Snippet } from "svelte";
  import { asset } from "$app/paths";
  import {
    DOT_PACKET_SIZE,
    DOT_SIZE,
    DOT_STEP,
    dottedPaths,
  } from "$lib/renderer/dotted";
  import type { PipeRun } from "$lib/renderer/pipes";
  import {
    DOTTED_PARTS,
    PIXEL_SCALE,
    SPRITE_ROOT,
  } from "$lib/renderer/sprites";

  // Draws dotted routes inside a host, and what travels the selected one,
  // at the sprite scale. Presentation only: the caller decides progress.

  interface Props {
    cols: number;
    rows: number;
    routes: readonly PipeRun[];
    /** The route a packet travels, or -1 for none. */
    selected?: number;
    /** 0 to 1 along the selected route. */
    progress?: number;
    /** Travel from the route's last point to its first. */
    reverse?: boolean;
    /** Cars in the train; one is a single packet. */
    cars?: number;
    /** What each car shows, drawn centred in a packet-sized box; the
        dotted path's own packet when omitted. Receives the car's index,
        lead first. */
    rider?: Snippet<[number]>;
  }

  let {
    cols,
    rows,
    routes,
    selected = -1,
    progress = 0,
    reverse = false,
    cars = 1,
    rider,
  }: Props = $props();

  const frameFor = $derived(dottedPaths(routes));
  const frame = $derived(frameFor(selected, progress, reverse, cars));
  const BOX = DOT_PACKET_SIZE * PIXEL_SCALE;
  const url = (file: string) =>
    asset(`${SPRITE_ROOT}${file}` as Parameters<typeof asset>[0]);
</script>

<div
  class="relative flex-none"
  style:width="{cols * DOT_STEP * PIXEL_SCALE}px"
  style:height="{rows * DOT_STEP * PIXEL_SCALE}px"
  aria-hidden="true"
>
  {#each frame.dots as dot (`${dot.x},${dot.y}`)}
    <span
      class="sprite-part absolute"
      style:left="{(dot.x - DOT_SIZE / 2) * PIXEL_SCALE}px"
      style:top="{(dot.y - DOT_SIZE / 2) * PIXEL_SCALE}px"
      style:width="{DOT_SIZE * PIXEL_SCALE}px"
      style:height="{DOT_SIZE * PIXEL_SCALE}px"
      style:background-image="url({url(DOTTED_PARTS.dots[dot.state])})"
    ></span>
  {/each}
  {#each frame.cars as [x, y], index (index)}
    <span
      class="sprite-part absolute z-10 flex items-center justify-center"
      style:left="{(x - DOT_PACKET_SIZE / 2) * PIXEL_SCALE}px"
      style:top="{(y - DOT_PACKET_SIZE / 2) * PIXEL_SCALE}px"
      style:width="{BOX}px"
      style:height="{BOX}px"
      style:background-image={rider
        ? undefined
        : `url(${url(DOTTED_PARTS.packet)})`}
    >
      {#if rider}{@render rider(index)}{/if}
    </span>
  {/each}
</div>

<style>
  .sprite-part {
    background-size: 100% 100%;
    image-rendering: pixelated;
  }
</style>
