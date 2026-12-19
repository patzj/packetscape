<script lang="ts">
  import type { ChapterInfo } from "$lib/chapters";
  import {
    runSession,
    type SessionInput,
    type SessionRun,
  } from "$lib/chapters/sessions";
  import type { Step } from "$lib/chapters/types";
  import Simulator from "$lib/components/simulation/Simulator.svelte";
  import type { ScriptStep } from "$lib/engine";
  import ChapterShell from "./ChapterShell.svelte";

  interface Props {
    chapter: ChapterInfo;
    steps: readonly Step<SessionInput, SessionRun>[];
    /** Operations the scenario form offers; all of them when omitted. */
    ops?: readonly ScriptStep["op"][];
    tabs?: readonly ("scenario" | "server" | "client")[];
    /** Offer the preset scenarios. */
    presets?: boolean;
    /** Minimum height of the state panels; see Simulator. */
    stateHeight?: number;
  }

  let {
    chapter,
    steps,
    ops,
    tabs,
    presets = false,
    stateHeight,
  }: Props = $props();

  // The step's starting session, which the learner then edits.
  let index = $state(0);
  // svelte-ignore state_referenced_locally
  let script = $state.raw(steps[0]!.start.script);
  // svelte-ignore state_referenced_locally
  let server = $state.raw(steps[0]!.start.server);
  // svelte-ignore state_referenced_locally
  let client = $state.raw(steps[0]!.start.client);

  const step = $derived(steps[index]!);
  const run = $derived(runSession({ script, server, client }));
  const result = $derived(step.task?.check(run));

  function goTo(next: number) {
    const start = steps[next]!.start;
    index = next;
    script = start.script;
    server = start.server;
    client = start.client;
  }
</script>

<ChapterShell
  {chapter}
  {steps}
  {index}
  onstep={goTo}
  {result}
  arrowKeys={false}
>
  {#snippet bench()}
    {#key index}
      <Simulator
        bind:script
        bind:server
        bind:clientSettings={client}
        {ops}
        {tabs}
        showPresets={presets}
        {stateHeight}
      />
    {/key}
  {/snippet}
</ChapterShell>
