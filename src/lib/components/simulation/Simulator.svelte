<script lang="ts">
  import { Tabs } from "bits-ui";
  import { MediaQuery } from "svelte/reactivity";
  import Panel from "$lib/components/ui/Panel.svelte";
  import {
    advance,
    createDefaultServer,
    DEFAULT_CLIENT_SETTINGS,
    DEFAULT_PRESET,
    describeStep,
    INITIAL_PLAYBACK,
    isMessageEvent,
    pause,
    play,
    reset,
    runSimulation,
    seek,
    snapshotAt,
    stepBack,
    stepForward,
    type ClientSettings,
    type MessageEvent,
    type Playback,
    type ProcessEvent,
    type ScriptStep,
  } from "$lib/engine";
  import type { ServerState } from "$lib/engine/server/state";
  import { hex32 } from "$lib/protocols/xdr";
  import { sceneView } from "$lib/renderer/scene";
  import ClientSettingsForm from "./ClientSettingsForm.svelte";
  import ClientStatePanel from "./ClientStatePanel.svelte";
  import BytesPanel from "./BytesPanel.svelte";
  import PlaybackControls from "./PlaybackControls.svelte";
  import Scene from "./Scene.svelte";
  import ScriptEditor from "./ScriptEditor.svelte";
  import ServerSetup from "./ServerSetup.svelte";
  import ServerStatePanel from "./ServerStatePanel.svelte";
  import Timeline from "./Timeline.svelte";

  type SetupTab = "scenario" | "server" | "client";

  interface Props {
    // Inputs to the simulation. The event log is derived from them and
    // nothing else; playback only chooses which point of that log is on
    // screen. They are bindable so a chapter can check its task on them.
    server?: ServerState;
    clientSettings?: ClientSettings;
    script?: readonly ScriptStep[];
    /** Operations the scenario form offers; all of them when omitted. */
    ops?: readonly ScriptStep["op"][];
    /** Setup tabs to show, in order. */
    tabs?: readonly SetupTab[];
    showPresets?: boolean;
  }

  let {
    server = $bindable(createDefaultServer()),
    clientSettings = $bindable(DEFAULT_CLIENT_SETTINGS),
    script = $bindable(DEFAULT_PRESET.script),
    ops,
    tabs = ["scenario", "server", "client"],
    showPresets = true,
  }: Props = $props();

  let playback = $state.raw<Playback>(INITIAL_PLAYBACK);
  // svelte-ignore state_referenced_locally
  let tab = $state<string>(tabs[0] ?? "scenario");

  const reducedMotion = new MediaQuery(
    "(prefers-reduced-motion: reduce)",
    false,
  );

  const simulation = $derived(
    runSimulation({ server, client: clientSettings, script }),
  );
  const events = $derived(simulation.events);
  const snapshot = $derived(snapshotAt(simulation, playback.position));
  const view = $derived(sceneView(events, playback, reducedMotion.current));
  const stepLabels = $derived(script.map(describeStep));

  /** The message on the wire now, or the last one that crossed it. */
  const inspected = $derived.by((): MessageEvent | undefined => {
    const upTo =
      view.focus && view.focus.index >= playback.position
        ? view.focus.index
        : playback.position - 1;
    for (let i = Math.min(upTo, events.length - 1); i >= 0; i--) {
      const event = events[i]!;
      if (isMessageEvent(event)) return event;
    }
    return undefined;
  });

  const lastProcess = $derived.by((): ProcessEvent | undefined => {
    for (let i = playback.position - 1; i >= 0; i--) {
      const event = events[i]!;
      if (event.kind === "process") return event;
    }
    return undefined;
  });

  /** Every handle key the client held during the run, for choosing handles in new steps. */
  const handleKeys = $derived([
    ...new Set(
      events.flatMap((event) =>
        event.after.client.handles.map((handle) => handle.key),
      ),
    ),
  ]);

  const playing = $derived(playback.playing);
  $effect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      playback = advance(playback, events, now - last);
      last = now;
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  });

  /** Any change to the inputs reruns the scenario from the start. */
  function restart(update: () => void) {
    update();
    playback = reset(playback);
  }

  function appendStep(step: ScriptStep) {
    script = [...script, step];
    // Earlier events are unchanged, so playback continues into the new ones.
    playback = play(playback, events.length);
  }

  function onKeydown(event: KeyboardEvent) {
    if (
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      target.closest(
        "input, textarea, select, button, a, summary, [role='tab']",
      )
    )
      return;
    const length = events.length;
    const actions: Record<string, () => Playback> = {
      " ": () => (playback.playing ? pause(playback) : play(playback, length)),
      ArrowRight: () => stepForward(playback, length),
      ArrowLeft: () => stepBack(playback),
      Home: () => reset(playback),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    playback = action();
  }

  const TAB_LABELS: Record<SetupTab, () => string> = {
    scenario: () => "Scenario",
    server: () => "Server",
    client: () => "Client",
  };
</script>

<svelte:window onkeydown={onKeydown} />

<!-- The workbench regions in the template's order (docs/design.md, rule 4):
     the stage with its timeline, then controls and bytes, then the server's
     and the client's state. On a wide bench each pair shares a row. -->
<Scene {view} {snapshot} class="@6xl:col-span-8">
  {#snippet toolbar()}
    <PlaybackControls
      {playback}
      length={events.length}
      onchange={(next) => (playback = next)}
    />
  {/snippet}
</Scene>

<!-- Beside the stage the timeline takes the stage's height: its list is
     positioned in the body, so it never makes the row taller. Elsewhere it
     has a fixed height. Either way it scrolls inside. -->
<Panel
  title="Timeline"
  class="timeline-panel @6xl:col-span-4"
  bodyClass="relative h-80 @6xl:h-auto @6xl:flex-1"
>
  <div class="absolute inset-0 p-4">
    <Timeline
      {events}
      steps={stepLabels}
      position={playback.position}
      onseek={(position) =>
        (playback = seek(playback, position, events.length))}
    />
  </div>
</Panel>

{#if tabs.length > 0}
  <Tabs.Root
    bind:value={tab}
    class="controls-panel flex flex-col @4xl:col-span-6"
  >
    <Panel title="Setup" class="flex-1">
      {#snippet actions()}
        <Tabs.List class="flex gap-2">
          {#each tabs as name (name)}
            <Tabs.Trigger value={name} class="px-btn small"
              >{TAB_LABELS[name]()}</Tabs.Trigger
            >
          {/each}
        </Tabs.List>
      {/snippet}
      <Tabs.Content value="scenario">
        <ScriptEditor
          {script}
          {handleKeys}
          {ops}
          {showPresets}
          onreplace={(next) => restart(() => (script = next))}
          onappend={appendStep}
        />
      </Tabs.Content>
      <Tabs.Content value="server">
        <ServerSetup
          {server}
          onchange={(next) => restart(() => (server = next))}
        />
      </Tabs.Content>
      <Tabs.Content value="client">
        <ClientSettingsForm
          settings={clientSettings}
          onchange={(next) => restart(() => (clientSettings = next))}
        />
      </Tabs.Content>
    </Panel>
  </Tabs.Root>
{/if}

<BytesPanel
  class="@4xl:col-span-6"
  views={[
    {
      id: "message",
      label: "Message",
      message: inspected?.message,
      caption: inspected
        ? `${inspected.procedure} ${inspected.kind} · xid ${hex32(inspected.xid)} · decoded by the ${inspected.kind === "call" ? "server" : "client"}`
        : undefined,
      empty: "No message yet. Step forward to send the first call.",
    },
  ]}
/>

<details class="window state-view @4xl:col-span-6" open>
  <summary
    >Server <span
      >Event {playback.position} · Handles issued {snapshot.server.issued
        .length}</span
    ></summary
  >
  <div class="p-4">
    <ServerStatePanel server={snapshot.server} {lastProcess} />
  </div>
</details>
<details class="window state-view @4xl:col-span-6" open>
  <summary
    >Client <span
      >Event {playback.position} · Ports known {snapshot.client.ports
        .length}</span
    ></summary
  >
  <div class="p-4"><ClientStatePanel client={snapshot.client} /></div>
</details>
