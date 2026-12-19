import {
  eventDuration,
  type MessageEvent,
  type Playback,
  type SimEvent,
} from "$lib/engine";
import { serviceOnPort, type ServiceName } from "$lib/engine/server/state";
import type { Clip } from "./sprites";

// Maps the event in focus to sprite clips. Only animation states whose
// meaning matches the event are used: the client connects, requests, waits
// and takes a reply; the server receives, dispatches, processes and replies.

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
  readonly message?: {
    readonly event: MessageEvent;
    readonly direction: "right" | "left";
    readonly position: number;
  };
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
  if (!focus) return { progress: 0, timeMs: 0, settled: true };
  const settled = !animating || reducedMotion;
  const progress = settled ? 1 : playback.progress;
  const timeMs = progress * eventDuration(focus);
  const base = { focus, progress, timeMs, settled };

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
      const found =
        focus.mappedPort === undefined
          ? undefined
          : serviceOnPort(focus.mappedPort);
      if (focus.service === "Portmapper" && found) {
        // The map selects the requested program, lights the matching trail
        // and endpoint together and returns the port. Nothing travels along
        // the trail: the reply carries the port.
        return {
          ...handled,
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
        ...handled,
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
    case "reply":
      return {
        ...base,
        client: clip("exchange", ["reply"]),
        server: clip("exchange", ["reply"]),
        wire: settled ? undefined : "reverse",
        error: focus.ok ? undefined : clip("alert", ["failure"]),
        message: { event: focus, direction: "left", position: progress },
      };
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
