<script lang="ts">
  import { resolve } from "$app/paths";
  import ChapterList from "$lib/components/chapters/ChapterList.svelte";
  import PageMeta from "$lib/components/ui/PageMeta.svelte";
  import Panel from "$lib/components/ui/Panel.svelte";
  import PixelIcon from "$lib/components/ui/PixelIcon.svelte";
  import { seriesData } from "$lib/structured-data";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();
  const series = $derived(data.series);
  const first = $derived(series.chapters[0]);
</script>

<PageMeta
  title="{series.pageTitle} · PacketScape"
  description={series.description}
  path="/{series.slug}"
  data={seriesData(series)}
/>

<!-- The same container as the home page: the series above its chapters. -->
<main class="page-width reading-width flex flex-col gap-6 py-6">
  <Panel
    title="Series"
    bodyClass="reading flex flex-wrap items-center justify-between gap-x-8 gap-y-4 p-4 sm:p-6"
  >
    <div class="flex max-w-3xl min-w-0 flex-col gap-4">
      <h1 class="font-pixel text-[16px] leading-6 text-ink">{series.title}</h1>
      <p>{series.summary}</p>
      <p class="text-mute">
        Each chapter adds one layer to the one before it. The last chapter runs
        them all together in a full simulator.
      </p>
    </div>
    {#if first}
      <a
        class="px-btn primary"
        href={resolve("/[series]/[chapter]", {
          series: series.slug,
          chapter: first.slug,
        })}
      >
        <PixelIcon name="play" /><span>Start with chapter 1: {first.title}</span
        >
      </a>
    {/if}
  </Panel>
  <Panel title="Chapters" bodyClass="py-2">
    <ChapterList {series} taskIds={data.taskIds} />
  </Panel>
</main>
