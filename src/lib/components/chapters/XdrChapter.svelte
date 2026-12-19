<script lang="ts">
  import type { ChapterInfo } from "$lib/chapters";
  import {
    runXdr,
    XDR_KINDS,
    XDR_STEPS,
    type XdrInput,
  } from "$lib/chapters/xdr";
  import BytesPanel from "$lib/components/simulation/BytesPanel.svelte";
  import Figure from "$lib/components/simulation/Figure.svelte";
  import Stage from "$lib/components/simulation/Stage.svelte";
  import Panel from "$lib/components/ui/Panel.svelte";
  import { toHex } from "$lib/protocols/xdr";
  import AnimatedSprite from "$lib/renderer/AnimatedSprite.svelte";
  import ByteStrip from "$lib/renderer/ByteStrip.svelte";
  import { byteWindow, ROW_BYTES } from "$lib/renderer/byte-window";
  import type { XdrField } from "$lib/protocols/xdr";
  import type { InspectedBytes } from "$lib/components/simulation/PacketInspector.svelte";
  import ChapterShell from "./ChapterShell.svelte";
  import HexField from "./HexField.svelte";

  let { chapter }: { chapter: ChapterInfo } = $props();
  const id = $props.id();

  let index = $state(0);
  let input = $state.raw<XdrInput>(XDR_STEPS[0]!.start);

  const step = $derived(XDR_STEPS[index]!);
  const spec = $derived(XDR_KINDS[input.kind]);
  const run = $derived(runXdr(input));
  const result = $derived(step.task?.check(run));
  const shown = $derived(run.decoded);

  let selection = $state.raw<{ message: InspectedBytes; field: XdrField }>();
  const selected = $derived(
    selection && selection.message === shown ? selection.field : undefined,
  );
  const preview = $derived(
    byteWindow(shown?.bytes.length ?? 0, selected, shown?.errorOffset),
  );
  const empty = $derived(
    input.hex !== undefined ? "Check the hex bytes." : "Check the value.",
  );

  function goTo(next: number) {
    index = next;
    input = XDR_STEPS[next]!.start;
  }
</script>

<ChapterShell {chapter} steps={XDR_STEPS} {index} onstep={goTo} {result}>
  {#snippet bench()}
    <Stage title="Encoding and decoding" meta="XDR type: {spec.label}">
      {#snippet actors()}
        <Figure label="Encoder">
          <AnimatedSprite
            name="Encoder"
            clip={{ animation: "encode" }}
            trigger={run.encoded ? toHex(run.encoded.bytes) : run.inputError}
            label="Encoder"
          />
        </Figure>
        {#if shown && shown.bytes.length}
          <ByteStrip
            bytes={shown.bytes}
            fields={shown.fields}
            errorOffset={shown.errorOffset}
            errorLength={shown.errorLength}
            {selected}
            {...preview}
          />
        {:else}
          <p class="w-60 text-center text-soft">
            {shown ? "No bytes to decode." : empty}
          </p>
        {/if}
        <Figure label="Decoder">
          <AnimatedSprite
            name="Decoder"
            clip={{ animation: "decode" }}
            trigger={shown ? toHex(shown.bytes) : undefined}
            label="Decoder"
          />
        </Figure>
      {/snippet}
      {#snippet signal()}
        {#if shown?.error || run.inputError}
          <AnimatedSprite
            name="Error"
            clip={{ animation: "alert", phases: ["failure"] }}
            trigger={shown ? toHex(shown.bytes) : run.inputError}
            label="Error"
          />
        {/if}
      {/snippet}
      {#snippet status()}
        {#if run.inputError}
          <p>
            {input.hex !== undefined
              ? "Invalid hex"
              : "The encoder refused the value"}: {run.inputError}
          </p>
        {:else if shown?.error}
          <p>The decoder refused these bytes: {shown.error}</p>
        {:else if shown}
          <p>
            Decoded value: <code class="px-code">{shown.value}</code>
            <span class="text-mute">from {shown.bytes.length} bytes</span>
          </p>
        {/if}
        {#if shown && (preview.start > 0 || preview.end < shown.bytes.length)}
          <p class="text-soft">
            Showing offsets {preview.start}–{preview.end - 1} of {shown.bytes
              .length} bytes
          </p>
        {/if}
      {/snippet}
    </Stage>

    <Panel
      title="Encode a value"
      meta={run.encoded
        ? `${run.encoded.bytes.length}-byte encoding`
        : "No encoding"}
      class="controls-panel @4xl:col-span-6"
    >
      <div class="flex flex-col gap-4">
        <div class="flex flex-col gap-1">
          <label class="px-label">
            Value ({spec.type})
            <input
              class="px-field w-full"
              class:max-w-64={["int", "enum", "hyper", "optional"].includes(
                input.kind,
              )}
              spellcheck="false"
              autocomplete="off"
              aria-describedby="{id}-hint"
              value={input.value}
              oninput={(event) =>
                (input = {
                  kind: input.kind,
                  value: event.currentTarget.value,
                })}
            />
          </label>

          <p id="{id}-hint" class="text-mute">{spec.hint}</p>
        </div>
        <HexField
          label="Bytes on the wire (hex)"
          produced={run.encoded ? toHex(run.encoded.bytes) : ""}
          value={input.hex}
          onchange={(hex) => (input = { ...input, hex })}
          rows={2}
        />
      </div>
    </Panel>

    <!-- The hex view breaks lines where the stage's strip breaks rows. -->
    <BytesPanel
      class="@4xl:col-span-6"
      bytesPerRow={ROW_BYTES}
      onfieldselect={(message, field) => (selection = { message, field })}
      views={[
        {
          id: "value",
          label: spec.label,
          message: shown,
          caption: `${spec.label}, as the decoder read it`,
          empty,
        },
      ]}
    />
  {/snippet}
</ChapterShell>
