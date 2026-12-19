<script lang="ts" module>
  import type { XdrField } from "$lib/protocols/xdr";

  /** Bytes with the field tree a decoder or encoder recorded for them. */
  import { isErrorByte, type ByteError } from "$lib/renderer/byte-error";

  export interface InspectedBytes extends ByteError {
    readonly bytes: Uint8Array;
    readonly fields: readonly XdrField[];
    /** Why decoding stopped, when it did. */
    readonly error?: string;
  }
</script>

<script lang="ts">
  import StatusLine from "$lib/components/ui/StatusLine.svelte";
  import { byteColors, type ByteColor } from "$lib/renderer/byte-colors";

  interface Props {
    message?: InspectedBytes;
    /** One line naming what is shown, such as the procedure and xid. */
    caption?: string;
    /** Shown when there is nothing to inspect. */
    empty?: string;
    /** Bytes per line, a whole number of 4-byte XDR words. A chapter can
        match its stage's rows, so both views break lines at the same bytes. */
    bytesPerRow?: number;
    onfieldselect?: (message: InspectedBytes, field: XdrField) => void;
  }

  let {
    message,
    caption,
    empty = "Nothing to inspect yet.",
    bytesPerRow = 16,
    onfieldselect,
  }: Props = $props();

  const XDR_UNIT = 4;
  /** Large READ replies are shown in part unless asked, to keep the page responsive. */
  const DEFAULT_LIMIT = 2048;
  /** Tints matching the byte sprites' hues. */
  const TINTS: Record<ByteColor, string> = {
    0: "bg-cyan-tint",
    1: "bg-blue-tint",
    2: "bg-vio-tint",
    3: "bg-green-tint",
    padding: "bg-card-2 text-mute",
    marker: "bg-gold-tint text-ink",
    none: "",
  };

  interface FlatField {
    readonly field: XdrField;
    readonly depth: number;
    readonly id: number;
    readonly parents: readonly XdrField[];
  }

  const uid = $props.id();
  // Raw state: the message and field are compared by identity with the
  // props, which a deep $state proxy would break.
  let selection = $state.raw<{ message: InspectedBytes; field: XdrField }>();
  let hover = $state.raw<{ message: InspectedBytes; field: XdrField }>();
  let showAll = $state(false);
  let hexView = $state<HTMLDivElement>();
  let treeView = $state<HTMLUListElement>();

  const selected = $derived(
    selection && selection.message === message ? selection.field : undefined,
  );
  const hovered = $derived(
    hover && hover.message === message ? hover.field : undefined,
  );

  const flat = $derived.by(() => {
    const out: FlatField[] = [];
    const walk = (
      fields: readonly XdrField[],
      depth: number,
      parents: readonly XdrField[],
    ) => {
      for (const field of fields) {
        out.push({ field, depth, id: out.length, parents });
        walk(field.children, depth + 1, [...parents, field]);
      }
    };
    walk(message?.fields ?? [], 0, []);
    return out;
  });
  const idOf = $derived(new Map(flat.map((entry) => [entry.field, entry.id])));
  const selectedParents = $derived(
    new Set(flat.find((entry) => entry.field === selected)?.parents ?? []),
  );

  /** For each byte, the deepest field that contains it. */
  const deepest = $derived.by(() => {
    const length = message?.bytes.length ?? 0;
    const out: (XdrField | undefined)[] = new Array(length);
    for (const { field } of flat) {
      const end = Math.min(field.offset + field.length, length);
      for (let i = field.offset; i < end; i++) out[i] = field;
    }
    return out;
  });
  const colors = $derived(
    byteColors(message?.fields ?? [], message?.bytes.length ?? 0),
  );

  // Keep complete XDR words together, leaving room for the offset,
  // word separators and a scrollbar. Use the requested size at prerender.
  let width = $state(0);
  const rowBytes = $derived.by(() => {
    const requested = Math.max(
      XDR_UNIT,
      bytesPerRow - (bytesPerRow % XDR_UNIT),
    );
    if (!width || width >= 456) return requested;
    return Math.min(requested, width >= 264 ? 8 : XDR_UNIT);
  });
  const showAscii = $derived(width >= (rowBytes <= 8 ? 368 : 640));
  /** Offsets of the 4-byte groups within a line. */
  const groups = $derived(
    Array.from({ length: rowBytes / XDR_UNIT }, (_, index) => index * XDR_UNIT),
  );

  const limit = $derived(showAll ? Infinity : DEFAULT_LIMIT);
  const rows = $derived.by(() => {
    const bytes = message?.bytes ?? new Uint8Array(0);
    const shown = Math.min(bytes.length, limit);
    const out: number[] = [];
    for (let offset = 0; offset < shown; offset += rowBytes) out.push(offset);
    return out;
  });

  const inRange = (field: XdrField | undefined, offset: number) =>
    field !== undefined &&
    offset >= field.offset &&
    offset < field.offset + field.length;

  function select(field: XdrField, from: "tree" | "bytes") {
    if (!message) return;
    selection = { message, field };
    onfieldselect?.(message, field);
    if (field.offset >= limit) showAll = true;
    // Bring the linked view to the selection after the DOM updates.
    queueMicrotask(() => {
      if (from === "tree") {
        hexView
          ?.querySelector(
            `[data-row="${field.offset - (field.offset % rowBytes)}"]`,
          )
          ?.scrollIntoView({ block: "nearest" });
      } else {
        treeView
          ?.querySelector(`#${uid}-field-${idOf.get(field)}`)
          ?.scrollIntoView({ block: "nearest" });
      }
    });
  }

  function selectByte(offset: number) {
    const field = deepest[offset];
    if (field) select(field, "bytes");
  }

  const hex = (value: number) => value.toString(16).padStart(2, "0");
  const ascii = (value: number) =>
    value >= 0x20 && value < 0x7f ? String.fromCharCode(value) : "·";
