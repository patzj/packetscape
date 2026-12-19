<script lang="ts">
  import { XDR_UNIT, type XdrField } from "$lib/protocols/xdr";
  import { byteColors } from "./byte-colors";
  import { ROW_BYTES } from "./byte-window";
  import Sprite from "./Sprite.svelte";
  import { isErrorByte, type ByteError } from "./byte-error";

  interface Props extends ByteError {
    bytes: Uint8Array;
    fields: readonly XdrField[];
    selected?: XdrField;
    start: number;
    end: number;
  }

  let { bytes, fields, errorOffset, errorLength, selected, start, end }: Props =
    $props();
  const sprites = ["Byte Cyan", "Byte Blue", "Byte Purple", "Byte Green"];
  const colors = $derived(byteColors(fields, end).bytes);
  const offsets = $derived(
    Array.from(
      { length: Math.ceil((end - start) / ROW_BYTES) },
      (_, row) => start + row * ROW_BYTES,
    ),
  );
</script>

<div class="flex flex-col gap-2 px-12" role="group" aria-label="XDR bytes">
  {#each offsets as base (base)}
    <div class="relative flex gap-6">
      <span
        class="absolute right-full mr-3 leading-8 text-mute select-none"
        aria-hidden="true">{base.toString(16).padStart(4, "0")}</span
      >
      {#each [base, base + XDR_UNIT] as word (word)}
        {#if word < end}
          {@const wholeWord = errorOffset === word && errorLength === XDR_UNIT}
          <div class="relative flex gap-2" class:marked={wholeWord}>
            {#each bytes.subarray(word, Math.min(word + XDR_UNIT, end)) as byte, i (i)}
              {@const offset = word + i}
              {@const failed = isErrorByte(offset, {
                errorOffset,
                errorLength,
              })}
              {@const color = colors[offset]}
              {@const active =
                selected &&
                offset >= selected.offset &&
                offset < selected.offset + selected.length}
              <div
                class="relative flex w-8 flex-col items-center gap-2 leading-5"
                class:marked={failed && !wholeWord}
                class:bg-gold={active}
                title="Byte {offset}{color === 'padding'
                  ? ' · padding'
                  : color === 'none'
                    ? ' · unclassified'
                    : ''}"
              >
                {#if typeof color === "number"}
                  <Sprite name={sprites[color]!} />
                {:else if color === "padding"}
                  <Sprite name="Padding" />
                {:else}
                  <span
                    class="notched size-8 border-2 border-dashed border-mute bg-card-2 [--notch:4px]"
                    aria-label="Unclassified byte"
                    role="img"
                  ></span>
                {/if}
                <span class:text-red-ink={failed}
                  >{byte.toString(16).padStart(2, "0")}</span
                >
              </div>
            {/each}
          </div>
        {/if}
      {/each}
    </div>
  {/each}
</div>

<style>
  /* Frame only the 32 px sprite row, leaving the labels below it. */
  .marked::after {
    content: "";
    position: absolute;
    inset: 0 0 auto;
    height: 32px;
    outline: 2px solid var(--color-red);
    outline-offset: 4px;
    pointer-events: none;
  }
</style>
