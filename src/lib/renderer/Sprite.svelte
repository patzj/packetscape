<script lang="ts">
  import { asset } from "$app/paths";
  import {
    frameAt,
    getSprite,
    settledFrame,
    PIXEL_SCALE,
    SPRITE_ROOT,
    type Clip,
  } from "./sprites";

  interface Props {
    name: string;
    clip?: Clip;
    /** Milliseconds into the clip. */
    time?: number;
    /** Show the clip's final frame instead of animating it. */
    settled?: boolean;
    label?: string;
    class?: string;
  }

  let {
    name,
    clip,
    time = 0,
    settled = false,
    label,
    class: className = "",
  }: Props = $props();

  const sprite = $derived(getSprite(name));
  const frame = $derived(
    settled ? settledFrame(sprite, clip) : frameAt(sprite, clip, time),
  );
  const factor = PIXEL_SCALE;
  const url = $derived(
    asset(`${SPRITE_ROOT}${frame.sheet}` as Parameters<typeof asset>[0]),
  );
</script>

<div
  class="sprite {className}"
  role={label ? "img" : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : "true"}
  style:width="{frame.width * factor}px"
  style:height="{frame.height * factor}px"
  style:background-image="url({url})"
  style:background-position="{-frame.x * factor}px {-frame.y * factor}px"
  style:background-size="{frame.sheetWidth * factor}px {frame.sheetHeight *
    factor}px"
></div>

<style>
  .sprite {
    flex: none;
    background-repeat: no-repeat;
    image-rendering: pixelated;
  }
</style>
