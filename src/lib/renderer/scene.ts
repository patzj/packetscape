import {
  eventDuration,
  type MessageEvent,
  type Playback,
  type SimEvent,
} from "$lib/engine";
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
  /** The Portmapper's sprite: the RPC processor, the RPC binding service. */
  readonly portmapper?: Clip;
  readonly nfs?: Clip;
  /** MOUNT's sprite: a file handle, which is what MNT hands out. */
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
      if (focus.service === "Portmapper" && focus.mappedPort !== undefined) {
        // The binding service checks the call and returns the port.
        return {
          ...handled,
          portmapper: clip("exchange", ["check-rpc", "result"]),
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
        mount:
          focus.procedure === "MNT" && focus.ok
            ? clip("focus", ["selected"])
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
