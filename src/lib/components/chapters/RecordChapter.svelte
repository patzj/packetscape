<script lang="ts">
  import type { ChapterInfo } from "$lib/chapters";
  import {
    RECORD_SOURCES,
    RECORD_STEPS,
    runRecord,
    type RecordInput,
  } from "$lib/chapters/record-marking";
  import BytesPanel from "$lib/components/simulation/BytesPanel.svelte";
  import Figure from "$lib/components/simulation/Figure.svelte";
  import Stage from "$lib/components/simulation/Stage.svelte";
  import PacketLegend from "$lib/components/simulation/PacketLegend.svelte";
  import HandOff from "$lib/components/simulation/HandOff.svelte";
  import Wire from "$lib/components/simulation/Wire.svelte";
  import { packetLayers } from "$lib/renderer/packet";
  import Panel from "$lib/components/ui/Panel.svelte";
  import { encodeRecord } from "$lib/protocols/rpc";
  import { toHex } from "$lib/protocols/xdr";
  import AnimatedSprite from "$lib/renderer/AnimatedSprite.svelte";
  import Sprite from "$lib/renderer/Sprite.svelte";
  import ChapterShell from "./ChapterShell.svelte";
  import HexField from "./HexField.svelte";

  let { chapter }: { chapter: ChapterInfo } = $props();

  let index = $state(0);
  let input = $state.raw<RecordInput>(RECORD_STEPS[0]!.start);

  const step = $derived(RECORD_STEPS[index]!);
  const run = $derived(runRecord(input));
  const result = $derived(step.task?.check(run));
  /** The stream as the sender framed it, before any byte edits. */
  const framed = $derived.by(() => {
    try {
      return toHex(encodeRecord(run.record, Number(input.fragment)));
    } catch {
      return "";
    }
  });
  /** Changes whenever a different stream or segmenting is delivered, so the
      sender, wire, receiver and buffer replay together. */
  const delivered = $derived(
    run.stream ? toHex(run.stream.bytes) + input.chunk : "",
  );
  const streamLayers = $derived(
    run.stream ? packetLayers(run.stream.fields, run.stream.bytes.length) : [],
  );
  // Presentation timing, one beat after another: the stream crosses the
  // wire, the receiver takes it, hands the bytes to its buffer, and the
  // buffer appends them. None of it affects what the bench computed.
  const WIRE_MS = 900;
  const HANDOFF_DELAY_MS = WIRE_MS + 240;
  const HANDOFF_MS = 600;
  /** The byte train the receiver hands to its buffer, lead car first. */
  const BYTE_TILES = ["Byte Blue", "Byte Purple", "Byte Green"] as const;
  const BYTE_CARS = BYTE_TILES.length;
  const BUFFER_DELAY_MS = HANDOFF_DELAY_MS + HANDOFF_MS;
  /** At most this many deliveries are listed; the rest are summarised. */
  const LISTED = 40;

  const count = (n: number, noun: string) =>
    `${n} ${noun}${n === 1 ? "" : "s"}`;

  function goTo(next: number) {
    index = next;
    input = RECORD_STEPS[next]!.start;
  }

  function update(change: Partial<RecordInput>) {
    input = { ...input, ...change, hex: undefined };
  }
</script>

