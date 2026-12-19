import type { XdrField } from "../xdr";

// Record marking for RPC over a byte stream such as TCP (RFC 5531 §11). A
// record is sent as one or more fragments, each preceded by a four-byte
// header: the high bit marks the last fragment and the low 31 bits hold the
// fragment's length.

export const RECORD_MARKER_BYTES = 4;
export const LAST_FRAGMENT_BIT = 0x8000_0000;
export const MAX_FRAGMENT_LENGTH = 0x7fff_ffff;
/** Upper bound on a reassembled record; a receiver policy, not a protocol limit. */
export const DEFAULT_MAX_RECORD_LENGTH = 1024 * 1024;

export interface FragmentHeader {
  readonly last: boolean;
  readonly length: number;
}

export class RecordMarkingError extends Error {
  override readonly name = "RecordMarkingError";
}

export function encodeFragmentHeader(header: FragmentHeader): number {
  if (
    !Number.isInteger(header.length) ||
    header.length < 0 ||
    header.length > MAX_FRAGMENT_LENGTH
  ) {
    throw new RecordMarkingError(
      `Fragment length ${header.length} does not fit in 31 bits`,
    );
  }
  // `>>> 0` keeps the value unsigned once the high bit is set.
  return ((header.last ? LAST_FRAGMENT_BIT : 0) | header.length) >>> 0;
}

export function decodeFragmentHeader(marker: number): FragmentHeader {
  return {
    last: (marker & LAST_FRAGMENT_BIT) !== 0,
    length: marker & MAX_FRAGMENT_LENGTH,
  };
}

/** Splits `record` into fragments of at most `maxFragmentLength` bytes. */
export function encodeRecord(
  record: Uint8Array,
  maxFragmentLength = MAX_FRAGMENT_LENGTH,
): Uint8Array {
  if (
    !Number.isInteger(maxFragmentLength) ||
    maxFragmentLength < 1 ||
    maxFragmentLength > MAX_FRAGMENT_LENGTH
  ) {
    throw new RecordMarkingError(
      `Maximum fragment length ${maxFragmentLength} is out of range`,
    );
  }
  const fragmentCount = Math.max(
    1,
    Math.ceil(record.length / maxFragmentLength),
  );
  const out = new Uint8Array(
    record.length + fragmentCount * RECORD_MARKER_BYTES,
  );
  const view = new DataView(out.buffer);
  let read = 0;
  let write = 0;
  for (let i = 0; i < fragmentCount; i++) {
    const length = Math.min(maxFragmentLength, record.length - read);
    view.setUint32(
      write,
      encodeFragmentHeader({ last: i === fragmentCount - 1, length }),
    );
    out.set(record.subarray(read, read + length), write + RECORD_MARKER_BYTES);
    read += length;
    write += RECORD_MARKER_BYTES + length;
  }
  return out;
}

/**
 * Reassembles records from stream bytes that may arrive in any chunking.
 * Bytes of an incomplete record stay buffered until the rest arrives.
 */
export class RecordDecoder {
  private pending: Uint8Array = new Uint8Array(0);
  private fragments: Uint8Array[] = [];
  private recordLength = 0;

  constructor(private readonly maxRecordLength = DEFAULT_MAX_RECORD_LENGTH) {}

  get bufferedBytes(): number {
    return this.pending.length + this.recordLength;
  }

  push(chunk: Uint8Array): Uint8Array[] {
    this.pending = concat([this.pending, chunk]);
    const records: Uint8Array[] = [];
    while (this.pending.length >= RECORD_MARKER_BYTES) {
      const view = new DataView(
        this.pending.buffer,
        this.pending.byteOffset,
        this.pending.byteLength,
      );
      const header = decodeFragmentHeader(view.getUint32(0));
      if (this.recordLength + header.length > this.maxRecordLength) {
        throw new RecordMarkingError(
          `Record would reach ${this.recordLength + header.length} bytes, over the ${this.maxRecordLength}-byte limit`,
        );
      }
      const end = RECORD_MARKER_BYTES + header.length;
      if (this.pending.length < end) break;
      this.fragments.push(this.pending.slice(RECORD_MARKER_BYTES, end));
      this.recordLength += header.length;
      this.pending = this.pending.slice(end);
      if (header.last) {
        records.push(concat(this.fragments));
        this.fragments = [];
        this.recordLength = 0;
      }
    }
    return records;
  }
}

/** Field tree entry for one record marker, for packet inspection. */
export function fragmentHeaderField(
  offset: number,
  header: FragmentHeader,
): XdrField {
  return {
    name: "record marker",
    type: "fragment header",
    offset,
    length: RECORD_MARKER_BYTES,
    value: `${header.last ? "last" : "more"} fragment, ${header.length} bytes`,
    children: [
      {
        name: "last fragment",
        type: "bit 31",
        offset,
        length: 1,
        value: header.last ? "1" : "0",
        children: [],
      },
      {
        name: "fragment length",
        type: "bits 0-30",
        offset,
        length: RECORD_MARKER_BYTES,
        value: String(header.length),
        children: [],
      },
    ],
  };
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  let length = 0;
  for (const part of parts) length += part.length;
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}
