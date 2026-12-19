import { describe, expect, it } from "vitest";
import {
  EAST,
  layoutPipes,
  NORTH,
  pointAlong,
  runLength,
  SOUTH,
  WEST,
} from "../src/lib/renderer/pipes";
import manifest from "../static/sprites/manifest.json";

const maskAt = (cells: ReturnType<typeof layoutPipes>, x: number, y: number) =>
  cells.find((cell) => cell.x === x && cell.y === y)?.mask;

describe("pipe layout", () => {
  it("caps a straight run and joins its middle", () => {
    const cells = layoutPipes([
      [
        [0, 0],
        [3, 0],
      ],
    ]);
    expect(cells.map((cell) => cell.mask)).toEqual([
      EAST,
      EAST | WEST,
      EAST | WEST,
      WEST,
    ]);
  });

  it("turns corners and merges runs that share cells into tees and crossings", () => {
    const cells = layoutPipes([
      [
        [0, 1],
        [2, 1],
        [2, 0],
        [4, 0],
      ],
      [
        [2, 1],
        [2, 2],
      ],
      [
        [2, 1],
        [3, 1],
      ],
    ]);
    expect(maskAt(cells, 2, 1)).toBe(NORTH | EAST | SOUTH | WEST);
    expect(maskAt(cells, 2, 0)).toBe(SOUTH | EAST);
    expect(maskAt(cells, 4, 0)).toBe(WEST);
    expect(maskAt(cells, 2, 2)).toBe(NORTH);
  });

  it("refuses diagonal and fractional segments", () => {
    expect(() =>
      layoutPipes([
        [
          [0, 0],
          [1, 1],
        ],
      ]),
    ).toThrow(RangeError);
    expect(() =>
      layoutPipes([
        [
          [0, 0],
          [1.5, 0],
        ],
      ]),
    ).toThrow(RangeError);
  });

  it("only produces tiles the sprite set has", () => {
    const tiles = Object.keys(manifest.pipeParts.tiles).map(Number);
    const cells = layoutPipes([
      [
        [0, 2],
        [3, 2],
        [3, 0],
        [6, 0],
      ],
      [
        [3, 2],
        [3, 4],
        [6, 4],
      ],
      [
        [3, 2],
        [6, 2],
      ],
    ]);
    for (const cell of cells) expect(tiles).toContain(cell.mask);
  });
});

describe("travel along a run", () => {
  const run = [
    [0, 0],
    [4, 0],
    [4, 2],
  ] as const;

  it("measures the run in cells", () => {
    expect(runLength(run)).toBe(6);
  });

  it("follows the bend", () => {
    expect(pointAlong(run, 0)).toEqual([0, 0]);
    expect(pointAlong(run, 0.5)).toEqual([3, 0]);
    expect(pointAlong(run, 5 / 6)).toEqual([4, 1]);
    expect(pointAlong(run, 1)).toEqual([4, 2]);
  });

  it("clamps fractions outside the run", () => {
    expect(pointAlong(run, -1)).toEqual([0, 0]);
    expect(pointAlong(run, 2)).toEqual([4, 2]);
  });
});
