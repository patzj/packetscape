import { XdrError } from "./errors";
import { FieldRecorder, type XdrField } from "./field";
import { paddingFor, previewBytes, XDR_UNIT } from "./format";

/** Labels and validates enum values while decoding. */
export type EnumNames = Readonly<Record<number, string>>;

/**
 * Big-endian XDR decoder (RFC 4506). It checks bounds before every read,
 * rejects nonzero padding, enforces declared length limits, and records a
 * field tree as it goes, including for input it later rejects.
 */
export class XdrReader {
  private position = 0;
  private readonly view: DataView;
  private readonly recorder = new FieldRecorder();
  /** End offsets of the enclosing opaque bodies; the innermost bounds reads. */
  private readonly limits: number[] = [];

  constructor(private readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get offset(): number {
    return this.position;
  }

  get remaining(): number {
    return this.end - this.position;
  }

  uint32(
    name: string,
    type = "unsigned int",
    display?: (value: number) => string,
  ): number {
    const offset = this.take(XDR_UNIT, name);
    const value = this.view.getUint32(offset);
    this.recorder.leaf(
      name,
      type,
      offset,
      XDR_UNIT,
      display ? display(value) : String(value),
    );
    return value;
  }

  int32(
    name: string,
    type = "int",
    display?: (value: number) => string,
  ): number {
    const offset = this.take(XDR_UNIT, name);
    const value = this.view.getInt32(offset);
    this.recorder.leaf(
      name,
      type,
      offset,
      XDR_UNIT,
      display ? display(value) : String(value),
    );
    return value;
  }

  uint64(name: string, type = "unsigned hyper"): bigint {
    const offset = this.take(8, name);
    const value = this.view.getBigUint64(offset);
    this.recorder.leaf(name, type, offset, 8, value.toString());
    return value;
  }

  /** Booleans must be exactly 0 or 1 (RFC 4506 §4.4). */
  bool(name: string): boolean {
    const offset = this.position;
    const value = this.int32(name, "bool", (v) =>
      v === 1 ? "TRUE (1)" : v === 0 ? "FALSE (0)" : String(v),
    );
    if (value !== 0 && value !== 1) {
      throw new XdrError(
        "invalid-bool",
        offset,
        `${name} is ${value}, not a bool`,
      );
    }
    return value === 1;
  }

  /** Enums must hold one of their declared values (RFC 4506 §4.3). */
  enumeration(name: string, type: string, names: EnumNames): number {
    const offset = this.position;
    const value = this.int32(name, type, (v) => {
      const label = names[v];
      return label === undefined ? `${v} (undeclared)` : `${label} (${v})`;
    });
    if (names[value] === undefined) {
      throw new XdrError(
        "invalid-enum",
        offset,
        `${name} value ${value} is not a declared ${type}`,
      );
    }
    return value;
  }

  fixedOpaque(name: string, type: string, length: number): Uint8Array {
    this.recorder.open(name, type, this.position);
    const data = this.readData(length);
    this.recorder.describe(previewBytes(data));
    this.recorder.close(this.position);
    return data;
  }

  opaque(name: string, type: string, maxLength: number): Uint8Array {
    this.recorder.open(name, type, this.position);
    const length = this.readLength(name, maxLength);
    const data = this.readData(length);
    this.recorder.describe(previewBytes(data));
    this.recorder.close(this.position);
    return data;
  }

  string(name: string, type: string, maxLength: number): string {
    this.recorder.open(name, type, this.position);
    const length = this.readLength(name, maxLength);
    const dataOffset = this.position;
    const data = this.readData(length);
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(data);
    } catch {
      throw new XdrError(
        "invalid-string",
        dataOffset,
        `${name} is not valid UTF-8`,
      );
    }
    this.recorder.describe(JSON.stringify(text));
    this.recorder.close(this.position);
    return text;
  }

  struct<T>(
    name: string,
    type: string,
    body: () => T,
    describe?: (value: T) => string,
  ): T {
    this.recorder.open(name, type, this.position);
    const value = body();
    if (describe) this.recorder.describe(describe(value));
    this.recorder.close(this.position);
    return value;
  }

