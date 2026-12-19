import { XdrError } from "./errors";
import { FieldRecorder, type XdrField } from "./field";
import { paddingFor, previewBytes, XDR_UNIT } from "./format";

const UINT32_MAX = 0xffff_ffff;
const UINT64_MAX = 0xffff_ffff_ffff_ffffn;
const INT32_MIN = -0x8000_0000;
const INT32_MAX = 0x7fff_ffff;
const INITIAL_CAPACITY = 256;

export interface EncodedXdr {
  readonly bytes: Uint8Array;
  readonly fields: XdrField[];
}

/**
 * Big-endian XDR encoder (RFC 4506). Every item is recorded as a named field
 * so the encoded bytes can be explained without decoding them again.
 */
export class XdrWriter {
  private buffer = new Uint8Array(INITIAL_CAPACITY);
  private view = new DataView(this.buffer.buffer);
  private length = 0;
  private readonly recorder = new FieldRecorder();

  get offset(): number {
    return this.length;
  }

  /** Unsigned integer: four bytes, big-endian (RFC 4506 §4.2). */
  uint32(
    name: string,
    value: number,
    type = "unsigned int",
    display?: string,
  ): void {
    if (!Number.isInteger(value) || value < 0 || value > UINT32_MAX) {
      throw new XdrError(
        "value-range",
        this.length,
        `${name} must be an unsigned 32-bit integer`,
      );
    }
    const offset = this.reserve(XDR_UNIT);
    this.view.setUint32(offset, value);
    this.recorder.leaf(name, type, offset, XDR_UNIT, display ?? String(value));
  }

  /** Signed integer in two's complement (RFC 4506 §4.1). */
  int32(name: string, value: number, type = "int", display?: string): void {
    if (!Number.isInteger(value) || value < INT32_MIN || value > INT32_MAX) {
      throw new XdrError(
        "value-range",
        this.length,
        `${name} must be a signed 32-bit integer`,
      );
    }
    const offset = this.reserve(XDR_UNIT);
    this.view.setInt32(offset, value);
    this.recorder.leaf(name, type, offset, XDR_UNIT, display ?? String(value));
  }

  /** Unsigned hyper integer: eight bytes, big-endian (RFC 4506 §4.5). */
  uint64(name: string, value: bigint, type = "unsigned hyper"): void {
    if (value < 0n || value > UINT64_MAX) {
      throw new XdrError(
        "value-range",
        this.length,
        `${name} must be an unsigned 64-bit integer`,
      );
    }
    const offset = this.reserve(8);
    this.view.setBigUint64(offset, value);
    this.recorder.leaf(name, type, offset, 8, value.toString());
  }

  /** Boolean, encoded as the enum values 0 and 1 (RFC 4506 §4.4). */
  bool(name: string, value: boolean): void {
    this.int32(name, value ? 1 : 0, "bool", value ? "TRUE (1)" : "FALSE (0)");
  }

  /** Enumeration, encoded as a signed integer (RFC 4506 §4.3). */
  enumeration(name: string, type: string, value: number, label: string): void {
    this.int32(name, value, type, label);
  }

  /** Fixed-length opaque data, zero-padded to four bytes (RFC 4506 §4.9). */
  fixedOpaque(name: string, type: string, bytes: Uint8Array): void {
    this.recorder.open(name, type, this.length, previewBytes(bytes));
    this.writeData(bytes);
    this.recorder.close(this.length);
  }

  /** Variable-length opaque data: length, bytes, then zero padding (RFC 4506 §4.10). */
  opaque(
    name: string,
    type: string,
    bytes: Uint8Array,
    maxLength: number,
  ): void {
    this.checkLimit(name, bytes.length, maxLength);
    this.recorder.open(name, type, this.length, previewBytes(bytes));
    this.uint32("length", bytes.length);
    this.writeData(bytes);
    this.recorder.close(this.length);
  }

