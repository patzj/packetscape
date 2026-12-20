<script lang="ts">
  import type { Snippet } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import type { PipeRun } from "$lib/renderer/pipes";
  import DottedPath from "./DottedPath.svelte";

  // A hand-off inside a host: a short dotted path between two figures,
  // never pipe, since it does not cross the network. After a trigger, a
  // packet or a train runs along it, left to right, and is taken in by the
  // figure at the far end. Its grid matches a `Wire` (two rows, the route on the
  // second), so the two read as one path.

  interface Props {
    /** False when there is nothing to hand on. */
    enabled?: boolean;
    /** The packet sets off again whenever this value changes. */
    trigger?: unknown;
    /** Milliseconds to wait after a trigger, such as for the wire trip. */
    delay?: number;
    /** Milliseconds the packet takes to cross. */
    duration?: number;
    /** Cars in the train; one is a single packet. */
    cars?: number;
    /** What each car shows; the dotted path's packet when omitted. */
    rider?: Snippet<[number]>;
    /** Classes for placement, such as margins that reach the figures. */
    class?: string;
  }

  let {
    enabled = true,
    trigger,
    delay = 0,
    duration = 450,
    cars = 1,
    rider,
    class: className = "",
  }: Props = $props();

  const COLS = 4;
  const ROWS = 2;
  const ROUTES: PipeRun[] = [
    [
      [0, 1],
      [COLS - 1, 1],
    ],
  ];
  const reducedMotion = new MediaQuery(
    "(prefers-reduced-motion: reduce)",
    false,
  );

  // Presentation only: this clock moves the packet and never feeds back
  // into what the bench computed. Undefined while nothing is on the path.
  let position = $state<number | undefined>(undefined);
  $effect(() => {
    void trigger;
    const wait = delay;
    const span = duration;
    if (reducedMotion.current || !enabled) {
      position = undefined;
      return;
    }
    const start = performance.now();
    position = undefined;
    let frame = requestAnimationFrame(function tick(now) {
      const t = (now - start - wait) / span;
      position = t < 0 || t >= 1 ? undefined : t;
      if (t < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  });
</script>

<div class="flex-none {className}">
  <DottedPath
    cols={COLS}
    rows={ROWS}
    routes={ROUTES}
    selected={position === undefined ? -1 : 0}
    progress={position ?? 0}
    {cars}
    {rider}
  />
</div>