  /**
   * Variable-length opaque whose contents are XDR. `body` may read only
   * within the declared length and must consume all of it.
   */
  opaqueWith<T>(
    name: string,
    type: string,
    maxLength: number,
    body: () => T,
  ): T {
    this.recorder.open(name, type, this.position);
    const length = this.readLength(name, maxLength);
    if (length > this.remaining) {
      throw new XdrError(
        "short-buffer",
        this.position,
        `${name} needs ${length} bytes, ${this.remaining} remain`,
      );
    }
    const end = this.position + length;
    this.limits.push(end);
    this.recorder.open("body", type, this.position);
    let value: T;
    try {
      value = body();
      if (this.position !== end) {
        throw new XdrError(
          "length-mismatch",
          this.position,
          `${name} declares ${length} bytes but its contents use ${length - (end - this.position)}`,
        );
      }
    } finally {
      this.limits.pop();
    }
    this.recorder.close(this.position);
    this.readPadding(paddingFor(length));
    this.recorder.close(this.position);
    return value;
  }

  array<T>(
    name: string,
    type: string,
    maxLength: number,
    each: (index: number) => T,
  ): T[] {
    this.recorder.open(name, type, this.position);
    const count = this.readLength(name, maxLength, "count");
    // Every XDR element occupies at least four bytes, so a count that cannot
    // fit is rejected before allocating anything for it.
    if (count * XDR_UNIT > this.remaining) {
      throw new XdrError(
        "short-buffer",
        this.position,
        `${name} declares ${count} items, more than the bytes remaining`,
      );
    }
    const items: T[] = [];
    for (let i = 0; i < count; i++) items.push(each(i));
    this.recorder.describe(`${count} items`);
    this.recorder.close(this.position);
    return items;
  }

  optional<T>(
    name: string,
    type: string,
    discriminant: string,
    body: () => T,
  ): T | undefined {
    this.recorder.open(name, type, this.position);
    const present = this.bool(discriminant);
    const value = present ? body() : undefined;
    if (!present) this.recorder.describe("absent");
    this.recorder.close(this.position);
    return value;
  }

  /** Rejects bytes left over after a complete decode. */
  assertEnd(what: string): void {
    if (this.remaining !== 0) {
      throw new XdrError(
        "trailing-bytes",
        this.position,
        `${this.remaining} unexpected bytes after ${what}`,
      );
    }
  }

  /** The field tree recorded so far, with any open groups closed. */
  fields(): XdrField[] {
    return this.recorder.fields(this.position);
  }

  private get end(): number {
    return this.limits.at(-1) ?? this.bytes.length;
  }

  private readLength(
    name: string,
    maxLength: number,
    fieldName = "length",
  ): number {
    const offset = this.position;
    const length = this.uint32(fieldName);
    if (length > maxLength) {
      throw new XdrError(
        "length-limit",
        offset,
        `${name} length ${length} exceeds its limit of ${maxLength}`,
      );
    }
    return length;
  }

  private readData(length: number): Uint8Array {
    const offset = this.take(length, "data");
    const data = this.bytes.slice(offset, offset + length);
    this.recorder.leaf("data", "bytes", offset, length, previewBytes(data));
    this.readPadding(paddingFor(length));
    return data;
  }

  /** Padding bytes must be zero (RFC 4506 §3). */
  private readPadding(count: number): void {
    if (count === 0) return;
    const offset = this.take(count, "padding");
    this.recorder.leaf(
      "padding",
      "padding",
      offset,
      count,
      `${count} zero bytes`,
    );
    for (let i = 0; i < count; i++) {
      if (this.bytes[offset + i] !== 0) {
        throw new XdrError(
          "nonzero-padding",
          offset + i,
          "Padding byte is not zero",
        );
      }
    }
  }

  private take(count: number, name: string): number {
    if (count > this.remaining) {
      throw new XdrError(
        "short-buffer",
        this.position,
        `${name} needs ${count} bytes, ${this.remaining} remain`,
      );
    }
    const offset = this.position;
    this.position += count;
    return offset;
  }
}
