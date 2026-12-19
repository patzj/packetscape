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
    if (!list || !current) return;
    // The list is positioned, so offsetTop is measured from its top edge.
    const top = current.offsetTop;
    if (
      top < list.scrollTop ||
      top + current.offsetHeight > list.scrollTop + list.clientHeight
    ) {
      list.scrollTop = top - list.clientHeight / 2;
    }
  });
</script>

<ol
  bind:this={list}
  class="relative h-full overflow-y-auto pr-1"
  aria-label="Message timeline"
>
  {#each events as event (event.index)}
    {#if event.index === 0 || events[event.index - 1]?.step !== event.step}
      <li
        class="sticky top-0 z-10 h-8 truncate border-b-2 border-line bg-card px-1 pt-2 tracking-wide text-mute uppercase"
        aria-hidden="true"
      >
        Step {event.step + 1}: {steps[event.step] ?? ""}
      </li>
    {/if}
    {@const ok = eventOk(event)}
    {@const current = event.index === position - 1}
    {@const future = event.index >= position}
    <li>
      <button
        type="button"
        class="flex h-6 w-full items-center gap-2 px-1 text-left whitespace-nowrap hover:bg-gold-tint
          {current
          ? 'bg-gold text-ink hover:bg-gold [&_span]:text-ink'
          : ''} {future ? 'opacity-45' : ''}"
        data-index={event.index}
        aria-current={current ? "step" : undefined}
        onclick={() => onseek(event.index + 1)}
      >
        <span class="w-7 shrink-0 text-right text-mute tabular-nums"
          >{event.index + 1}</span
        >
        <span class="w-3 shrink-0 text-center text-mute" aria-hidden="true"
          >{MARKS[event.kind]}</span
        >
        <span
          class="min-w-0 flex-1 truncate {ok === false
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
  {:else}
    <li class="text-mute">The scenario has no steps yet.</li>
  {/each}
</ol>
