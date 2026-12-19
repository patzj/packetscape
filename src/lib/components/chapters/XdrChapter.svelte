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
  import ByteStrip, {
    STRIP_BYTES,
    STRIP_HEIGHT,
    STRIP_ROW_BYTES,
    STRIP_WIDTH,
  } from "$lib/renderer/ByteStrip.svelte";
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

  function goTo(next: number) {
    index = next;
    input = XDR_STEPS[next]!.start;
  }
</script>

<ChapterShell {chapter} steps={XDR_STEPS} {index} onstep={goTo} {result}>
  {#snippet bench()}
    <Stage meta="XDR type: {spec.label}">
      {#snippet actors()}
        <Figure label="Encoder">
          <AnimatedSprite
            name="Encoder"
            clip={{ animation: "encode" }}
            trigger={run.encoded ? toHex(run.encoded.bytes) : run.inputError}
            label="Encoder"
          />
        </Figure>
        <div class="px-inset bg-card p-1">
          {#if shown}
            <ByteStrip
              bytes={shown.bytes}
              fields={shown.fields}
              errorOffset={shown.errorOffset}
            />
          {:else}
            <p
              class="flex items-center justify-center text-mute"
              style:width="{STRIP_WIDTH}px"
              style:height="{STRIP_HEIGHT}px"
            >
              No bytes: fix the value first.
            </p>
          {/if}
        </div>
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
          <p>The encoder refused the value: {run.inputError}</p>
        {:else if shown?.error}
          <p>The decoder refused these bytes: {shown.error}</p>
        {:else if shown}
          <p>
            Decoded value: <code class="px-code">{shown.value}</code>
            <span class="text-mute"
              >from {shown.bytes.length} bytes{shown.bytes.length > STRIP_BYTES
                ? `, the first ${STRIP_BYTES} drawn above`
                : ""}</span
            >
          </p>
        {/if}
      {/snippet}
    </Stage>

    <Panel
      title="Controls"
      meta={run.encoded
        ? `${run.encoded.bytes.length}-byte encoding`
        : "No encoding"}
      class="@6xl:col-span-6"
    >
      <div class="flex flex-col gap-4">
        <div class="flex flex-col gap-1">
          <label class="px-label">
            Value ({spec.type})
            <input
              class="px-field w-full"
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
          <!-- Two lines reserved, the longest any type's hint needs. -->
          <p id="{id}-hint" class="h-12 text-mute">{spec.hint}</p>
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
      class="@6xl:col-span-6"
      bytesPerRow={STRIP_ROW_BYTES}
      views={[
        {
          id: "value",
          label: spec.label,
          message: shown,
          caption: `${spec.label}, as the decoder read it`,
          empty: "No bytes to inspect. Fix the value first.",
        },
      ]}
    />
  {/snippet}
</ChapterShell>
