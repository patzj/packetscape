<script lang="ts">
  import { resolve } from "$app/paths";
  import type { SeriesInfo } from "$lib/chapters";
  import PixelIcon from "$lib/components/ui/PixelIcon.svelte";

  let { series }: { series: SeriesInfo } = $props();
</script>

<!-- Every chapter row has the same shape: a number tile, the title, and its
     summary. Chapters are named by number, not by sprites of different sizes
     (docs/design.md, rule 3). -->
<ol class="flex flex-col" aria-label="{series.title} chapters">
  {#each series.chapters as chapter (chapter.slug)}
    <li class="border-b-2 border-line last:border-b-0">
      <a
        class="group flex items-center gap-4 px-4 py-3 text-ink no-underline hover:bg-hi hover:text-ink"
        href={resolve("/[series]/[chapter]", {
          series: series.slug,
          chapter: chapter.slug,
        })}
      >
        <span class="tile pixel">{chapter.number}</span>
        <span class="min-w-0 flex-1">
          <span class="block text-[24px] leading-8 text-ink"
            >{chapter.title}</span
          >
          <span class="block text-mute">{chapter.summary}</span>
        </span>
        <PixelIcon
          name="forward"
          class="invisible text-cyan-ink group-hover:visible"
        />
      </a>
    </li>
  {/each}
</ol>
