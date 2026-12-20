<script lang="ts">
  import type { Snippet } from "svelte";
  import Panel from "$lib/components/ui/Panel.svelte";
  import HostZone from "./HostZone.svelte";

  interface Props {
    floorWidth?: number;
    title: string;
    meta?: string;
    /** A key to what the stage draws, at the right of the title bar. */
    legend?: Snippet;
    /** Controls below the floor, such as playback. */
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
    floorWidth = $bindable(0),
    title,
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

<Panel
  {title}
  {meta}
  actions={legend}
  class="illustration {className}"
  bodyClass="flex flex-col"
>
  <div
    bind:clientWidth={floorWidth}
    class="floor @container flex-none overflow-x-auto"
    role="group"
    aria-label={title}
  >
    {#if host}
      <div class="exchange">
        <div class="origin">
          {@render actors()}
        </div>
        <HostZone label={hostLabel}>{@render host()}</HostZone>
      </div>
    {:else}
      <div
        class="flex h-52 mx-auto w-max min-w-0 items-center gap-4 @min-[48rem]:gap-8 px-4"
      >
        {@render actors()}
      </div>
    {/if}
  </div>
  {#if toolbar}
    <div
      class="flex min-h-12 flex-none items-center gap-2 overflow-x-auto px-4 py-2"
    >
      {@render toolbar()}
    </div>
  {/if}
  <div
    class="flex flex-none items-center gap-4 bg-card-2 px-4 {toolbar
      ? 'min-h-16'
      : 'py-2'}"
  >
    <div class="min-w-0 flex-1 wrap-anywhere" aria-live="polite">
      <div class="flex flex-col justify-center">
        {@render status()}
      </div>
    </div>
    {#if signal}{@render signal()}{/if}
  </div>
</Panel>
