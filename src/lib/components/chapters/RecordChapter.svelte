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
  import Wire from "$lib/components/simulation/Wire.svelte";
  import { packetLayers } from "$lib/renderer/packet";
  import Panel from "$lib/components/ui/Panel.svelte";
  import { encodeRecord } from "$lib/protocols/rpc";
  import { toHex } from "$lib/protocols/xdr";
  import AnimatedSprite from "$lib/renderer/AnimatedSprite.svelte";
  import ChapterShell from "./ChapterShell.svelte";
  import HexField from "./HexField.svelte";

  let { chapter }: { chapter: ChapterInfo } = $props();
  const id = $props.id();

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
            trigger={run.stream ? toHex(run.stream.bytes) + input.chunk : ""}
            label="Sender"
          />
        </Figure>
        <Wire
          trigger={run.stream ? toHex(run.stream.bytes) + input.chunk : ""}
          lit={run.stream !== undefined}
          trips={run.stream
            ? [
                {
                  key: "stream",
                  bytes: run.stream.bytes.length,
                  layers: packetLayers(
                    run.stream.fields,
                    run.stream.bytes.length,
                  ),
                  direction: "right",
                  label: `${run.stream.bytes.length} B on TCP`,
                },
              ]
            : []}
        />
        <Figure role="object" label="Buffer">
          <AnimatedSprite
            name="Buffer"
            clip={{ animation: "cursor" }}
            trigger={run.stream ? toHex(run.stream.bytes) + input.chunk : ""}
            label="Receive buffer"
          />
        </Figure>
        <Figure label="Receiver">
          <AnimatedSprite
            name="Server"
            clip={{ animation: "exchange", phases: ["receive"] }}
            trigger={run.received.length}
            label="Receiver"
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
          <p>
            <span class="badge ok">One record, identical to what was sent</span>
          </p>
        {:else if run.received.length > 1}
          <p><span class="badge gold">{run.received.length} records</span></p>
        {:else if run.leftover > 0}
          <p>
            <span class="badge gold"
              >Waiting: {run.leftover} bytes buffered, no last fragment yet</span
            >
          </p>
        {:else if run.received.length === 1}
          <p>
            <span class="badge bad"
              >One record, but it differs from what was sent</span
            >
          </p>
        {:else}
          <p class="text-mute">Nothing received.</p>
        {/if}
      {/snippet}
    </Stage>

    <Panel title="Controls" meta="{run.record.length}-byte RPC message">
      <div class="flex flex-col gap-4">
        <div class="flex flex-wrap items-end gap-x-4 gap-y-2">
          <div>
            <label class="px-label" for="{id}-source">Message to send</label>
            <select
              id="{id}-source"
              class="px-field mt-1"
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
          </div>
          <div>
            <label class="px-label" for="{id}-fragment"
              >Largest fragment (bytes)</label
            >
            <input
              id="{id}-fragment"
              class="px-field mt-1 w-32"
              inputmode="numeric"
              value={input.fragment}
              oninput={(event) =>
                update({ fragment: event.currentTarget.value })}
            />
          </div>
          <div>
            <label class="px-label" for="{id}-chunk"
              >TCP segment size (bytes)</label
            >
            <input
              id="{id}-chunk"
              class="px-field mt-1 w-32"
              inputmode="numeric"
              value={input.chunk}
              oninput={(event) => update({ chunk: event.currentTarget.value })}
            />
          </div>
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
      meta="The stream, marker by marker"
      views={[
        {
          id: "stream",
          label: "Stream",
          message: run.stream,
          caption: "The TCP stream, as the receiver walked its markers",
          empty: "No stream to inspect.",
        },
      ]}
    />

    <Panel
      title="State"
      meta="The receiver, segment by segment"
      bodyClass="min-h-64 p-4"
    >
      <ol aria-label="Segments delivered">
        {#each run.deliveries.slice(0, LISTED) as delivery, i (i)}
          <li
            class="flex h-6 gap-4 px-2 whitespace-nowrap {delivery.records > 0
              ? 'bg-green-tint'
              : ''}"
          >
            <span class="w-28 text-mute tabular-nums">segment {i + 1}</span>
            <span class="w-36 tabular-nums"
              >bytes {delivery.from}–{delivery.to - 1}</span
            >
            <span class="flex-1">
              {delivery.records > 0
                ? `record complete (${delivery.records})`
                : `${delivery.buffered} bytes buffered`}
            </span>
          </li>
        {:else}
          <li class="text-mute">Nothing delivered.</li>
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
