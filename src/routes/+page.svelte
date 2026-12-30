<script lang="ts">
  import { resolve } from "$app/paths";
  import { SERIES } from "$lib/chapters";
  import Figure from "$lib/components/simulation/Figure.svelte";
  import PacketLegend from "$lib/components/simulation/PacketLegend.svelte";
  import HostZone from "$lib/components/simulation/HostZone.svelte";
  import Wire from "$lib/components/simulation/Wire.svelte";
  import PageMeta from "$lib/components/ui/PageMeta.svelte";
  import Panel from "$lib/components/ui/Panel.svelte";
  import PixelIcon from "$lib/components/ui/PixelIcon.svelte";
  import Sprite from "$lib/renderer/Sprite.svelte";
  import { homeData } from "$lib/structured-data";

  const description =
    "Learn network protocols and wire formats by doing: type values, send calls and edit bytes, and see what real codecs and a simulated server put on the wire.";
</script>

<PageMeta
  title="PacketScape · Interactive network protocol lessons"
  {description}
  path="/"
  data={homeData(description)}
/>

<!-- The illustration spans the top; below it the introduction and the series
     list share a row on wide screens. -->
<main
  class="page-width reading-width grid items-start gap-6 py-6 lg:grid-cols-12"
>
  <Panel
    title="A READ call and its reply"
    class="illustration lg:col-span-12"
    bodyClass="floor overflow-x-auto"
  >
    {#snippet actions()}<PacketLegend />{/snippet}
    <div class="exchange">
      <div class="origin">
        <Figure label="Client"><Sprite name="Client" label="Client" /></Figure>
        <!-- An illustration: a READ call and its reply, with the layer sizes
         of a real NFSv3 READ of a short file. -->
        <Wire
          trips={[
            {
              key: "call",
              bytes: 108,
              direction: "right",
              label: "READ call",
              icon: "READ",
              layers: [
                { layer: "framing", bytes: 4 },
                { layer: "header", bytes: 24 },
                { layer: "auth", bytes: 48 },
                { layer: "payload", bytes: 32 },
              ],
            },
            {
              key: "reply",
              bytes: 160,
              direction: "left",
              label: "READ reply",
              icon: "READ",
              layers: [
                { layer: "framing", bytes: 4 },
                { layer: "header", bytes: 12 },
                { layer: "auth", bytes: 8 },
                { layer: "header", bytes: 4 },
                { layer: "payload", bytes: 132 },
              ],
            },
          ]}
          duration={1600}
        />
      </div>
      <HostZone label="Server host">
        <Figure label="Server"><Sprite name="Server" label="Server" /></Figure>
      </HostZone>
    </div>
  </Panel>

  <Panel title="How it works" class="lg:col-span-7" bodyClass="reading p-6">
    <div class="flex flex-col gap-4">
      <h1 class="font-pixel text-[16px] leading-6 text-ink">
        See what protocols put on the wire
      </h1>
      <p>
        PacketScape takes one protocol stack per series and builds it from the
        bottom up. The NFS series starts with XDR, the encoding, and adds one
        layer per chapter until a client reads a file over NFSv3.
      </p>
      <p>
        Each chapter has the lesson on the left and a workbench on the right. On
        the workbench you type values, send calls, edit bytes and change the
        server's files. The encoders, decoders and server are real code, and
        each task checks what they produced.
      </p>
      <p class="text-mute">
        Wire formats follow the RFCs, and each step links the sections it uses.
        Where an RFC leaves a choice open, the lesson labels it server policy or
        client policy.
      </p>
    </div>
  </Panel>

  <Panel title="Series" class="lg:col-span-5" bodyClass="reading p-6">
    <ul class="flex flex-col gap-6">
      {#each SERIES as series, index (series.slug)}
        <li class="flex flex-col gap-4">
          <div class="flex flex-wrap items-center gap-4">
            <span class="tile pixel">{index + 1}</span>
            <h3 class="text-[22px] leading-8 text-ink">{series.title}</h3>
            <span class="ml-auto text-mute"
              >{series.chapters.length} chapters</span
            >
          </div>
          <p class="text-soft">{series.summary}</p>
          <div>
            <a
              class="px-btn primary"
              href={resolve("/[series]", { series: series.slug })}
            >
              <PixelIcon name="play" /><span
                >Open the {series.title} series</span
              >
            </a>
          </div>
        </li>
      {/each}
    </ul>
  </Panel>
</main>
