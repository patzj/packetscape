import type { SimEvent } from "./events";

/**
 * Where playback stands in an event log. `position` counts completed events:
 * the visible state is the snapshot after event `position - 1`. While
 * playing, `progress` runs from 0 to 1 through event `position`, which is
 * what the scene animates. Playback never changes the log; it only selects
 * a point in it, so stepping back restores the earlier state exactly.
 */
export interface Playback {
  readonly position: number;
  readonly progress: number;
  readonly playing: boolean;
  readonly speed: number;
}

export const SPEEDS = [0.5, 1, 2, 4] as const;

export const INITIAL_PLAYBACK: Playback = {
  position: 0,
  progress: 0,
  playing: false,
  speed: 1,
};

/** Presentation time of each event at 1× speed, in milliseconds. */
const DURATIONS: Readonly<Record<SimEvent["kind"], number>> = {
  connect: 600,
  call: 1200,
  // Long enough for the server's receive and dispatch phases, the hand-off
  // to the service, and the start of the service's own animation.
  process: 1600,
  reply: 1200,
  "server-edit": 800,
  "client-note": 800,
};

export function eventDuration(event: SimEvent): number {
  return DURATIONS[event.kind];
}

export function play(playback: Playback, length: number): Playback {
  // Playing from the end starts over, like a media player.
  const position = playback.position >= length ? 0 : playback.position;
  return {
    ...playback,
    position,
    progress: position === 0 ? 0 : playback.progress,
    playing: length > 0,
  };
}

export function pause(playback: Playback): Playback {
  return { ...playback, playing: false };
}

export function stepForward(playback: Playback, length: number): Playback {
  return {
    ...playback,
    position: Math.min(playback.position + 1, length),
    progress: 0,
    playing: false,
  };
}

/** Steps back one event, or to the start of the event in progress. */
export function stepBack(playback: Playback): Playback {
  const position =
    playback.progress > 0
      ? playback.position
      : Math.max(playback.position - 1, 0);
  return { ...playback, position, progress: 0, playing: false };
}

export function seek(
  playback: Playback,
  position: number,
  length: number,
): Playback {
  return {
    ...playback,
    position: Math.max(0, Math.min(position, length)),
    progress: 0,
    playing: false,
  };
}

export function reset(playback: Playback): Playback {
  return { ...playback, position: 0, progress: 0, playing: false };
}

export function setSpeed(playback: Playback, speed: number): Playback {
  return { ...playback, speed };
}

/** Advances playing playback by `elapsedMs` of wall time, crossing as many events as fit. */
export function advance(
  playback: Playback,
  events: readonly SimEvent[],
  elapsedMs: number,
): Playback {
  if (!playback.playing) return playback;
  let { position, progress } = playback;
  let remaining = Math.max(0, elapsedMs) * playback.speed;
  while (position < events.length) {
    const duration = eventDuration(events[position]!);
    const left = (1 - progress) * duration;
    if (remaining < left) {
      progress += remaining / duration;
      return { ...playback, position, progress };
    }
    remaining -= left;
    position += 1;
    progress = 0;
  }
  return { ...playback, position, progress: 0, playing: false };
}