  /** String: length-prefixed bytes with zero padding (RFC 4506 §4.11). */
  string(name: string, type: string, text: string, maxLength: number): void {
    const bytes = new TextEncoder().encode(text);
    this.checkLimit(name, bytes.length, maxLength);
    this.recorder.open(name, type, this.length, JSON.stringify(text));
    this.uint32("length", bytes.length);
    this.writeData(bytes);
    this.recorder.close(this.length);
  }

  /** Groups the items written by `body` under one field (RFC 4506 §4.14). */
  struct(name: string, type: string, body: () => void, value?: string): void {
    this.recorder.open(name, type, this.length, value);
    body();
    this.recorder.close(this.length);
  }

  /**
   * Variable-length opaque whose contents are themselves XDR, such as an
   * AUTH_SYS credential body. The length is patched in after `body` runs.
   */
  opaqueWith(
    name: string,
    type: string,
    maxLength: number,
    body: () => void,
  ): void {
    this.recorder.open(name, type, this.length);
    const lengthOffset = this.reserve(XDR_UNIT);
    const start = this.length;
    this.recorder.open("body", type, start);
    body();
    this.recorder.close(this.length);
    const bodyLength = this.length - start;
    this.checkLimit(name, bodyLength, maxLength);
    this.view.setUint32(lengthOffset, bodyLength);
    this.recorder.leaf(
      "length",
      "unsigned int",
      lengthOffset,
      XDR_UNIT,
      String(bodyLength),
    );
    this.writePadding(paddingFor(bodyLength));
    this.recorder.close(this.length);
  }

  /** Variable-length array: element count, then each element (RFC 4506 §4.13). */
  array<T>(
    name: string,
    type: string,
    items: readonly T[],
    maxLength: number,
    each: (item: T, index: number) => void,
  ): void {
    this.checkLimit(name, items.length, maxLength);
    this.recorder.open(name, type, this.length, `${items.length} items`);
    this.uint32("count", items.length);
    items.forEach(each);
    this.recorder.close(this.length);
  }

  /**
   * Optional data: a bool discriminant, then the value when present
   * (RFC 4506 §4.19). Also fits unions switched on a bool, such as post_op_attr.
   */
  optional<T>(
    name: string,
    type: string,
    discriminant: string,
    value: T | undefined,
    body: (value: T) => void,
  ): void {
    this.recorder.open(
      name,
      type,
      this.length,
      value === undefined ? "absent" : undefined,
    );
    this.bool(discriminant, value !== undefined);
    if (value !== undefined) body(value);
    this.recorder.close(this.length);
  }

  finish(): EncodedXdr {
    return {
      bytes: this.buffer.slice(0, this.length),
      fields: this.recorder.fields(this.length),
    };
  }

  private writeData(bytes: Uint8Array): void {
    const offset = this.reserve(bytes.length);
    this.buffer.set(bytes, offset);
    this.recorder.leaf(
      "data",
      "bytes",
      offset,
      bytes.length,
      previewBytes(bytes),
    );
    this.writePadding(paddingFor(bytes.length));
  }

  private writePadding(count: number): void {
    if (count === 0) return;
    // reserve() hands back zeroed bytes, which is what RFC 4506 §3 requires.
    const offset = this.reserve(count);
    this.recorder.leaf(
      "padding",
      "padding",
      offset,
      count,
      `${count} zero bytes`,
    );
  }

  private checkLimit(name: string, length: number, maxLength: number): void {
    if (length > maxLength) {
      throw new XdrError(
        "length-limit",
        this.length,
        `${name} has length ${length}, over its limit of ${maxLength}`,
      );
    }
  }

  private reserve(count: number): number {
    const offset = this.length;
    const needed = offset + count;
    if (needed > this.buffer.length) {
      let capacity = this.buffer.length * 2;
      while (capacity < needed) capacity *= 2;
      const grown = new Uint8Array(capacity);
      grown.set(this.buffer.subarray(0, offset));
      this.buffer = grown;
      this.view = new DataView(grown.buffer);
    }
    this.length = needed;
    return offset;
  }
}
