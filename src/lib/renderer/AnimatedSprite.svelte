<script lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import Sprite from "./Sprite.svelte";
  import { clipFrames, getSprite, type Clip } from "./sprites";

  interface Props {
    name: string;
    clip?: Clip;
    /** The clip plays from its start whenever this value changes. */
    trigger?: unknown;
    /** Milliseconds to wait after a trigger before the clip starts, so a
        figure can act after what reaches it. It idles while it waits. */
    delay?: number;
    label?: string;
    class?: string;
  }

  let {
    name,
    clip,
    trigger,
    delay = 0,
    label,
    class: className,
  }: Props = $props();

  const reducedMotion = new MediaQuery(
    "(prefers-reduced-motion: reduce)",
    false,
  );
  let time = $state(0);
  let running = $state(false);
  let waiting = $state(false);

  const total = $derived(
    clip
      ? clipFrames(getSprite(name), clip).reduce(
          (sum, frame) => sum + (frame.durationMs ?? 0),
          0,
        )
      : 0,
  );

  // Presentation only: the clock picks frames and never feeds back into
  // what the bench computed.
  $effect(() => {
    void trigger;
    const current = clip;
    const wait = delay;
    if (!current || reducedMotion.current || total === 0) {
      running = false;
      waiting = false;
      return;
    }
    const start = performance.now();
    running = true;
    waiting = wait > 0;
    time = 0;
    let frame = requestAnimationFrame(function tick(now) {
      waiting = now - start < wait;
      time = Math.max(0, now - start - wait);
      if (waiting || current.loop || time < total)
        frame = requestAnimationFrame(tick);
      else running = false;
    });
    return () => cancelAnimationFrame(frame);
  });
</script>

<Sprite
  {name}
  clip={waiting ? undefined : clip}
  {time}
  settled={!running}
  {label}
  class={className}
/>
