import type { PipeRun } from "./pipes";

// Lays out the dotted paths that carry data inside a host. A route is a list
// of grid corners joined by horizontal or vertical segments, on the same
// 16-pixel grid as the pipes. Each step holds two dots; dots shared by
// several routes are drawn once. A packet travelling a route lights the dots
// just behind it, which then fade, so the trail shows the way it came.
// All measures are sprite pixels.

/** One grid step, the same as a pipe tile. */
export const DOT_STEP = 16;
/** Distance between neighbouring dot centres: two dots per step. */
export const DOT_SPACING = 8;
/** Side of a dot sprite. */
export const DOT_SIZE = 4;
/** Side of the packet sprite. */
export const DOT_PACKET_SIZE = 16;
/** Dots closer than this behind the packet are lit... */
const ACTIVE_TRAIL = 24;
/** ...and then fade until this far behind it. */
const FADE_TRAIL = 40;

export type DotState = "idle" | "active" | "fade";

export interface Dot {
  /** Centre, in sprite pixels from the grid's top left. */
  readonly x: number;
  readonly y: number;
  readonly state: DotState;
}

export interface DottedFrame {
  readonly dots: readonly Dot[];
  /** Centres of the cars on the route, lead first; only those on it. */
  readonly cars: readonly (readonly [x: number, y: number])[];
}

type Point = readonly [x: number, y: number];

/** Dot centres along a route, in travel order. */
function dotCentres(route: PipeRun): Point[] {
  const centre = (grid: number) => DOT_STEP / 2 + grid * DOT_STEP;
  const out: Point[] = [];
  route.forEach(([x, y], i) => {
    const [fromX, fromY] = route[i - 1] ?? route[i]!;
    if (![x, y].every(Number.isSafeInteger) || (x !== fromX && y !== fromY)) {
      throw new RangeError(
        `Dotted segment (${fromX},${fromY})→(${x},${y}) must join integer grid points horizontally or vertically`,
      );
    }
    if (i === 0) out.push([centre(x), centre(y)]);
    const dx = Math.sign(x - fromX);
    const dy = Math.sign(y - fromY);
    const steps =
      ((Math.abs(x - fromX) + Math.abs(y - fromY)) * DOT_STEP) / DOT_SPACING;
    for (let step = 1; step <= steps; step++)
      out.push([
        centre(fromX) + DOT_SPACING * step * dx,
        centre(fromY) + DOT_SPACING * step * dy,
      ]);
  });
  return out;
}

/**
 * Prepares a set of routes once and returns a function for each frame.
 * `selected` is the route a packet travels, or -1 for none; `progress` runs
 * from 0 at the route's first point to 1 at its last, or the other way when
 * `reverse` is set. Cars move in whole sprite pixels.
 *
 * With `cars` above 1 the packet is a train, each car one packet length
 * behind the one ahead. A car is drawn only while it is on the route, so the
 * train comes out of the figure at the start and is taken in at the end:
 * progress 0 shows the lead car at the start, and 1 the last car at the end.
 */
export function dottedPaths(routes: readonly PipeRun[]) {
  const paths = routes.map(dotCentres);
  const unique = new Map<string, Point>();
  for (const path of paths)
    for (const point of path) unique.set(point.join(","), point);

  return (
    selected = -1,
    progress = 0,
    reverse = false,
    cars = 1,
  ): DottedFrame => {
    const path = paths[selected];
    const trail = new Map<string, DotState>();
    const train: Point[] = [];
    if (path && path.length > 0) {
      const last = path.length - 1;
      const length = last * DOT_SPACING;
      const at = (i: number) => path[reverse ? last - i : i]!;
      /** The point a whole number of sprite pixels along the route. */
      const pointAt = (distance: number): Point => {
        const head = Math.floor(distance / DOT_SPACING);
        const [fromX, fromY] = at(head);
        const [toX, toY] = at(Math.min(last, head + 1));
        const part = (distance % DOT_SPACING) / DOT_SPACING;
        return [fromX + (toX - fromX) * part, fromY + (toY - fromY) * part];
      };
      const count = Math.max(1, Math.floor(cars));
      const lead = Math.round(
        Math.min(1, Math.max(0, progress)) *
          (length + (count - 1) * DOT_PACKET_SIZE),
      );
      for (let car = 0; car < count; car++) {
        const distance = lead - car * DOT_PACKET_SIZE;
        if (distance >= 0 && distance <= length) train.push(pointAt(distance));
      }
      // The trail follows the lead car up to the end of the route.
      const travelled = Math.min(lead, length);
      const head = Math.floor(travelled / DOT_SPACING);
      for (let i = head; i >= 0; i--) {
        const behind = travelled - i * DOT_SPACING;
        if (behind >= FADE_TRAIL) break;
        trail.set(at(i).join(","), behind < ACTIVE_TRAIL ? "active" : "fade");
      }
    }
    return {
      dots: Array.from(unique, ([key, [x, y]]) => ({
        x,
        y,
        state: trail.get(key) ?? "idle",
      })),
      cars: train,
    };
  };
}
