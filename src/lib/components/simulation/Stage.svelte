<script lang="ts" module>
  /** The floor's height in screen pixels: a 128 px figure and its plate with
      32 px to spare, the XDR byte strip in its frame, and the simulator's
      seven rows of pipe cells. */
  export const FLOOR_HEIGHT = 224;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import Panel from "$lib/components/ui/Panel.svelte";
  import HostZone from "./HostZone.svelte";

  interface Props {
    meta?: string;
    /** A key to what the stage draws, at the right of the title bar. */
    legend?: Snippet;
    /** Controls above the floor, such as playback. */
    toolbar?: Snippet;
    /** Figures and what travels between them, left to right. */
    actors: Snippet;
    /** The figures on the machine at the far end of the network, drawn in
        its host zone at the floor's right. A wire in `actors` ends on the
        zone's edge. */
    host?: Snippet;
    /** The host zone's name for assistive technology. */
    hostLabel?: string;
    /** A sprite for the current outcome, such as an error, in a fixed slot. */
    signal?: Snippet;
    /** What just happened, in words: two lines at most. */
    status: Snippet;
    /** Classes for the window, such as its place in the bench grid. */
    class?: string;
  }

  let {
    meta,
    legend,
    toolbar,
    actors,
    host,
    hostLabel = "Server host",
    signal,
    status,
    class: className = "",
  }: Props = $props();
</script>

<!-- Every region here has a fixed height, so the stage keeps its size whatever
     happens on it (docs/design.md, rule 5). -->
<Panel
  title="Stage"
  {meta}
  actions={legend}
  class={className}
  bodyClass="flex flex-col"
>
  {#if toolbar}
    <div
      class="flex h-12 flex-none items-center gap-2 overflow-x-auto border-b-4 border-ink px-4"
    >
      {@render toolbar()}
    </div>
  {/if}
  <div
    class="floor flex-none overflow-x-auto"
    style:height="{FLOOR_HEIGHT}px"
    role="group"
    aria-label="Stage"
  >
    <!-- Figures spread evenly over the floor; a part that takes the free
         width, such as a wire or the network, fills it instead. With a
         host, the wire runs to the zone's edge, so that side has no
         padding. -->
    {#if host}
      <div class="flex h-full min-w-full">
        <div class="flex min-w-0 flex-1 items-center gap-6 pl-8">
          {@render actors()}
        </div>
        <HostZone label={hostLabel}>{@render host()}</HostZone>
      </div>
    {:else}
      <div
        class="flex h-full min-w-full items-center justify-evenly gap-6 px-8"
      >
        {@render actors()}
      </div>
    {/if}
  </div>
  <div
    class="flex h-16 flex-none items-center gap-4 border-t-4 border-ink px-4"
  >
    <!-- Two lines, no scroll bar: captions are written to fit, and the
         timeline and inspector carry the full detail. The strip is as tall
         as the 64 px signal sprite. -->
    <div class="h-12 min-w-0 flex-1 overflow-hidden" aria-live="polite">
      <div class="flex min-h-full flex-col justify-center">
        {@render status()}
      </div>
    </div>
    <!-- The signal's slot sits at the end, so captions start at the panel's
         edge and keep their place whether or not a signal shows. -->
    <div class="flex size-16 flex-none items-center justify-center">
      {#if signal}{@render signal()}{/if}
    </div>
  </div>
</Panel>
