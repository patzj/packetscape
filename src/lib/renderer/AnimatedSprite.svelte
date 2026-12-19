<script lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import Sprite from "./Sprite.svelte";
  import { clipFrames, getSprite, type Clip } from "./sprites";

  interface Props {
    name: string;
    clip?: Clip;
    /** The clip plays from its start whenever this value changes. */
    trigger?: unknown;
    label?: string;
    class?: string;
  }

  let { name, clip, trigger, label, class: className }: Props = $props();

  const reducedMotion = new MediaQuery(
    "(prefers-reduced-motion: reduce)",
    false,
  );
  let time = $state(0);
  let running = $state(false);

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
    if (!current || reducedMotion.current || total === 0) {
      running = false;
      return;
    }
    const start = performance.now();
    running = true;
    time = 0;
    let frame = requestAnimationFrame(function tick(now) {
      time = now - start;
      if (current.loop || time < total) frame = requestAnimationFrame(tick);
      else running = false;
    });
    return () => cancelAnimationFrame(frame);
  });
</script>

<Sprite {name} {clip} {time} settled={!running} {label} class={className} />
