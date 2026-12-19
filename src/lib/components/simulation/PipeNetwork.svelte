<script lang="ts" module>
  import type { LayerSpan } from "$lib/renderer/packet";

  /** A packet on the pipes: which run it travels and how far along it is. */
  export interface PacketView {
    readonly key: string;
    /** Index of the run in `runs`. */
    readonly run: number;
    /** 0 at the run's first point, 1 at its last. */
    readonly at: number;
    readonly bytes: number;
    /** What the packet carries, drawn as bands inside it. */
    readonly layers?: readonly LayerSpan[];
    /** Procedure icon sprite shown beside the label, if one exists. */
    readonly icon?: string;
    readonly label?: string;
  }
</script>

<script lang="ts">
  import { asset } from "$app/paths";
  import MessageSprite from "$lib/renderer/MessageSprite.svelte";
  import Sprite from "$lib/renderer/Sprite.svelte";
  import {
    layoutPipes,
    pointAlong,
    runLength,
    type PipeRun,
  } from "$lib/renderer/pipes";
  import {
    packetWidth,
    PIPE_PARTS,
    PIXEL_SCALE,
    SPRITE_ROOT,
  } from "$lib/renderer/sprites";

  interface Props {
    cols: number;
    rows: number;
    runs: readonly PipeRun[];
    packets?: readonly PacketView[];
  }

  let { cols, rows, runs, packets = [] }: Props = $props();

  /** One grid cell on screen: a pipe tile at the sprite scale. */
  const CELL = PIPE_PARTS.size * PIXEL_SCALE;

  const cells = $derived(layoutPipes(runs));

  const tile = (mask: number) =>
    asset(
      `${SPRITE_ROOT}${PIPE_PARTS.tiles[String(mask)]}` as Parameters<
        typeof asset
      >[0],
    );

  /**
   * Screen position of a packet: its centre follows the pipe, kept half a
   * packet from each end so it never overhangs the caps. Whole sprite
   * pixels only, so it stays on the pixel grid while it moves.
   */
  function place(packet: PacketView) {
    const run = runs[packet.run]!;
    const width = packetWidth(packet.bytes) * PIXEL_SCALE;
    const length = runLength(run);
    const half = Math.min(length / 2, width / CELL / 2 - 0.5);
    const along =
      length > 0 ? (half + packet.at * (length - 2 * half)) / length : 0;
    const [x, y] = pointAlong(run, along);
    const snap = (value: number) =>
      Math.round(value / PIXEL_SCALE) * PIXEL_SCALE;
    return {
      left: snap((x + 0.5) * CELL - width / 2),
      top: snap(y * CELL),
    };
  }
</script>

<div
  class="relative flex-none"
  style:width="{cols * CELL}px"
  style:height="{rows * CELL}px"
>
  {#each cells as cell (`${cell.x},${cell.y}`)}
    <span
      class="pipe absolute"
      style:left="{cell.x * CELL}px"
      style:top="{cell.y * CELL}px"
      style:width="{CELL}px"
      style:height="{CELL}px"
      style:background-image="url({tile(cell.mask)})"
      aria-hidden="true"
    ></span>
  {/each}
  {#each packets as packet (packet.key)}
    {@const at = place(packet)}
    {#if packet.label || packet.icon}
      <!-- Only the spacer can shrink, keeping the caption inside the
           network when the packet approaches the receiving host. -->
      <div
        class="absolute inset-x-1 z-10 flex -translate-y-full pb-1"
        style:top="{at.top}px"
      >
        <span style:width="{Math.max(0, at.left - 4)}px"></span>
        <span class="flex flex-none items-end gap-1">
          {#if packet.icon}<Sprite name={packet.icon} />{/if}
          {#if packet.label}<span class="plate">{packet.label}</span>{/if}
        </span>
      </div>
    {/if}
    <div class="absolute z-10" style:left="{at.left}px" style:top="{at.top}px">
      <MessageSprite bytes={packet.bytes} layers={packet.layers} />
    </div>
  {/each}
</div>

<style>
  .pipe {
    background-size: 100% 100%;
    image-rendering: pixelated;
  }
</style>
