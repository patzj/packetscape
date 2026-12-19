import type { XdrField } from "$lib/protocols/xdr";
import { MESSAGE_PARTS } from "./sprites";

// What a packet carries, drawn inside the packet sprite as coloured bands in
// wire order: the record mark that frames it on TCP (RFC 5531 §11), the RPC
// header, the credential and verifier (RFC 5531 §8.2), and the procedure's
// arguments or results. The bands come from the receiver's decoded field
// tree, so they show what is really in the bytes.

export type PacketLayer = "framing" | "header" | "auth" | "payload";

export interface LayerSpan {
  readonly layer: PacketLayer;
  readonly bytes: number;
}

/** Layer names for the legend, in wire order. */
export const LAYER_LABELS: Readonly<Record<PacketLayer, string>> = {
  framing: "record mark",
  header: "RPC header",
  auth: "credentials",
  payload: "args / results",
};

const FRAMING_FIELDS = new Set(["record marker"]);
const AUTH_FIELDS = new Set(["cred", "verf"]);
/** What a layer carries: procedure arguments and results in RPC messages,
    and the framed message itself in a record-marked stream. */
const PAYLOAD_FIELDS = new Set(["arguments", "results", "fragment data"]);

/**
 * Splits a message into layer spans in wire order, merging neighbours of the
 * same layer. Bytes no field accounts for (a truncated or undecodable tail)
 * count as payload.
 */
export function packetLayers(
  fields: readonly XdrField[],
  total: number,
): LayerSpan[] {
  const spans: LayerSpan[] = [];
  let covered = 0;
  const push = (layer: PacketLayer, bytes: number) => {
    if (bytes <= 0) return;
    covered += bytes;
    const last = spans.at(-1);
    if (last?.layer === layer)
      spans[spans.length - 1] = { layer, bytes: last.bytes + bytes };
    else spans.push({ layer, bytes });
  };
  const walk = (field: XdrField) => {
    if (FRAMING_FIELDS.has(field.name)) push("framing", field.length);
    else if (AUTH_FIELDS.has(field.name)) push("auth", field.length);
    else if (PAYLOAD_FIELDS.has(field.name)) push("payload", field.length);
    else if (field.children.length > 0) {
      // A parent's own bytes are its children's, except for any its
      // children leave out; those stay with the parent's layer.
      const before = covered;
      for (const child of field.children) walk(child);
      push("header", field.length - (covered - before));
    } else push("header", field.length);
  };
  for (const field of fields) walk(field);
  push("payload", total - covered);
  return spans;
}

export interface Band {
  readonly layer: PacketLayer;
  /** Offset from the start of the body, in sprite pixels. */
  readonly x: number;
  readonly width: number;
}

/** Narrowest band, in sprite pixels, so a 4-byte record mark stays visible. */
const MIN_BAND = 2;
/** Ink line between bands, in sprite pixels. */
const GAP = 1;

/**
 * Lays the spans out across the packet body (its width minus the caps).
 * Widths follow the byte counts, every band gets at least MIN_BAND pixels,
 * and all values are whole sprite pixels.
 */
export function layoutBands(
  spans: readonly LayerSpan[],
  packetWidth: number,
): Band[] {
  const [left, , right] = MESSAGE_PARTS.widths;
  const body = packetWidth - left - right;
  const room = body - GAP * Math.max(0, spans.length - 1);
  if (spans.length === 0 || room < spans.length * MIN_BAND) return [];
  const total = spans.reduce((sum, span) => sum + span.bytes, 0);
  const spare = room - spans.length * MIN_BAND;
  // Share the spare pixels by bytes, then hand out what rounding left over
  // to the largest spans first so the bands fill the body exactly.
  const shares = spans.map((span) => (span.bytes / total) * spare);
  const widths = shares.map((share) => MIN_BAND + Math.floor(share));
  let leftOver = room - widths.reduce((sum, width) => sum + width, 0);
  const order = shares
    .map((share, index) => ({ index, rest: share - Math.floor(share) }))
    .sort((a, b) => b.rest - a.rest);
  for (const { index } of order) {
    if (leftOver <= 0) break;
    widths[index]! += 1;
    leftOver -= 1;
  }
  let x = 0;
  return spans.map((span, index) => {
    const band = { layer: span.layer, x, width: widths[index]! };
    x += band.width + GAP;
    return band;
  });
}
