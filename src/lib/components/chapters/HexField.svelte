<script lang="ts">
  import Button from "$lib/components/ui/Button.svelte";

  interface Props {
    label: string;
    /** The bytes as the bench produced them, in hex. */
    produced: string;
    /** The learner's edit, or undefined to show the produced bytes. */
    value: string | undefined;
    onchange: (value: string | undefined) => void;
    rows?: number;
  }

  let { label, produced, value, onchange, rows = 3 }: Props = $props();
  const id = $props.id();

  /** Hex grouped in 4-byte words, the XDR unit, for reading and editing. */
  const grouped = (hex: string) =>
    hex
      .replace(/\s+/g, "")
      .replace(/(.{8})/g, "$1 ")
      .trim();
</script>

<div>
  <!-- The label row keeps its height whether or not the bytes are edited. -->
  <div class="flex h-8 items-center gap-4">
    <label class="px-label" for={id}>{label}</label>
    <span class="badge gold {value === undefined ? 'invisible' : ''}"
      >edited by you</span
    >
    <Button
      size="sm"
      class={value === undefined ? "invisible" : ""}
      onclick={() => onchange(undefined)}>Undo edits</Button
    >
  </div>
  <textarea
    {id}
    class="px-field w-full"
    {rows}
    spellcheck="false"
    autocomplete="off"
    value={value ?? grouped(produced)}
    oninput={(event) => onchange(event.currentTarget.value)}
  ></textarea>
</div>
