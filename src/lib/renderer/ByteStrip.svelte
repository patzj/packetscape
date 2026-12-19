<script lang="ts" module>
  /** Bytes drawn as tiles: two rows of four XDR words, so the strip never changes size. */
  export const STRIP_BYTES = 32;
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

  const WORDS = STRIP_BYTES / 4;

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

<ol
  class="grid h-[120px] grid-cols-4 content-start gap-x-4 gap-y-2"
  aria-label="Bytes"
>
  {#each { length: WORDS }, word (word)}
    <li class="flex gap-1">
      {#each { length: 4 }, i (i)}
        {@const offset = word * 4 + i}
        {#if offset < bytes.length}
          {@const color = colors[offset] ?? "none"}
          <span class="flex w-8 flex-col items-center" title="byte {offset}">
            {#if color === "marker"}
              <span class="size-8 border-4 border-ink bg-gold"></span>
            {:else}
              <Sprite name={SPRITES[color]} />
            {/if}
            <span
              class="h-6 px-1 {offset === errorOffset
                ? 'bg-red-tint'
                : color === 'padding'
                  ? 'text-mute'
                  : ''}">{bytes[offset]!.toString(16).padStart(2, "0")}</span
            >
          </span>
        {:else}
          <!-- An empty position: a faint slot, so the strip always shows
               its full width and short values do not sit off to one side. -->
          <span class="flex w-8 flex-col items-center" aria-hidden="true">
            <span class="size-8 border-2 border-line"></span>
          </span>
        {/if}
      {/each}
    </li>
  {/each}
</ol>
