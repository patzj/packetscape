<script lang="ts">
  import { resolve } from "$app/paths";
  import type { SeriesInfo } from "$lib/chapters";
  import PixelIcon from "$lib/components/ui/PixelIcon.svelte";

  import { completed, loadProgress, progressKey } from "./progress.svelte";
  let {
    series,
    taskIds,
  }: { series: SeriesInfo; taskIds: Record<string, readonly string[]> } =
    $props();
  $effect(() => loadProgress());
</script>

<!-- Every chapter row has the same shape: a number tile, the title, and its
     summary. Chapters are named by number, not by sprites of different sizes
     (docs/design.md, rule 3). -->
<ol class="flex flex-col" aria-label="{series.title} chapters">
  {#each series.chapters as chapter (chapter.slug)}
    {@const ids = taskIds[chapter.slug] ?? []}
    {@const done = ids.filter((id) =>
      completed.has(progressKey(`${series.slug}/${chapter.slug}`, id)),
    ).length}
    {@const finished = ids.length > 0 && done === ids.length}
    <li class="border-b-2 border-line last:border-b-0">
      <a
        class="group flex items-center gap-2 sm:gap-4 px-4 py-2 text-ink sm:px-6 no-underline hover:bg-gold-tint focus-visible:bg-gold-tint hover:text-ink"
        href={resolve("/[series]/[chapter]", {
          series: series.slug,
          chapter: chapter.slug,
        })}
      >
        <span class="tile pixel" class:done={finished}>{chapter.number}</span>
        <span class="grid min-w-0 flex-1 items-center sm:grid-cols-[1fr_auto]">
          <span class="block text-[22px] leading-8 text-ink"
            >{chapter.title}</span
          >
          <span class="text-mute sm:col-start-1">{chapter.summary}</span>
          <span
            class="flex items-center gap-2 text-mute sm:col-start-2 sm:row-start-1 sm:row-span-2 sm:pl-4"
          >
            {#if finished}<span class="flex items-center gap-1 text-green-ink"
                ><PixelIcon name="check" />Complete</span
              >
            {:else if ids.length}{done} / {ids.length} tasks
            {:else}Free practice{/if}</span
          >
        </span>
        <PixelIcon
          name="forward"
          class="text-mute group-hover:text-cyan-ink group-focus-visible:text-cyan-ink"
        />
      </a>
    </li>
  {/each}
</ol>
