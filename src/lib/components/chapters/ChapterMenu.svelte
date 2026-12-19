<script lang="ts">
  import { resolve } from "$app/paths";
  import type { ChapterInfo, SeriesInfo } from "$lib/chapters";

  interface Props {
    series: SeriesInfo;
    current: ChapterInfo;
  }

  let { series, current }: Props = $props();
  let menu: HTMLElement | undefined = $state();
  let button: HTMLButtonElement | undefined = $state();
  const id = $props.id();

  /** The menu's width (w-[28rem]) and its least distance from the window's
      edges (the header's px-4). */
  const MENU_WIDTH = 448;
  const EDGE = 16;
  let left = $state(EDGE);

  /** Lines the menu up under the button as it opens, kept inside the window.
      It runs before the menu shows, so it never appears in the old place. */
  function place(event: ToggleEvent) {
    if (event.newState !== "open" || !button) return;
    const width = Math.min(MENU_WIDTH, window.innerWidth - 2 * EDGE);
    const right = window.innerWidth - EDGE - width;
    left = Math.max(EDGE, Math.min(button.getBoundingClientRect().left, right));
  }
</script>

<!-- The current chapter, as a button that opens the series' chapters. It is
     a native popover: Escape and clicking outside close it. -->
<button
  bind:this={button}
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
  class="fixed inset-auto top-12 m-0 w-[28rem] max-w-[calc(100vw-32px)] border-0 bg-transparent px-1 pb-1"
  style:left="{left}px"
  onbeforetoggle={place}
>
  <ol
    class="window mt-1 max-h-[calc(100dvh-72px)] overflow-auto py-2"
    aria-label="{series.title} chapters"
  >
    {#each series.chapters as chapter (chapter.slug)}
      {@const here = chapter.slug === current.slug}
      <li>
        <a
          class="flex items-center gap-4 px-4 py-1 text-ink no-underline {here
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