</script>

<!-- Keep short values compact. Bound the hex and tree separately so a
     long message never puts the field list beyond a page of hex. -->
<div bind:clientWidth={width} class="@container flex flex-1 flex-col gap-2">
  <div class="flex min-h-6 min-w-0 flex-none flex-wrap gap-x-4 wrap-anywhere">
    {#if message}
      {#if message.error}
        <StatusLine error="Decode stopped: {message.error}" />
      {:else if caption}
        <span class="text-soft">{caption}</span>
      {/if}
      <span class="flex-none text-mute">{message.bytes.length} bytes</span>
      <!-- The selection, or a hint where it will show. -->
      {#if selected}
        <span class="ml-auto flex-none bg-gold px-2 text-ink"
          >{selected.name} · offset {selected.offset} · {selected.length} B</span
        >
      {:else}
        <span class="ml-auto flex-none text-mute">Select a field or a byte</span
        >
      {/if}
    {:else}
      <span class="text-mute">{empty}</span>
    {/if}
  </div>

  {#if message}
    <div
      class="flex min-h-0 flex-col gap-2 @min-[64rem]:flex-row @min-[64rem]:items-start"
    >
      <div
        bind:this={hexView}
        class="px-inset max-h-[164px] @min-[64rem]:max-h-80 overflow-auto bg-slot p-2 @min-[64rem]:flex-none"
        aria-label="Hex bytes"
      >
        {#each rows as rowOffset (rowOffset)}
          <div class="flex gap-4 whitespace-pre" data-row={rowOffset}>
            <span class="text-mute select-none"
              >{rowOffset.toString(16).padStart(4, "0")}</span
            >
            <span class="flex gap-2">
              {#each groups as group (group)}
                {@const wholeWord =
                  message.errorOffset === rowOffset + group &&
                  message.errorLength === XDR_UNIT}
                <span
                  class="flex"
                  class:outline-2={wholeWord}
                  class:-outline-offset-2={wholeWord}
                  class:outline-red={wholeWord}
                >
                  {#each { length: XDR_UNIT }, i (i)}
                    {@const offset = rowOffset + group + i}
                    {#if offset < message.bytes.length && offset < limit}
                      {@const field = deepest[offset]}
                      {@const failed =
                        !wholeWord && isErrorByte(offset, message)}
                      <!-- Bytes are a pointer shortcut; the field tree is the keyboard path to the same selection. -->
                      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
                      <span
                        class="cursor-pointer px-1 {inRange(selected, offset)
                          ? 'bg-gold text-ink'
                          : inRange(hovered, offset)
                            ? 'bg-hi'
                            : TINTS[colors.bytes[offset] ?? 'none']} {failed
                          ? 'outline-2 -outline-offset-2 outline-red'
                          : ''}"
                        title={field
                          ? `${offset}: ${field.name}`
                          : String(offset)}
                        onclick={() => selectByte(offset)}
                        onmouseenter={() =>
                          field && message && (hover = { message, field })}
                        onmouseleave={() => (hover = undefined)}
                        >{hex(message.bytes[offset]!)}</span
                      >
                    {:else}
                      <span class="px-1 text-transparent">··</span>
                    {/if}
                  {/each}
                </span>
              {/each}
            </span>
            <span class="text-mute" hidden={!showAscii} aria-hidden="true"
              >{Array.from(
                message.bytes.subarray(
                  rowOffset,
                  Math.min(rowOffset + rowBytes, limit),
                ),
                ascii,
              ).join("")}</span
            >
          </div>
        {:else}
          <p class="text-mute">No bytes.</p>
        {/each}
        {#if message.bytes.length > limit}
          <button
            type="button"
            class="mt-2 text-blue-ink underline"
            onclick={() => (showAll = true)}
          >
            Showing {limit} of {message.bytes.length} bytes. Show all
          </button>
        {/if}
        <!-- A full line, invisible and without height, gives the view a full
           line's width even with nothing to show, so the hex column keeps its
           size beside the field tree. -->
        <div
          class="invisible flex h-0 gap-4 overflow-hidden whitespace-pre"
          aria-hidden="true"
        >
          <span>0000</span>
          <span class="flex gap-2">
            {#each groups as group (group)}
              <span class="flex">
                {#each { length: XDR_UNIT }, i (i)}<span class="px-1">00</span
                  >{/each}
              </span>
            {/each}
          </span>
          <span hidden={!showAscii}>{"·".repeat(rowBytes)}</span>
        </div>
      </div>

      <ul
        bind:this={treeView}
        class="px-inset max-h-[196px] min-w-0 @min-[64rem]:max-h-80 overflow-auto bg-slot @min-[64rem]:flex-1"
        aria-label="Decoded fields"
      >
        {#each flat as entry (entry.id)}
          {@const field = entry.field}
          {@const isSelected = field === selected}
          <li id="{uid}-field-{entry.id}">
            <button
              type="button"
              class="flex h-6 w-full items-center gap-2 pr-2 text-left whitespace-nowrap hover:bg-gold-tint
            {isSelected
                ? 'bg-gold text-ink hover:bg-gold [&_span]:text-ink'
                : selectedParents.has(field)
                  ? 'bg-card-2'
                  : ''}"
              style:padding-left="{8 + entry.depth * 16}px"
              aria-pressed={isSelected}
              onclick={() => select(field, "tree")}
              onmouseenter={() => message && (hover = { message, field })}
              onmouseleave={() => (hover = undefined)}
              onfocus={() => message && (hover = { message, field })}
              onblur={() => (hover = undefined)}
            >
              <span
                class="size-2 flex-none {TINTS[
                  colors.fields.get(field) ?? 'none'
                ].split(' ')[0]} outline-2 outline-ink"
                aria-hidden="true"
              ></span>
              <span>{field.name}</span>
              <span class="text-mute">{field.type}</span>
              {#if field.value}<span class="truncate text-cyan-ink"
                  >{field.value}</span
                >{/if}
              <span class="ml-auto flex-none pl-2 text-mute tabular-nums"
                >{field.offset}+{field.length}</span
              >
            </button>
          </li>
        {/each}
      </ul>
    </div>
  {/if}
</div>
