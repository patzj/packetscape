<script lang="ts">
  import { asset } from "$app/paths";
  import {
    frameAt,
    getSprite,
    settledFrame,
    SPRITE_ROOT,
    SPRITE_SIZES,
    type Clip,
    type SpriteSize,
  } from "./sprites";

  interface Props {
    name: string;
    clip?: Clip;
    /** Milliseconds into the clip. */
    time?: number;
    /** Show the clip's final frame instead of animating it. */
    settled?: boolean;
    label?: string;
    /** The sprite set's named size; standard unless a design rule says otherwise. */
    size?: SpriteSize;
    class?: string;
  }

  let {
    name,
    clip,
    time = 0,
    settled = false,
    label,
    size = "standard",
    class: className = "",
  }: Props = $props();

  const sprite = $derived(getSprite(name));
  const frame = $derived(
    settled ? settledFrame(sprite, clip) : frameAt(sprite, clip, time),
  );
  const factor = $derived(SPRITE_SIZES[size]);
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
