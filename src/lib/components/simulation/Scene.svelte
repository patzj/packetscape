<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Snapshot } from "$lib/engine";
  import { REGISTRATIONS } from "$lib/engine/server/state";
  import { hex32 } from "$lib/protocols/xdr";
  import type { PipeRun } from "$lib/renderer/pipes";
  import { serviceLayout, type SceneView } from "$lib/renderer/scene";
  import Sprite from "$lib/renderer/Sprite.svelte";
  import { asset } from "$app/paths";
  import { DOTTED_PARTS, SPRITE_ROOT } from "$lib/renderer/sprites";
  import DottedPath from "./DottedPath.svelte";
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

  // The network is one trunk from the client to the server machine, on the
  // middle of seven tile rows. The server receives every call and
  // dispatches it to a service; that hand-off happens inside the host, so it
  // runs on a dotted path, not on pipe: a stem from the server, a spine, and
  // a branch to each service's slot. The slots sit two rows apart (56 px
  // slot, 8 px gap), so their centres meet the path's rows 1, 3 and 5.
  const ROWS = 7;
  const TRUNK_ROW = 3;
  const SLOT = 56;
  const SLOT_GAP = 8;
  const PLATE_WIDTH = 128;
  const SERVICE_ROWS = [1, 3, 5] as const;
  let width = $state(0);
  const { cols, pathCols, spine } = $derived(serviceLayout(width));
  /** One route per service, from the server's edge to its slot. */
  const routes = $derived(
    SERVICE_ROWS.map<PipeRun>((row) =>
      row === TRUNK_ROW
        ? [
            [0, TRUNK_ROW],
            [pathCols - 1, row],
          ]
        : [
            [0, TRUNK_ROW],
            [spine, TRUNK_ROW],
            [spine, row],
            [pathCols - 1, row],
          ],
    ),
  );

  const runs = $derived<PipeRun[]>([
    [
      [0, TRUNK_ROW],
      [cols - 1, TRUNK_ROW],
    ],
  ]);

  const message = $derived(view.message);
  const route = $derived(
    message
      ? REGISTRATIONS.findIndex((entry) => entry.port === message.event.port)
      : -1,
  );
  const connections = $derived(new Set(snapshot.client.connections));
  // A service's slot is highlighted while its TCP connection is open or a
  // packet to or from its port is on the trunk.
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
            run: 0,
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

  // The hand-off packet runs the dotted route to the service it serves,
  // and back along it with the results. The view's position is measured
  // from the server, so a return runs the route in reverse.
  const handoffService = $derived(
    view.handoff
      ? REGISTRATIONS.findIndex(
          (entry) => entry.service === view.handoff!.service,
        )
      : -1,
  );
  const handoffReturns = $derived(view.handoff?.direction === "out");
  const orbUrl = asset(
    `${SPRITE_ROOT}${DOTTED_PARTS.packet}` as Parameters<typeof asset>[0],
  );
  const handoffProgress = $derived(
    view.handoff
      ? handoffReturns
        ? 1 - view.handoff.position
        : view.handoff.position
      : 0,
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
  bind:floorWidth={width}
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
    <div class="service-wire">
      <span class="absolute inset-x-0 top-4 text-center text-mute">Network</span
      >
      <PipeNetwork {cols} rows={ROWS} {runs} {packets} />
    </div>
  {/snippet}
  {#snippet host()}
    <Figure label="Server">
      <Sprite
        name="Server"
        clip={view.server}
        time={view.timeMs}
        settled={view.settled}
        label="Server"
      />
    </Figure>
    <!-- The server's hand-off to its services. The left margin spans the
         host's gap and the server art's 16 px transparent edge, so the first
         dot sits one dot gap from the visible server. The right margin spans
         the gap to the slots. -->
    <div class="-mr-4 -ml-8 flex-none">
      <DottedPath
        cols={pathCols}
        rows={ROWS}
        {routes}
        selected={handoffService}
        progress={handoffProgress}
        reverse={handoffReturns}
      >
        <!-- The procedure going in, the kind of result coming back; the
             path's own packet with a label when no sprite shows it. -->
        {#snippet rider()}
          {@const shown = view.handoff?.rider}
          {#if shown?.sprite}
            <Sprite name={shown.sprite} size={shown.size} />
          {:else}
            <span
              class="orb absolute inset-0"
              style:background-image="url({orbUrl})"
            ></span>
            {#if shown?.label}
              <span class="plate absolute bottom-full mb-1 whitespace-nowrap"
                >{shown.label}</span
              >
            {/if}
          {/if}
        {/snippet}
      </DottedPath>
    </div>
    <div class="flex flex-col" style:gap="{SLOT_GAP}px">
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
              time={view.serviceTimeMs}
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

<style>
  .orb {
    background-size: 100% 100%;
    image-rendering: pixelated;
  }
</style>
