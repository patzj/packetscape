<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Snapshot } from "$lib/engine";
  import { REGISTRATIONS } from "$lib/engine/server/state";
  import { hex32 } from "$lib/protocols/xdr";
  import type { PipeRun } from "$lib/renderer/pipes";
  import type { SceneView } from "$lib/renderer/scene";
  import Sprite from "$lib/renderer/Sprite.svelte";
  import { PIPE_PARTS, PIXEL_SCALE } from "$lib/renderer/sprites";
  import { packetLayers } from "$lib/renderer/packet";
  import { narrateEvent, procedureIcon } from "./describe-event";
  import Figure from "./Figure.svelte";
  import PacketLegend from "./PacketLegend.svelte";
  import PipeNetwork, { type PacketView } from "./PipeNetwork.svelte";
  import Stage from "./Stage.svelte";

  interface Props {
    view: SceneView;
    /** State shown in the scene: the snapshot at the playback position. */
    snapshot: Snapshot;
    /** Playback controls, shown below the floor. */
    toolbar: Snippet;
    /** Classes for the stage window, such as its place in the bench grid. */
    class?: string;
  }

  let { view, snapshot, toolbar, class: className = "" }: Props = $props();

  // Only the network occupies the pipe grid. The centered service slots
  // are two tile rows apart, with the client on the middle row.
  const CELL = PIPE_PARTS.size * PIXEL_SCALE;
  const ROWS = 7;
  const SERVICE_ROWS = [1, 3, 5] as const;
  const TRUNK_ROW = 3;
  const SLOT = 56;
  const PLATE_WIDTH = 128;
  let width = $state(0);
  const cols = $derived(Math.max(5, Math.floor(width / CELL)));
  const busCol = $derived(Math.max(2, cols - 4));
  const runs = $derived(
    SERVICE_ROWS.map((row): PipeRun =>
      row === TRUNK_ROW
        ? [
            [0, TRUNK_ROW],
            [cols - 1, row],
          ]
        : [
            [0, TRUNK_ROW],
            [busCol, TRUNK_ROW],
            [busCol, row],
            [cols - 1, row],
          ],
    ),
  );

  const message = $derived(view.message);
  const route = $derived(
    message
      ? REGISTRATIONS.findIndex((entry) => entry.port === message.event.port)
      : -1,
  );
  const connections = $derived(new Set(snapshot.client.connections));
  // A service's slot is highlighted while its TCP connection is open or a
  // packet is on its pipe.
  const open = $derived(
    REGISTRATIONS.map(
      (entry, index) => connections.has(entry.port) || index === route,
    ),
  );
  const packets = $derived(
    message && route >= 0
      ? [
          {
            key: `${message.event.index}`,
            run: route,
            at:
              message.direction === "right"
                ? message.position
                : 1 - message.position,
            bytes: message.event.message.bytes.length,
            layers: packetLayers(
              message.event.message.fields,
              message.event.message.bytes.length,
            ),
            icon: procedureIcon(message.event.procedure),
            label: `${message.event.procedure} ${message.event.kind}`,
          } satisfies PacketView,
        ]
      : [],
  );

  const caption = $derived(
    view.focus
      ? narrateEvent(view.focus)
      : "Press play or step forward to start the scenario.",
  );
  /** Who acted: the server for its own work and replies, else the client. */
  const speaker = $derived(
    view.focus &&
      (view.focus.kind === "process" ||
        view.focus.kind === "reply" ||
        view.focus.kind === "server-edit")
      ? "Server"
      : "Client",
  );
  const SERVICE_SPRITES = {
    Portmapper: { sprite: "Portmapper", clip: () => view.portmapper },
    MOUNT: { sprite: "MOUNT", clip: () => view.mount },
    NFS: { sprite: "NFS service", clip: () => view.nfs },
  } as const;
</script>

<Stage
  title="Service connections"
  {toolbar}
  class="service-scene {className}"
  meta={snapshot.client.awaiting
    ? `Client awaiting ${hex32(snapshot.client.awaiting.xid)}`
    : "Client idle"}
>
  {#snippet legend()}<PacketLegend />{/snippet}
  {#snippet actors()}
    <Figure label="Client">
      <Sprite
        name="Client"
        clip={view.client}
        time={view.timeMs}
        settled={view.settled}
        label="Client"
      />
    </Figure>
    <div class="service-wire" bind:clientWidth={width}>
      <PipeNetwork {cols} rows={ROWS} {runs} {packets} />
    </div>
  {/snippet}
  {#snippet host()}
    <div class="flex flex-col gap-2">
      {#each REGISTRATIONS as registration, index (registration.port)}
        {@const entry = SERVICE_SPRITES[registration.service]}
        <div class="flex items-center gap-4">
          <span
            class="notched flex items-center justify-center border-2 [--notch:2px] {open[
              index
            ]
              ? 'border-cyan-sh bg-cyan-tint'
              : 'border-transparent'}"
            style:width="{SLOT}px"
            style:height="{SLOT}px"
            title={open[index]
              ? `TCP connection to port ${registration.port} open`
              : undefined}
          >
            <Sprite
              name={entry.sprite}
              size="small"
              clip={entry.clip()}
              time={view.timeMs}
              settled={view.settled}
              label="{registration.service}, port {registration.port}"
            />
          </span>
          <span class="text-[20px] leading-5" style:width="{PLATE_WIDTH}px">
            {registration.service}
            <span class="block text-[18px] text-soft"
              >port {registration.port}</span
            >
          </span>
        </div>
      {/each}
    </div>
    <Figure label="Server">
      <Sprite
        name="Server"
        clip={view.server}
        time={view.timeMs}
        settled={view.settled}
        label="Server"
      />
    </Figure>
  {/snippet}
  {#snippet signal()}
    {#if view.error}
      <Sprite
        name="Error"
        clip={view.error}
        time={view.timeMs}
        settled={view.settled}
        label="Error status"
      />
    {:else if view.handle}
      <Sprite
        name="File handle"
        clip={view.handle}
        time={view.timeMs}
        settled={view.settled}
        label="Handle issued"
      />
    {/if}
  {/snippet}
  {#snippet status()}
    <p><span class="px-heading">{speaker}:</span> {caption}</p>
  {/snippet}
</Stage>
