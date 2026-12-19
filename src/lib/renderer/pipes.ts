// Composes pipe runs from the sprite set's sixteen-pixel pipe tiles. A run
// is a list of grid corners joined by horizontal or vertical segments; each
// grid cell the runs pass through gets the tile whose openings match its
// neighbours, so shared cells become bends, tees and crossings.

/** Openings of a pipe tile, as bits of its tile number in the manifest. */
export const NORTH = 1;
export const EAST = 2;
export const SOUTH = 4;
export const WEST = 8;

export type GridPoint = readonly [x: number, y: number];
export type PipeRun = readonly GridPoint[];

export interface PipeCell {
  readonly x: number;
  readonly y: number;
  /** Bitwise OR of the openings, 1 to 15: the tile to draw. */
  readonly mask: number;
}

const OPPOSITE: Record<number, number> = {
  [NORTH]: SOUTH,
  [EAST]: WEST,
  [SOUTH]: NORTH,
  [WEST]: EAST,
};

/** The cells and tiles for a set of runs, in the order they were first reached. */
export function layoutPipes(runs: readonly PipeRun[]): PipeCell[] {
  const cells = new Map<string, { x: number; y: number; mask: number }>();
  const open = (x: number, y: number, bit: number) => {
    const key = `${x},${y}`;
    const cell = cells.get(key);
    if (cell) cell.mask |= bit;
    else cells.set(key, { x, y, mask: bit });
  };
  for (const run of runs) {
    for (let i = 1; i < run.length; i++) {
      let [x, y] = run[i - 1]!;
      const [toX, toY] = run[i]!;
      if (
        ![x, y, toX, toY].every(Number.isSafeInteger) ||
        (x !== toX && y !== toY)
      ) {
        throw new RangeError(
          `Pipe segment (${x},${y})→(${toX},${toY}) must join integer grid points horizontally or vertically`,
        );
      }
      const dx = Math.sign(toX - x);
      const dy = Math.sign(toY - y);
      const bit = dx > 0 ? EAST : dx < 0 ? WEST : dy > 0 ? SOUTH : NORTH;
      while (x !== toX || y !== toY) {
        open(x, y, bit);
        x += dx;
        y += dy;
        open(x, y, OPPOSITE[bit]!);
      }
    }
  }
  return [...cells.values()];
}

/** Length of a run in grid cells. */
export function runLength(run: PipeRun): number {
  let total = 0;
  for (let i = 1; i < run.length; i++) {
    const [x, y] = run[i - 1]!;
    const [toX, toY] = run[i]!;
    total += Math.abs(toX - x) + Math.abs(toY - y);
  }
  return total;
}

/**
 * The point a fraction of the way along a run, in grid units, so something
 * travelling the pipe follows its bends. Fractions outside 0 to 1 clamp.
 */
export function pointAlong(run: PipeRun, fraction: number): GridPoint {
  if (run.length === 0) throw new RangeError("A pipe run needs a point");
  let remaining = Math.min(Math.max(fraction, 0), 1) * runLength(run);
  for (let i = 1; i < run.length; i++) {
    const [x, y] = run[i - 1]!;
    const [toX, toY] = run[i]!;
    const length = Math.abs(toX - x) + Math.abs(toY - y);
    if (remaining <= length && length > 0) {
      const t = remaining / length;
      return [x + (toX - x) * t, y + (toY - y) * t];
    }
    remaining -= length;
  }
  return run.at(-1)!;
}
