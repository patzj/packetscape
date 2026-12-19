<script lang="ts" module>
  /** Bytes drawn as memory slots: three rows of two XDR words, eight bytes a
      row like a hex dump, so the strip never changes size. Three rows hold
      every step's starting value (the largest, a mapping, is 16 bytes) and
      leave the frame 28 px from the floor's edges, as the figures are. */
  export const STRIP_BYTES = 24;
  const WORDS_PER_ROW = 2;
  /** Bytes in one row. The XDR chapter's hex view uses the same row length,
      so a row here and a line there hold the same bytes. */
  export const STRIP_ROW_BYTES = WORDS_PER_ROW * 4;
  /** The row's offset in hex, as the hex view prints it: four VT323 digits. */
  const OFFSET_WIDTH = 40;
  /** A slot is the size of a byte token (the 16-pixel gem at 2×, which fills
      its canvas), so a byte takes the slot's place instead of sitting in it. */
  const SLOT = 32;
  const SLOT_GAP = 8;
  const WORD_GAP = 24;
  /** Hex label under each slot, one 20 px text row. */
  const LABEL = 20;
  const ROW_GAP = 0;
  const ROWS = STRIP_BYTES / STRIP_ROW_BYTES;
  const WORD_WIDTH = 4 * SLOT + 3 * SLOT_GAP;
  /** The strip's fixed size in screen pixels, for placeholders of the same size. */
  export const STRIP_WIDTH =
    OFFSET_WIDTH + WORDS_PER_ROW * (WORD_WIDTH + WORD_GAP);
  export const STRIP_HEIGHT = ROWS * (SLOT + LABEL) + (ROWS - 1) * ROW_GAP;
</script>

<script lang="ts">
  import type { XdrField } from "$lib/protocols/xdr";
  import { byteColors, type ByteColor } from "./byte-colors";
  import Sprite from "./Sprite.svelte";

  interface Props {
    bytes: Uint8Array;
    fields: readonly XdrField[];
    /** Offset to mark as where decoding failed. */
    errorOffset?: number;
  }

  let { bytes, fields, errorOffset }: Props = $props();

  const SPRITES: Record<Exclude<ByteColor, "marker">, string> = {
    0: "Byte Cyan",
    1: "Byte Blue",
    2: "Byte Purple",
    3: "Byte Green",
    padding: "Padding",
    none: "Padding",
  };

  const colors = $derived(byteColors(fields, bytes.length).bytes);
</script>

<!-- Rows match the hex view's lines: the same offset, then the same words. -->
<div
  class="flex flex-col"
  style:width="{STRIP_WIDTH}px"
  style:height="{STRIP_HEIGHT}px"
  style:row-gap="{ROW_GAP}px"
  role="group"
  aria-label="Bytes"
>
  {#each { length: ROWS }, row (row)}
    <div
      class="flex flex-none"
      style:height="{SLOT + LABEL}px"
      style:column-gap="{WORD_GAP}px"
    >
      <span
        class="flex-none text-mute select-none"
        style:width="{OFFSET_WIDTH}px"
        style:line-height="{SLOT}px"
        aria-hidden="true"
        >{(row * STRIP_ROW_BYTES).toString(16).padStart(4, "0")}</span
      >
      {#each { length: WORDS_PER_ROW }, word (word)}
        <span class="flex" style:gap="{SLOT_GAP}px">
          {#each { length: 4 }, i (i)}
            {@const offset = (row * WORDS_PER_ROW + word) * 4 + i}
            {#if offset < bytes.length}
              {@const color = colors[offset] ?? "none"}
              <span
                class="flex flex-col items-center"
                style:width="{SLOT}px"
                title="byte {offset}"
              >
                {#if color === "marker"}
                  <!-- Record-marker bytes are framing, not data: a gold block
                       instead of a token. -->
                  <span class="slot marker notched"></span>
                {:else}
                  <Sprite name={SPRITES[color]} />
                {/if}
                <span
                  class="h-5 px-1 leading-5 {offset === errorOffset
                    ? 'bg-red-tint'
                    : color === 'padding'
                      ? 'text-mute'
                      : ''}"
                  >{bytes[offset]!.toString(16).padStart(2, "0")}</span
                >
              </span>
            {:else}
              <!-- An empty position: a faint slot, so the strip always shows
                   its full width and short values do not sit off to one side. -->
              <span
                class="flex flex-col items-center"
                style:width="{SLOT}px"
                aria-hidden="true"
              >
                <span class="slot notched"></span>
              </span>
            {/if}
          {/each}
        </span>
      {/each}
    </div>
  {/each}
</div>

<style>
  /* An empty memory slot: the token's size, with the same 4 px line as the
     token's outline and stepped corners, so it reads as a cell of memory
     waiting for a byte (docs/design.md, corners). */
  .slot {
    --notch: 4px;
    flex: none;
    width: 32px;
    height: 32px;
    border: 4px solid var(--color-line);
    background: var(--color-card-2);
  }
  .slot.marker {
    border-color: var(--color-ink);
    background: var(--color-gold);
  }
</style>
