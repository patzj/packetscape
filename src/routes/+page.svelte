<script lang="ts">
  import { resolve } from "$app/paths";
  import { SERIES } from "$lib/chapters";
  import Figure from "$lib/components/simulation/Figure.svelte";
  import Wire from "$lib/components/simulation/Wire.svelte";
  import Panel from "$lib/components/ui/Panel.svelte";
  import PixelIcon from "$lib/components/ui/PixelIcon.svelte";
  import Sprite from "$lib/renderer/Sprite.svelte";
</script>

<svelte:head>
  <title>PacketScape · Explore the world of network protocols</title>
  <meta
    name="description"
    content="Learn network protocols, binary encodings and wire formats by running them: every byte comes from real codecs and simulated servers, layer by layer."
  />
</svelte:head>

<main class="mx-auto flex max-w-[1280px] flex-col gap-8 p-8">
  <Panel title="PacketScape" bodyClass="flex flex-col">
    <div class="floor flex h-72 items-center gap-6 border-b-4 border-ink px-8">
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
      <Figure label="Server"><Sprite name="Server" label="Server" /></Figure>
    </div>
    <div class="flex max-w-4xl flex-col gap-4 p-8">
      <h1 class="font-pixel text-[16px] leading-8 text-ink">
        Explore the world of network protocols
      </h1>
      <p>
        PacketScape teaches how protocols put bytes on the wire. Each series
        takes one protocol stack apart and builds it back up from the bottom:
        first the encoding, then the messages that carry it, then the services,
        and finally the whole conversation.
      </p>
      <p>
        You learn by doing. Every chapter has the same layout: the lesson on the
        left, and a workbench on the right where you enter values, send messages
        and change the server. Real codecs and simulated servers run on what you
        enter, and each objective is checked against what they produced.
      </p>
      <p class="text-mute">
        Wire formats follow their RFCs, cited in every step. Choices an RFC
        leaves open are labeled "server policy" or "client policy".
      </p>
    </div>
  </Panel>

  <Panel title="Series" bodyClass="">
    <ul class="flex flex-col">
      {#each SERIES as series, index (series.slug)}
        <li class="flex flex-wrap items-center gap-6 p-6">
          <span class="tile pixel gold">{index + 1}</span>
          <div class="min-w-0 flex-1">
            <h2 class="text-[24px] leading-8 text-ink">{series.title}</h2>
            <p class="text-soft">{series.summary}</p>
            <p class="text-mute">{series.chapters.length} chapters</p>
          </div>
          <a
            class="px-btn primary"
            href={resolve("/[series]", { series: series.slug })}
          >
            <PixelIcon name="play" /><span>Open the {series.title} series</span>
          </a>
        </li>
      {/each}
    </ul>
  </Panel>
</main>
