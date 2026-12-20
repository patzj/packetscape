<script lang="ts">
  import { asset, resolve } from "$app/paths";
  import { page } from "$app/state";
  import { seriesBySlug } from "$lib/chapters";
  import ChapterMenu from "$lib/components/chapters/ChapterMenu.svelte";
  import SiteLinks from "$lib/components/ui/SiteLinks.svelte";
  import type { LayoutProps } from "./$types";
  import "../app.css";

  let { children }: LayoutProps = $props();
  const series = $derived(
    page.params.series ? seriesBySlug(page.params.series) : undefined,
  );
  const chapter = $derived(
    series?.chapters.find((entry) => entry.slug === page.params.chapter),
  );
</script>

<!-- One fixed-height bar on every page: where you are, as a breadcrumb.
     Chapters are chosen from a menu here, not laid out as tabs
     (docs/design.md, rule 4). The source and version links sit after the
     breadcrumb landmark, not in it. -->
<header class="sticky top-0 z-30 h-12 bg-ink">
  <div
    class="page-width flex h-full items-center gap-2 sm:gap-4"
    class:reading-width={!chapter}
  >
    <nav
      class="flex h-full min-w-0 flex-1 items-center gap-2 sm:gap-4 text-line"
      aria-label="Breadcrumb"
    >
      <a
        class="flex flex-none items-center gap-2 font-pixel text-[16px] leading-4 text-cyan no-underline hover:text-cyan-hi"
        href={resolve("/")}
        ><!-- The helmet, without its plume, fills rows 9 to 28 of the 32px
           art, so centring the box puts it 4px below the letters' middle.
           Raising it 4px centres the helmet on the capitals. --><img
          class="-translate-y-1"
          src={asset("/packetscape.svg")}
          width="32"
          height="32"
          alt=""
        /><span class="max-[420px]:sr-only">PacketScape</span></a
      >
      {#if series}
        <span aria-hidden="true">/</span>
        <a
          class="flex-none text-card no-underline hover:text-cyan-hi"
          href={resolve("/[series]", { series: series.slug })}
          aria-current={chapter ? undefined : "page"}>{series.title}</a
        >
        {#if chapter}
          <span aria-hidden="true">/</span>
          <ChapterMenu {series} current={chapter} />
        {/if}
      {/if}
    </nav>
    <SiteLinks />
  </div>
</header>

{@render children()}
