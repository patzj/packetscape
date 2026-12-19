<script lang="ts">
  import FsChapter from "$lib/components/chapters/FsChapter.svelte";
  import RecordChapter from "$lib/components/chapters/RecordChapter.svelte";
  import RpcChapter from "$lib/components/chapters/RpcChapter.svelte";
  import SessionChapter from "$lib/components/chapters/SessionChapter.svelte";
  import XdrChapter from "$lib/components/chapters/XdrChapter.svelte";
  import {
    NFS_STEPS,
    PORTMAP_MOUNT_STEPS,
    TOGETHER_STEPS,
  } from "$lib/chapters/sessions";
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();
  const chapter = $derived(data.chapter);
  const series = $derived(data.series);
</script>

<svelte:head>
  <title>{chapter.title} · {series.title} · PacketScape</title>
  <meta name="description" content={chapter.summary} />
</svelte:head>

{#key `${series.slug}/${chapter.slug}`}
  {#if chapter.slug === "xdr"}
    <XdrChapter {chapter} />
  {:else if chapter.slug === "rpc"}
    <RpcChapter {chapter} />
  {:else if chapter.slug === "record-marking"}
    <RecordChapter {chapter} />
  {:else if chapter.slug === "filesystem"}
    <FsChapter {chapter} />
  {:else if chapter.slug === "portmap-mount"}
    <SessionChapter
      {chapter}
      steps={PORTMAP_MOUNT_STEPS}
      ops={["getport", "mount"]}
      tabs={["scenario", "server"]}
    />
  {:else if chapter.slug === "nfs"}
    <SessionChapter
      {chapter}
      steps={NFS_STEPS}
      tabs={["scenario", "server", "client"]}
    />
  {:else}
    <SessionChapter {chapter} steps={TOGETHER_STEPS} presets />
  {/if}
{/key}
