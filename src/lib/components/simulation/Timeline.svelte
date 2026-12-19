<script lang="ts">
  import type { SimEvent } from "$lib/engine";
  import { hex32 } from "$lib/protocols/xdr";
  import { eventOk, summarizeEvent } from "./describe-event";

  interface Props {
    events: readonly SimEvent[];
    /** Description of each script step, by index. */
    steps: readonly string[];
    position: number;
    onseek: (position: number) => void;
  }

  let { events, steps, position, onseek }: Props = $props();

  let list = $state<HTMLOListElement>();
  let visibleHeight = $state(0);

  const count = (n: number, noun: string) =>
    `${n} ${noun}${n === 1 ? "" : "s"}`;
  /** The last event played, shown at the right of the caption line. */
  const current = $derived(position > 0 ? events[position - 1] : undefined);

  const MARKS: Record<SimEvent["kind"], string> = {
    connect: "⇄",
    call: "»",
    process: "*",
    reply: "«",
    "server-edit": "✎",
    "client-note": "!",
  };

  // Keep the current event visible without scrolling the page itself.
  $effect(() => {
    const current = list?.querySelector<HTMLElement>(
      `[data-index="${position - 1}"]`,
    );
    if (!list || !current || !visibleHeight) return;
    // The list is positioned, so offsetTop is measured from its top edge.
    const top = current.offsetTop;
    if (
      top < list.scrollTop + 24 ||
      top + current.offsetHeight > list.scrollTop + visibleHeight
    ) {
      list.scrollTop = top - visibleHeight / 2;
    }
  });
</script>

<!-- Laid out like every data view (docs/design.md, rule 7): a caption line
     with the selection or a hint at its right, then a well that scrolls
     inside. Steps are parent rows and their events sit 16 px in, as fields
     do in the field tree; a step's row stays at the top while its events
     scroll under it. -->
<div class="flex h-full flex-col gap-2">
  <div class="flex min-h-6 flex-wrap items-center gap-x-2">
    {#if events.length === 0}
      <span class="text-mute"
        >No events yet. Add a step in the Scenario tab.</span
      >
    {:else}
      <span>{count(steps.length, "step")}</span>
      <span class="text-mute">{count(events.length, "event")}</span>
      {#if current}
        <span class="ml-auto flex-none bg-gold px-2 text-ink"
          >event {position} · step {current.step + 1}</span
        >
      {:else}
        <span class="ml-auto flex-none text-mute">Select to seek</span>
      {/if}
    {/if}
  </div>

  <ol
    bind:this={list}
    bind:clientHeight={visibleHeight}
    class="px-inset relative min-h-0 flex-1 overflow-y-auto bg-slot"
    aria-label="Message timeline"
  >
    {#each events as event (event.index)}
      {#if event.index === 0 || events[event.index - 1]?.step !== event.step}
        <li
          class="sticky top-0 z-10 flex h-6 items-center gap-2 bg-slot px-2 whitespace-nowrap"
          aria-hidden="true"
        >
          <span class="flex-none text-mute">Step {event.step + 1}</span>
          <span class="truncate">{steps[event.step] ?? ""}</span>
        </li>
      {/if}
      {@const ok = eventOk(event)}
      {@const isCurrent = event.index === position - 1}
      {@const future = event.index >= position}
      <li>
        <button
          type="button"
          class="flex min-h-7 w-full items-start gap-2 py-0.5 pr-2 pl-2 text-left hover:bg-gold-tint
          {isCurrent
            ? 'bg-gold text-ink hover:bg-gold [&_span]:text-ink'
            : ''} {future ? 'text-mute' : ''}"
          data-index={event.index}
          aria-current={isCurrent ? "step" : undefined}
          onclick={() => onseek(event.index + 1)}
        >
          <span class="w-7 shrink-0 text-right text-mute tabular-nums"
            >{event.index + 1}</span
          >
          <span class="w-3 shrink-0 text-center text-mute" aria-hidden="true"
            >{MARKS[event.kind]}</span
          >
          <span
            class="min-w-0 flex-1 wrap-anywhere {ok === false
              ? 'text-red-ink'
              : ok
                ? 'text-green-ink'
                : ''}"
            title={summarizeEvent(event)}
          >
            {summarizeEvent(event)}
          </span>
          {#if event.kind === "call" || event.kind === "reply"}
            <span class="shrink-0 text-mute">{hex32(event.xid)}</span>
          {/if}
        </button>
      </li>
    {/each}
  </ol>
</div>
