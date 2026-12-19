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
  import Stage, { FLOOR_HEIGHT } from "./Stage.svelte";

  interface Props {
    view: SceneView;
    /** State shown in the scene: the snapshot at the playback position. */
    snapshot: Snapshot;
    /** Playback controls, shown above the floor. */
    toolbar: Snippet;
    /** Classes for the stage window, such as its place in the bench grid. */
    class?: string;
  }

  let { view, snapshot, toolbar, class: className = "" }: Props = $props();

  // The scene is a grid of pipe-tile cells. The client stands on the left.
  // The server host is a zone on the right, edge to edge, with one slot per
  // service; every slot has the same size, so services of different sprite
  // sizes still line up. A pipe runs from the client to each slot, and the
  // trunk takes all the width left over, so packets travel as far as the
  // stage allows.
  const CELL = PIPE_PARTS.size * PIXEL_SCALE;
  /** Seven rows hold the three 56 px service slots with 8 px between them. */
  const ROWS = 7;
  /** Grid row of each service endpoint, top to bottom. */
  const SERVICE_ROWS = [1, 3, 5] as const;
  const TRUNK_ROW = 3;
  /** The grid is centred on the floor; the host zone reaches past it to the
      floor's top and bottom edges by this much. */
  const FLOOR_MARGIN = (FLOOR_HEIGHT - ROWS * CELL) / 2;
  /** Columns from the endpoints to the right edge: sprite, label and server. */
  const HOST_COLS = 13;
  /** The client's columns; the trunk starts right after them. */
  const CLIENT_COLS = 4;
  /** Narrowest grid that keeps a bend between trunk and endpoints: it fits
      the stage in a 1280 px window. Narrower stages scroll sideways. */
  const MIN_COLS = 22;
  /** A service slot, in screen pixels. The Portmapper, MOUNT and NFS
      sprites share a 40-pixel canvas and are drawn at the sprite set's small
      size (1×, 40 px), so all three show at the same size; the slot adds its
      2 px line and 6 px of room. */
  const SLOT = 56;
  /** Room between the host zone's edge and the slots. */
  const SLOT_INSET = 16;
  /** The stage floor's side padding (Stage.svelte, px-8). */
  const FLOOR_PADDING = 32;
  /** Service name plates share one width so the three rows line up. */
  const PLATE_WIDTH = 128;
  /** The Server sprite's slot (an actor figure, w-32). */
  const ACTOR_WIDTH = 128;

  let width = $state(0);
  const cols = $derived(Math.max(MIN_COLS, Math.floor(width / CELL)));
  /** First column of the service endpoints' sprites. */
  const serviceCol = $derived(cols - HOST_COLS);
  /** The column where the trunk branches to the endpoints. */
  const busCol = $derived(Math.max(CLIENT_COLS + 2, serviceCol - 4));
  const runs = $derived(
    SERVICE_ROWS.map((row): PipeRun =>
      row === TRUNK_ROW
        ? [
            [CLIENT_COLS, TRUNK_ROW],
            [serviceCol - 1, row],
          ]
        : [
            [CLIENT_COLS, TRUNK_ROW],
            [busCol, TRUNK_ROW],
            [busCol, row],
            [serviceCol - 1, row],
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

  /** The Server stands centred in the host zone's free space, between the
      name plates and the floor's right edge, on a whole sprite pixel. */
  const serverLeft = $derived.by(() => {
    const platesEnd = serviceCol * CELL + SLOT_INSET + SLOT + 16 + PLATE_WIDTH;
    const zoneEnd = Math.max(width, cols * CELL) + FLOOR_PADDING;
    const left = (platesEnd + zoneEnd) / 2 - ACTOR_WIDTH / 2;
    return Math.round(left / PIXEL_SCALE) * PIXEL_SCALE;
  });

  /** Places a block on the grid, in screen pixels. */
  const at = (col: number, top: number) => `left:${col * CELL}px;top:${top}px`;
  /** Top of a 128 px actor sprite centred on a grid row. */
  const actorTop = (row: number) => row * CELL + CELL / 2 - 64;
</script>

<Stage
  {toolbar}
  class={className}
  meta={snapshot.client.awaiting
    ? `Client awaiting ${hex32(snapshot.client.awaiting.xid)}`
    : "Client idle"}
>
  {#snippet legend()}<PacketLegend />{/snippet}
  {#snippet actors()}
    <div
      class="flex h-full min-w-0 flex-1 items-center"
      bind:clientWidth={width}
    >
      <PipeNetwork {cols} rows={ROWS} {runs} {packets}>
        <div class="absolute" style={at(0, actorTop(TRUNK_ROW))}>
          <Figure label="Client">
            <Sprite
              name="Client"
              clip={view.client}
              time={view.timeMs}
              settled={view.settled}
              label="Client"
            />
          </Figure>
        </div>

        <!-- The server host: a zone from the top of the floor to the
             bottom. The pipes' end caps sit on its edge like sockets. -->
        <!-- Its edge is where the pipes' end caps finish, so their flanges
             show in full, like the client end. It reaches past the grid to
             the floor's right edge: the grid is whole cells, and the floor's
             padding is 32 px. -->
        <div
          class="absolute border-l-4 border-ink bg-card"
          style:top="{-FLOOR_MARGIN}px"
          style:bottom="{-FLOOR_MARGIN}px"
          style:left="{serviceCol * CELL}px"
          style:right="{-(Math.max(0, width - cols * CELL) + FLOOR_PADDING)}px"
          role="group"
          aria-label="Server host"
        ></div>
        {#each REGISTRATIONS as registration, index (registration.port)}
          {@const entry = SERVICE_SPRITES[registration.service]}
          {@const row = SERVICE_ROWS[index]!}
          <div
            class="absolute flex items-center gap-4"
            style={at(serviceCol, row * CELL + CELL / 2 - SLOT / 2)}
            style:margin-left="{SLOT_INSET}px"
          >
            <span
              class="px-inset flex items-center justify-center bg-paper {open[
                index
              ]
                ? 'border-cyan-sh'
                : ''}"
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
            <span class="plate leading-5" style:width="{PLATE_WIDTH}px">
              {registration.service}
              <span class="block text-mute">port {registration.port}</span>
            </span>
          </div>
        {/each}
        <div
          class="absolute"
          style:left="{serverLeft}px"
          style:top="{actorTop(TRUNK_ROW)}px"
        >
          <Figure label="Server">
            <Sprite
              name="Server"
              clip={view.server}
              time={view.timeMs}
              settled={view.settled}
              label="Server"
            />
          </Figure>
        </div>
      </PipeNetwork>
    </div>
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
