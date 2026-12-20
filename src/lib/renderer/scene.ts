import {
  eventDuration,
  type MessageEvent,
  type Playback,
  type ProcessEvent,
  type ReplyEvent,
  type SimEvent,
} from "$lib/engine";
import { serviceOnPort, type ServiceName } from "$lib/engine/server/state";
import {
  PIPE_PARTS,
  PIXEL_SCALE,
  getSprite,
  hasSprite,
  type Clip,
  type SpriteSize,
} from "./sprites";

// Two actors, service row, host inset and floor padding, minus
// the overlap with the server's transparent edge.
const FIXED_WIDTH = 2 * 128 + 200 + 16 + 32 - 16;

export function serviceLayout(floorWidth: number) {
  const tile = PIPE_PARTS.size * PIXEL_SCALE;
  // At least five columns for a four-tile packet to move and three
  // for the stem, spine and branches of the dotted hand-off.
  const available = Math.floor((floorWidth - FIXED_WIDTH) / tile);
  const cols = available >= 12 ? 8 : available >= 9 ? 6 : 5;
  // A fifth column adds two dots to the stem, matching the branches.
  const pathCols = available >= 13 ? 5 : Math.ceil(cols / 2);
  return { cols, pathCols, spine: Math.floor((pathCols - 1) / 2) };
}

// Maps the event in focus to sprite clips. Only animation states whose
// meaning matches the event are used: the client connects, requests, waits
// and takes a reply; the server receives, dispatches, processes and replies.
//
// Inside the server host, a call the RPC layer accepts is handed on to its
// service, and the results come back before the reply goes out. That
// hand-off is drawn as a token on the in-host connector: Server to service
// during the server's dispatch phase, and service to Server at the start of
// the reply. A call the RPC layer refuses never reaches the service.

/** The token leaves the server when its dispatch phase starts (after the
    480 ms receive phase) and takes this long to reach the service. */
export const HANDOFF_START_MS = 480;
export const HANDOFF_MS = 400;
/** Share of a reply event spent handing the results back to the server,
    before the reply packet sets off on the network. */
export const HANDBACK_SHARE = 0.3;

export interface SceneView {
  /** The event being animated, or the last completed one when settled. */
  readonly focus?: SimEvent;
  /** 0..1 through the focus event; 1 when settled. */
  readonly progress: number;
  /** Presentation time into the focus event, for choosing sprite frames. */
  readonly timeMs: number;
  readonly settled: boolean;
  readonly client?: Clip;
  readonly server?: Clip;
  /** The Portmapper's map: lights the trail to the service a GETPORT found. */
  readonly portmapper?: Clip;
  readonly nfs?: Clip;
  /** MOUNT's folder: receives an export path and hands out its root handle. */
  readonly mount?: Clip;
  readonly handle?: Clip;
  readonly error?: Clip;
  readonly wire?: "forward" | "reverse";
  /** Data handed between the server and a service, inside the host. */
  readonly handoff?: {
    readonly service: ServiceName;
    /** In: the call's arguments to the service; out: its results back. */
    readonly direction: "in" | "out";
    /** 0 at the server, 1 at the service, whichever way it travels. */
    readonly position: number;
    readonly rider: HandoffRider;
  };
  /** Presentation time for the service sprites: they start when the
      hand-off reaches them. */
  readonly serviceTimeMs: number;
  readonly message?: {
    readonly event: MessageEvent;
    readonly direction: "right" | "left";
    readonly position: number;
  };
}

/**
 * What a hand-off shows: a sprite filling the dotted path's 32 px packet
 * box, or, with no sprite for it, the path's own packet with a label.
 */
export interface HandoffRider {
  readonly sprite?: string;
  readonly size: SpriteSize;
  readonly label?: string;
}

/** Procedure icons are 16 × 16 sprites named after their procedure. */
function procedureIcon(procedure: string): string | undefined {
  if (!hasSprite(procedure)) return undefined;
  const [width, height] = getSprite(procedure).logical;
  return width === 16 && height === 16 ? procedure : undefined;
}

/**
 * A result sprite: the 16 × 16 result icon when the sprite set has one,
 * else a larger 32 × 32 sprite of the same thing drawn at the small size,
 * so either fills the same box.
 */
function resultSprite(
  icon: string,
  fallback: string | undefined,
): HandoffRider | undefined {
  if (hasSprite(icon)) return { sprite: icon, size: "standard" };
  return fallback ? { sprite: fallback, size: "small" } : undefined;
}

/** The call handed to a service: its procedure. */
export function callRider(event: ProcessEvent): HandoffRider {
  const icon = procedureIcon(event.procedure);
  return icon
    ? { sprite: icon, size: "standard" }
    : { size: "standard", label: `${event.procedure} call` };
}

