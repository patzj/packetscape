<script lang="ts" module>
  import type { LayerSpan } from "$lib/renderer/packet";

  /** One crossing of the wire. Trips run one after another. */
  export interface Trip {
    readonly key: string;
    readonly bytes: number;
    readonly direction: "right" | "left";
    readonly layers?: readonly LayerSpan[];
    readonly icon?: string;
    readonly label?: string;
  }
</script>

<script lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import StraightWire from "./StraightWire.svelte";
  import type { PacketView } from "./PipeNetwork.svelte";
  interface Props {
    trips: readonly Trip[];
    /** The trips play again from the start whenever this value changes. */
    trigger?: unknown;
    /** Milliseconds per crossing. */
    duration?: number;
    /** Keep the last trip's packet at the end of the wire once it arrives.
        Off when the receiving figure takes it on, such as into a buffer.
        With reduced motion the packet always rests there. */
    rest?: boolean;
  }

  let { trips, trigger, duration = 900, rest = true }: Props = $props();

  const reducedMotion = new MediaQuery(
    "(prefers-reduced-motion: reduce)",
    false,
  );

  // Presentation only: this clock moves packets and never feeds back into
  // what the bench computed.
  let elapsed = $state(Infinity);
  $effect(() => {
    void trigger;
    const count = trips.length;
    if (reducedMotion.current || count === 0) {
      elapsed = Infinity;
      return;
    }
    const start = performance.now();
    elapsed = 0;
    let frame = requestAnimationFrame(function tick(now) {
      elapsed = now - start;
      if (elapsed < count * duration) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  });

  // Only the trip under way is on the wire: a reply leaves once its call
  // has arrived, and the last trip rests where it ended.
  const packets = $derived.by((): PacketView[] => {
    const index = Math.min(
      trips.length - 1,
      Math.max(0, Math.floor(elapsed / duration)),
    );
    const trip = trips[index];
    if (!trip) return [];
    if (!rest && Number.isFinite(elapsed) && elapsed >= trips.length * duration)
      return [];
    const done = Math.min(
      1,
      Math.max(0, (elapsed - index * duration) / duration),
    );
    return [
      {
        key: trip.key,
        run: 0,
        at: trip.direction === "right" ? done : 1 - done,
        bytes: trip.bytes,
        layers: trip.layers,
        icon: trip.icon,
        label: trip.label,
      },
    ];
  });
</script>

<StraightWire {packets} />