<ChapterShell {chapter} steps={RECORD_STEPS} {index} onstep={goTo} {result}>
  {#snippet bench()}
    <Stage
      title="Record delivery"
      hostLabel="Receiver host"
      meta={run.stream
        ? `${count(run.fragments, "fragment")} in ${count(run.deliveries.length, "segment")}`
        : "Nothing sent"}
    >
      {#snippet legend()}
        <PacketLegend
          layers={["framing", "payload"]}
          labels={{ payload: "RPC message" }}
        />
      {/snippet}
      {#snippet actors()}
        <Figure label="Sender">
          <AnimatedSprite
            name="Client"
            clip={{ animation: "exchange", phases: ["request"] }}
            trigger={delivered}
            label="Sender"
          />
        </Figure>
        <Wire
          trigger={delivered}
          duration={WIRE_MS}
          rest={false}
          trips={run.stream
            ? [
                {
                  key: "stream",
                  bytes: run.stream.bytes.length,
                  layers: streamLayers,
                  direction: "right",
                  label: `${run.stream.bytes.length} B on TCP`,
                },
              ]
            : []}
        />
      {/snippet}
      {#snippet host()}
        <!-- The receiver takes each segment off the wire and keeps the raw
             bytes, record marks included, in its own buffer, so it stands
             first at the host edge. The buffer hands a record on (consume)
             only once one is complete. -->
        <Figure label="Receiver">
          <AnimatedSprite
            name="Server"
            clip={{ animation: "exchange", phases: ["receive"] }}
            trigger={delivered}
            delay={WIRE_MS}
            label="Receiver"
          />
        </Figure>
        <!-- The left margin spans the host's gap and the Receiver art's
             16 px transparent edge, so the first dot sits one dot gap from
             the visible Receiver. The right margin spans the gap and the
             Buffer's 8 px empty side. -->
        <HandOff
          enabled={run.stream !== undefined}
          trigger={delivered}
          delay={HANDOFF_DELAY_MS}
          duration={HANDOFF_MS}
          class="-ml-8 -mr-6"
          cars={BYTE_CARS}
        >
          <!-- Raw bytes, not a message: the buffer has yet to find where
               records end. Byte tiles in the hues the byte views cycle
               through; cyan is left out, as it matches the path's packet. -->
          {#snippet rider(car: number)}
            <Sprite name={BYTE_TILES[car % BYTE_TILES.length]!} />
          {/snippet}
        </HandOff>
        <Figure role="object" label="Buffer">
          <AnimatedSprite
            name="Buffer"
            clip={{
              animation: "cursor",
              phases:
                run.received.length > 0 ? ["append", "consume"] : ["append"],
            }}
            trigger={delivered}
            delay={BUFFER_DELAY_MS}
            label="Receive buffer"
          />
        </Figure>
      {/snippet}
      {#snippet signal()}
        {#if run.receiverError || run.inputError}
          <AnimatedSprite
            name="Error"
            clip={{ animation: "alert", phases: ["failure"] }}
            trigger={run.receiverError ?? run.inputError}
            label="Error"
          />
        {/if}
      {/snippet}
      {#snippet status()}
        {#if run.inputError}
          <p>The sender cannot frame this: {run.inputError}</p>
        {:else if run.receiverError}
          <p>{run.receiverError}</p>
        {:else if run.intact}
          <p>The receiver got one record, identical to what was sent.</p>
        {:else if run.received.length > 1}
          <p>The receiver got {run.received.length} records.</p>
        {:else if run.leftover > 0}
          <p>
            The receiver is waiting: {run.leftover} bytes buffered, and no last fragment
            yet.
          </p>
        {:else if run.received.length === 1}
          <p>The receiver got one record, but it differs from what was sent.</p>
        {:else}
          <p class="text-mute">Nothing received.</p>
        {/if}
      {/snippet}
    </Stage>

    <Panel
      title="Build a stream"
      meta="{run.record.length}-byte RPC message"
      class="controls-panel @4xl:col-span-6"
    >
      <div class="flex flex-col gap-4">
        <div class="flex flex-wrap items-end gap-x-4 gap-y-2">
          <label class="px-label">
            Message to send
            <select
              class="px-field"
              value={input.source}
              onchange={(event) =>
                update({
                  source:
                    RECORD_SOURCES.find(
                      (entry) => entry.value === event.currentTarget.value,
                    )?.value ?? "null-call",
                })}
            >
              {#each RECORD_SOURCES as entry (entry.value)}
                <option value={entry.value}>{entry.label}</option>
              {/each}
            </select>
          </label>
          <label class="px-label">
            Largest fragment (bytes)
            <input
              class="px-field w-32"
              inputmode="numeric"
              value={input.fragment}
              oninput={(event) =>
                update({ fragment: event.currentTarget.value })}
            />
          </label>
          <label class="px-label">
            TCP segment size (bytes)
            <input
              class="px-field w-32"
              inputmode="numeric"
              value={input.chunk}
              oninput={(event) => update({ chunk: event.currentTarget.value })}
            />
          </label>
        </div>
        <HexField
          label="The TCP stream (hex)"
          produced={framed}
          value={input.hex}
          onchange={(hex) => (input = { ...input, hex })}
          rows={4}
        />
      </div>
    </Panel>

    <BytesPanel
      class="@4xl:col-span-6"
      meta="The stream, marker by marker"
      views={[
        {
          id: "stream",
          label: "Stream",
          message: run.stream,
          caption: "The TCP stream, as the receiver walked its markers",
          empty: "No stream to inspect. Fix the fields above first.",
        },
      ]}
    />

    <!-- The last region: it grows only when the learner changes the sizes
         above, and nothing sits below it to move. On a wide bench the log
         runs in columns. -->
    <Panel
      title="Receiver"
      meta="{count(run.received.length, 'record')} received"
    >
      <ol class="gap-x-8 @6xl:columns-3" aria-label="Segments delivered">
        {#each run.deliveries.slice(0, LISTED) as delivery, i (i)}
          <li
            class="flex min-h-6 flex-wrap break-inside-avoid gap-x-2 px-2 {delivery.records >
            0
              ? 'bg-green-tint'
              : ''}"
          >
            <span class="w-20 text-mute tabular-nums">segment {i + 1}</span>
            <span class="w-28 tabular-nums"
              >bytes {delivery.from}–{delivery.to - 1}</span
            >
            <span class="min-w-32 flex-1">
              {delivery.records > 0
                ? `record complete (${delivery.records})`
                : `${delivery.buffered} bytes buffered`}
            </span>
          </li>
        {:else}
          <li class="text-mute">
            Nothing delivered. Fix the fields above first.
          </li>
        {/each}
        {#if run.deliveries.length > LISTED}
          <li class="px-2 text-mute">
            … {run.deliveries.length - LISTED} more segments
          </li>
        {/if}
      </ol>
    </Panel>
  {/snippet}
</ChapterShell>