/** The result a service hands back: what kind of thing it returns. */
export function resultRider(event: ProcessEvent): HandoffRider {
  const sprite = !event.ok
    ? resultSprite("Result error", "Error")
    : event.procedure === "MNT" || event.procedure === "LOOKUP"
      ? resultSprite("Result handle", "File handle")
      : event.procedure === "GETATTR"
        ? resultSprite("Result attributes", "Metadata")
        : event.procedure === "READ"
          ? resultSprite("Result data", "File")
          : event.procedure === "GETPORT"
            ? resultSprite("Result port", undefined)
            : undefined;
  if (sprite) return sprite;
  return {
    size: "standard",
    label:
      event.procedure === "GETPORT"
        ? `port ${event.mappedPort ?? 0}`
        : `${event.procedure} result`,
  };
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** The processing of the call a reply answers. */
function processFor(events: readonly SimEvent[], reply: ReplyEvent) {
  for (let i = reply.index - 1; i >= 0; i--) {
    const event = events[i]!;
    if (event.kind === "process" && event.xid === reply.xid) return event;
  }
  return undefined;
}

const clip = (animation: string, phases: string[], loop = false): Clip => ({
  animation,
  phases,
  loop,
});

// The Portmapper map has three trails. Each registered service keeps its own
// colour, picked to echo that service's sprite: gold for MOUNT's amber
// folder, blue for the NFS cabinet's steel, green for the Portmapper itself.
const TRAIL: Record<ServiceName, string> = {
  Portmapper: "select-green",
  MOUNT: "select-gold",
  NFS: "select-blue",
};

export function sceneView(
  events: readonly SimEvent[],
  playback: Playback,
  reducedMotion: boolean,
): SceneView {
  const animating =
    (playback.playing || playback.progress > 0) &&
    playback.position < events.length;
  const focus = animating
    ? events[playback.position]
    : events[playback.position - 1];
  if (!focus)
    return { progress: 0, timeMs: 0, settled: true, serviceTimeMs: 0 };
  const settled = !animating || reducedMotion;
  const progress = settled ? 1 : playback.progress;
  const timeMs = progress * eventDuration(focus);
  const base = { focus, progress, timeMs, settled, serviceTimeMs: 0 };

  switch (focus.kind) {
    case "connect":
      return { ...base, client: clip("exchange", ["connect"]) };
    case "call":
      return {
        ...base,
        client: clip("exchange", ["request"]),
        wire: settled ? undefined : "forward",
        message: { event: focus, direction: "right", position: progress },
      };
    case "process": {
      const handled = {
        ...base,
        client: clip("exchange", ["wait"], true),
        server: clip("exchange", ["receive", "dispatch", "process"]),
        error: focus.ok ? undefined : clip("alert", ["failure"]),
      };
      // Refused by the RPC layer: the server answers for the service.
      if (!focus.dispatched) return handled;
      const dispatched = {
        ...handled,
        serviceTimeMs: Math.max(0, timeMs - HANDOFF_START_MS - HANDOFF_MS),
        handoff:
          timeMs < HANDOFF_START_MS
            ? undefined
            : {
                service: focus.service,
                direction: "in" as const,
                position: clamp((timeMs - HANDOFF_START_MS) / HANDOFF_MS),
                rider: callRider(focus),
              },
      };
      const found =
        focus.mappedPort === undefined
          ? undefined
          : serviceOnPort(focus.mappedPort);
      if (focus.service === "Portmapper" && found) {
        // The map selects the requested program, lights the matching trail
        // and endpoint together and returns the port. Nothing travels along
        // the trail: the reply carries the port.
        return {
          ...dispatched,
          portmapper: clip(TRAIL[found.service], [
            "select",
            "match",
            "return-port",
          ]),
        };
      }
      const issuedHandle =
        focus.ok && (focus.procedure === "MNT" || focus.procedure === "LOOKUP");
      return {
        ...dispatched,
        nfs:
          focus.service === "NFS" && focus.replied
            ? clip("procedure", ["receive", "inspect", "result"])
            : undefined,
        // MNT resolves the export path; only a known export returns a handle.
        mount:
          focus.service === "MOUNT" && focus.procedure === "MNT"
            ? clip(
                "mnt",
                focus.ok
                  ? ["receive", "resolve-export", "return-handle"]
                  : ["receive", "resolve-export"],
              )
            : undefined,
        handle: issuedHandle ? clip("focus", ["selected"]) : undefined,
      };
    }
    case "reply": {
      const replied = {
        ...base,
        client: clip("exchange", ["reply"]),
        server: clip("exchange", ["reply"]),
        wire: settled ? undefined : ("reverse" as const),
        error: focus.ok ? undefined : clip("alert", ["failure"]),
      };
      const processed = processFor(events, focus);
      if (!processed?.dispatched)
        return {
          ...replied,
          message: { event: focus, direction: "left", position: progress },
        };
      // The service hands its results back first; only then does the
      // reply, wrapped in its RPC header and record mark, cross the network.
      if (progress < HANDBACK_SHARE)
        return {
          ...replied,
          handoff: {
            service: focus.service,
            direction: "out",
            position: 1 - progress / HANDBACK_SHARE,
            rider: resultRider(processed),
          },
        };
      return {
        ...replied,
        message: {
          event: focus,
          direction: "left",
          position: (progress - HANDBACK_SHARE) / (1 - HANDBACK_SHARE),
        },
      };
    }
    case "server-edit":
      return {
        ...base,
        server: clip("exchange", ["process"]),
        error: focus.ok ? undefined : clip("alert", ["failure"]),
      };
    case "client-note":
      return base;
  }
}
