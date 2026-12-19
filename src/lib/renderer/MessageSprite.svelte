<script lang="ts" module>
  import type { PacketLayer } from "./packet";

  /** Fill ramps for each layer: the byte sprites' and folder's own colours. */
  export const LAYER_COLORS: Readonly<
    Record<PacketLayer, { base: string; hi: string; sh: string }>
  > = {
    framing: {
      base: "var(--color-gold)",
      hi: "var(--color-gold-hi)",
      sh: "var(--color-gold-sh)",
    },
    header: {
      base: "var(--color-blue)",
      hi: "var(--color-blue-hi)",
      sh: "var(--color-blue-sh)",
    },
    auth: {
      base: "var(--color-vio)",
      hi: "var(--color-vio-hi)",
      sh: "var(--color-vio-sh)",
    },
    payload: {
      base: "var(--color-green)",
      hi: "var(--color-green-hi)",
      sh: "var(--color-green-sh)",
    },
  };
</script>

<script lang="ts">
  import { asset } from "$app/paths";
  import { layoutBands, type LayerSpan } from "./packet";
  import {
    MESSAGE_HEIGHT,
    MESSAGE_PARTS,
    packetWidth,
    PIXEL_SCALE as scale,
    SPRITE_ROOT,
  } from "./sprites";

  interface Props {
    /** Encoded size, which sets the packet's width. */
    bytes: number;
    /** What the packet carries, in wire order; drawn as bands in its body. */
    layers?: readonly LayerSpan[];
  }

  let { bytes, layers = [] }: Props = $props();

  // A packet is composed from the sprite set's parts: a left cap, the body
  // cell repeated and cut to fit, and a right cap.
  const [leftWidth, cellWidth, rightWidth] = MESSAGE_PARTS.widths;
  /** The body's flat band, in sprite pixels: below its highlight rows and
      above its shade rows (rows 4 to 11 of the 16-pixel cell). */
  const BAND_TOP = 4;
  const BAND_HEIGHT = 8;
  const width = $derived(packetWidth(bytes));
  const bands = $derived(layoutBands(layers, width));
  const url = (file: string) =>
    asset(`${SPRITE_ROOT}${file}` as Parameters<typeof asset>[0]);
</script>

<div
  class="message"
  style:height="{MESSAGE_HEIGHT * scale}px"
  aria-hidden="true"
>
  <span
    class="part"
    style:width="{leftWidth * scale}px"
    style:background-image="url({url(MESSAGE_PARTS.left)})"
    style:background-size="{leftWidth * scale}px 100%"
  ></span>
  <span
    class="part"
    style:width="{(width - leftWidth - rightWidth) * scale}px"
    style:background-image="url({url(MESSAGE_PARTS.repeat)})"
    style:background-size="{cellWidth * scale}px 100%"
  ></span>
  <span
    class="part"
    style:width="{rightWidth * scale}px"
    style:background-image="url({url(MESSAGE_PARTS.right)})"
    style:background-size="{rightWidth * scale}px 100%"
  ></span>
  {#each bands as band (band.x)}
    {@const color = LAYER_COLORS[band.layer]}
    <span
      class="band"
      style:left="{(leftWidth + band.x) * scale}px"
      style:top="{BAND_TOP * scale}px"
      style:width="{band.width * scale}px"
      style:height="{BAND_HEIGHT * scale}px"
      style:background={color.base}
      style:box-shadow="inset 0 {scale}px 0 0 {color.hi}, inset 0 -{scale}px 0 0 {color.sh}"
    ></span>
  {/each}
</div>

<style>
  .message {
    position: relative;
    display: flex;
    flex: none;
  }
  .part {
    flex: none;
    height: 100%;
    background-repeat: repeat-x;
    image-rendering: pixelated;
  }
  .band {
    position: absolute;
  }
</style>
