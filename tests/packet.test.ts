import { describe, expect, it } from "vitest";
import type { XdrField } from "$lib/protocols/xdr";
import { layoutBands, packetLayers } from "$lib/renderer/packet";
import { MESSAGE_PARTS } from "$lib/renderer/sprites";

const leaf = (name: string, offset: number, length: number): XdrField => ({
  name,
  type: "unsigned int",
  offset,
  length,
  children: [],
});
const node = (
  name: string,
  offset: number,
  length: number,
  children: XdrField[],
): XdrField => ({ name, type: name, offset, length, children });

// A GETPORT reply's tree as the decoder records it: the verifier sits
// between the reply status and the accept status.
const reply: XdrField[] = [
  node("record marker", 0, 4, [leaf("last fragment", 0, 1)]),
  node("rpc_msg", 4, 28, [
    leaf("xid", 4, 4),
    leaf("mtype", 8, 4),
    node("rbody", 12, 16, [
      leaf("stat", 12, 4),
      node("areply", 16, 12, [
        node("verf", 16, 8, [leaf("flavor", 16, 4), leaf("body", 20, 4)]),
        leaf("stat", 24, 4),
      ]),
    ]),
    node("results", 28, 4, [leaf("port", 28, 4)]),
  ]),
];

describe("packet layers", () => {
  it("splits a reply into layers in wire order", () => {
    expect(packetLayers(reply, 32)).toEqual([
      { layer: "framing", bytes: 4 },
      { layer: "header", bytes: 12 },
      { layer: "auth", bytes: 8 },
      { layer: "header", bytes: 4 },
      { layer: "payload", bytes: 4 },
    ]);
  });

  it("counts bytes no field explains as payload", () => {
    const spans = packetLayers(reply.slice(0, 1), 10);
    expect(spans).toEqual([
      { layer: "framing", bytes: 4 },
      { layer: "payload", bytes: 6 },
    ]);
  });

  it("treats a message without fields as all payload", () => {
    expect(packetLayers([], 24)).toEqual([{ layer: "payload", bytes: 24 }]);
  });
});

describe("band layout", () => {
  const [left, , right] = MESSAGE_PARTS.widths;

  it("fills the body exactly with one-pixel gaps", () => {
    const width = 40;
    const bands = layoutBands(packetLayers(reply, 32), width);
    const last = bands.at(-1)!;
    expect(last.x + last.width).toBe(width - left - right);
    for (let i = 1; i < bands.length; i++)
      expect(bands[i]!.x).toBe(bands[i - 1]!.x + bands[i - 1]!.width + 1);
    expect(bands.every((band) => Number.isInteger(band.width))).toBe(true);
  });

  it("keeps small layers visible next to a large payload", () => {
    const bands = layoutBands(
      [
        { layer: "framing", bytes: 4 },
        { layer: "payload", bytes: 4000 },
      ],
      64,
    );
    expect(bands[0]!.width).toBeGreaterThanOrEqual(2);
    expect(bands[1]!.width).toBeGreaterThan(bands[0]!.width);
  });

  it("draws no bands when the packet is too short for them", () => {
    expect(layoutBands(packetLayers(reply, 32), 16)).toEqual([]);
  });
});
