import { XDR_UNIT, type XdrField } from "$lib/protocols/xdr";

export const ROW_BYTES = 2 * XDR_UNIT;
const ROWS = 3;

export function byteWindow(
  length: number,
  selected?: Pick<XdrField, "offset" | "length">,
  errorOffset?: number,
) {
  const target = selected?.length ? selected.offset : (errorOffset ?? 0);
  const lastStart = Math.max(0, Math.ceil(length / ROW_BYTES) - ROWS);
  const start = Math.min(Math.floor(target / ROW_BYTES), lastStart) * ROW_BYTES;
  return { start, end: Math.min(length, start + ROWS * ROW_BYTES) };
}
