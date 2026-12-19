<script lang="ts">
  import { resolve } from "$app/paths";
  import ChapterList from "$lib/components/chapters/ChapterList.svelte";
  import Panel from "$lib/components/ui/Panel.svelte";
  import PixelIcon from "$lib/components/ui/PixelIcon.svelte";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();
  const series = $derived(data.series);
  const first = $derived(series.chapters[0]);
</script>

<svelte:head>
  <title>{series.title} series · PacketScape</title>
  <meta name="description" content={series.summary} />
</svelte:head>

<main
  class="mx-auto grid max-w-[1280px] items-start gap-8 p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,40rem)]"
>
  <Panel title="{series.title} series" bodyClass="flex flex-col gap-4 p-8">
    <p>{series.summary}</p>
    <p class="text-mute">
      Each chapter takes one layer, in the order they build on each other, and
      the last runs them all together.
    </p>
    {#if first}
      <div>
        <a
          class="px-btn primary"
          href={resolve("/[series]/[chapter]", {
            series: series.slug,
            chapter: first.slug,
          })}
        >
          <PixelIcon name="play" /><span
            >Start with chapter 1: {first.title}</span
          >
        </a>
      </div>
    {/if}
  </Panel>
  <Panel title="Chapters" bodyClass="">
    <ChapterList {series} />
  </Panel>
</main>
