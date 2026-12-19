<script lang="ts">
  import { resolve } from "$app/paths";
  import type { ChapterInfo, SeriesInfo } from "$lib/chapters";

  interface Props {
    series: SeriesInfo;
    current: ChapterInfo;
  }

  let { series, current }: Props = $props();
  let menu: HTMLElement | undefined = $state();
  const id = $props.id();
</script>

<!-- The current chapter, as a button that opens the series' chapters. It is
     a native popover: Escape and clicking outside close it. -->
<button
  type="button"
  class="-ml-2 flex h-10 min-w-0 items-center gap-2 px-2 text-card hover:bg-soft"
  popovertarget={id}
  aria-label="Chapter {current.number}: {current.title}. Choose a chapter"
>
  <span class="truncate">{current.number}. {current.title}</span>
  <svg
    width="10"
    height="6"
    viewBox="0 0 5 3"
    class="flex-none fill-current"
    shape-rendering="crispEdges"
    aria-hidden="true"><path d="M0 0h5v1H4v1H3v1H2V2H1V1H0z" /></svg
  >
</button>
<!-- The popover element itself sets no display, so the browser's rule that
     hides a closed popover applies; the window frame is on the inner box. -->
<div
  bind:this={menu}
  {id}
  popover
  class="fixed inset-auto top-14 left-6 m-0 w-[28rem] max-w-[calc(100vw-48px)] border-0 bg-transparent p-0"
>
  <ol class="window py-2" aria-label="{series.title} chapters">
    {#each series.chapters as chapter (chapter.slug)}
      {@const here = chapter.slug === current.slug}
      <li>
        <a
          class="flex items-center gap-3 px-3 py-1 text-ink no-underline {here
            ? 'bg-gold-tint'
            : 'hover:bg-hi'}"
          href={resolve("/[series]/[chapter]", {
            series: series.slug,
            chapter: chapter.slug,
          })}
          aria-current={here ? "page" : undefined}
          onclick={() => menu?.hidePopover()}
        >
          <span class="tile pixel {here ? 'gold' : ''}">{chapter.number}</span>
          <span class="min-w-0 truncate">{chapter.title}</span>
        </a>
      </li>
    {/each}
  </ol>
</div>
