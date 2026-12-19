/** XDR's basic block size in bytes (RFC 4506 §3). */
export const XDR_UNIT = 4;

/** Zero bytes needed to round `length` up to a multiple of four (RFC 4506 §3). */
export function paddingFor(length: number): number {
  return (XDR_UNIT - (length % XDR_UNIT)) % XDR_UNIT;
}

export function toHex(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return hex;
}

/** Parses an even-length hex string, ignoring whitespace. */
export function fromHex(text: string): Uint8Array {
  const clean = text.replace(/\s+/g, "");
  if (clean.length % 2 !== 0 || /[^0-9a-f]/i.test(clean)) {
    throw new Error("Hex must contain an even number of digits 0-9 and a-f");
  }
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

const PREVIEW_BYTES = 12;

/** Short display form for opaque data: hex for the first bytes and the total length. */
export function previewBytes(bytes: Uint8Array): string {
  if (bytes.length === 0) return "(empty)";
  const head = toHex(bytes.subarray(0, PREVIEW_BYTES));
  return bytes.length > PREVIEW_BYTES
    ? `${head}… (${bytes.length} bytes)`
    : head;
}

export function hex32(value: number): string {
  return `0x${value.toString(16).padStart(8, "0")}`;
}

/** Formats an enum value as `NAME (value)`, or just the number if unnamed. */
export function enumLabel(
  names: Readonly<Record<number, string>>,
  value: number,
): string {
  const name = names[value];
  return name === undefined ? String(value) : `${name} (${value})`;
}
