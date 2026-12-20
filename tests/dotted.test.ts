import { describe, expect, it } from "vitest";
import { dottedPaths, type Dot } from "$lib/renderer/dotted";

const stateAt = (dots: readonly Dot[], x: number, y: number) =>
  dots.find((dot) => dot.x === x && dot.y === y)?.state;

describe("dotted paths", () => {
  it("puts two dots on each grid step, starting at the first cell's centre", () => {
    const { dots, cars } = dottedPaths([
      [
        [0, 0],
        [2, 0],
        [2, 1],
      ],
    ])();
    expect(dots.map(({ x, y }) => [x, y])).toEqual([
      [8, 8],
      [16, 8],
      [24, 8],
      [32, 8],
      [40, 8],
      [40, 16],
      [40, 24],
    ]);
    expect(dots.every((dot) => dot.state === "idle")).toBe(true);
    expect(cars).toEqual([]);
  });

  it("draws a dot that several routes share only once", () => {
    const { dots } = dottedPaths([
      [
        [0, 1],
        [1, 1],
        [1, 0],
      ],
      [
        [0, 1],
        [1, 1],
        [1, 2],
      ],
    ])();
    // Stem 8, 16, 24 at y 24; up to y 8 and down to y 40 from x 24.
    expect(dots).toHaveLength(7);
  });

  it("lights the three dots behind the packet and fades the next two", () => {
    const frame = dottedPaths([
      [
        [0, 0],
        [4, 0],
      ],
    ]);
    // Eight dot spacings long; 0.75 puts the packet on the dot at x 56.
    const { dots, cars } = frame(0, 0.75);
    expect(cars).toEqual([[56, 8]]);
    expect(
      [8, 16, 24, 32, 40, 48, 56, 64, 72].map((x) => stateAt(dots, x, 8)),
    ).toEqual([
      "idle",
      "idle",
      "fade",
      "fade",
      "active",
      "active",
      "active",
      "idle",
      "idle",
    ]);
  });

  it("moves the packet in whole sprite pixels between dots", () => {
    const frame = dottedPaths([
      [
        [0, 0],
        [1, 0],
      ],
    ]);
    expect(frame(0, 0).cars).toEqual([[8, 8]]);
    expect(frame(0, 0.3).cars).toEqual([[13, 8]]);
    expect(frame(0, 1).cars).toEqual([[24, 8]]);
    expect(frame(0, 2).cars).toEqual([[24, 8]]);
  });

  it("runs a route backwards, trail and all, when reversed", () => {
    const frame = dottedPaths([
      [
        [0, 0],
        [0, 2],
      ],
    ]);
    const { dots, cars } = frame(0, 0.25, true);
    expect(cars).toEqual([[8, 32]]);
    expect(stateAt(dots, 8, 40)).toBe("active");
    expect(stateAt(dots, 8, 32)).toBe("active");
    expect(stateAt(dots, 8, 8)).toBe("idle");
  });

  it("refuses diagonal and fractional segments", () => {
    expect(() =>
      dottedPaths([
        [
          [0, 0],
          [1, 1],
        ],
      ]),
    ).toThrow(RangeError);
    expect(() =>
      dottedPaths([
        [
          [0, 0],
          [0.5, 0],
        ],
      ]),
    ).toThrow(/integer grid points/);
  });

  it("runs a train out of the first figure and into the last", () => {
    // Four steps: 64 sprite pixels from the first dot to the last.
    const frame = dottedPaths([
      [
        [0, 0],
        [4, 0],
      ],
    ]);
    // Three cars, 16 apart, travel 64 + 32 pixels in all.
    expect(frame(0, 0, false, 3).cars).toEqual([[8, 8]]);
    expect(frame(0, 0.5, false, 3).cars).toEqual([
      [56, 8],
      [40, 8],
      [24, 8],
    ]);
    expect(frame(0, 1, false, 3).cars).toEqual([[72, 8]]);
    // The trail stays on the route while the train leaves it.
    const { dots } = frame(0, 1, false, 3);
    expect(dots.find((dot) => dot.x === 72)?.state).toBe("active");
  });

  it("keeps a train on a bend's dots, and runs it back when reversed", () => {
    const frame = dottedPaths([
      [
        [0, 0],
        [1, 0],
        [1, 1],
      ],
    ]);
    // 32 pixels of route plus 16 for the second car; 0.5 is 24 along.
    expect(frame(0, 0.5, false, 2).cars).toEqual([
      [24, 16],
      [16, 8],
    ]);
    expect(frame(0, 0.5, true, 2).cars).toEqual([
      [16, 8],
      [24, 16],
    ]);
  });
});
