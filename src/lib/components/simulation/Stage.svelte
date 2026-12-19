<script lang="ts">
  import type { Snippet } from "svelte";
  import Panel from "$lib/components/ui/Panel.svelte";

  interface Props {
    meta?: string;
    /** A key to what the stage draws, at the right of the title bar. */
    legend?: Snippet;
    /** Controls above the floor, such as playback. */
    toolbar?: Snippet;
    /** Figures and what travels between them, left to right. */
    actors: Snippet;
    /** A sprite for the current outcome, such as an error, in a fixed slot. */
    signal?: Snippet;
    /** What just happened, in words. */
    status: Snippet;
  }

  let { meta, legend, toolbar, actors, signal, status }: Props = $props();
</script>

<!-- Every region here has a fixed height, so the stage keeps its size whatever
     happens on it (docs/design.md, rule 5). -->
<Panel title="Stage" {meta} actions={legend} bodyClass="flex flex-col">
  {#if toolbar}
    <div
      class="flex h-16 flex-none items-center gap-2 overflow-x-auto border-b-4 border-ink px-4"
    >
      {@render toolbar()}
    </div>
  {/if}
  <div
    class="floor h-72 flex-none overflow-x-auto"
    role="group"
    aria-label="Stage"
  >
    <!-- Figures spread evenly over the floor; a part that takes the free
         width, such as a wire or the network, fills it instead. -->
    <div class="flex h-full min-w-full items-center justify-evenly gap-6 px-8">
      {@render actors()}
    </div>
  </div>
  <div
    class="flex h-20 flex-none items-center gap-4 border-t-4 border-ink px-4"
  >
    <!-- Three lines, no scroll bar: captions are written to fit, and the
         timeline and inspector carry the full detail. -->
    <div class="h-[72px] min-w-0 flex-1 overflow-hidden" aria-live="polite">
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
