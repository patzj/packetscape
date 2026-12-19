/**
 * A named byte span inside an encoded message. Encoders and decoders record
 * one field per XDR item, so a message carries a tree that maps every byte
 * back to the protocol element it belongs to.
 */
export interface XdrField {
  /** Field name from the protocol's XDR definition, such as `xid`. */
  readonly name: string;
  /** XDR type, such as `unsigned int`, `opaque<64>` or `fattr3`. */
  readonly type: string;
  /** Offset of the first byte, relative to the start of the buffer. */
  readonly offset: number;
  /** Number of bytes, including any padding the field owns. */
  readonly length: number;
  /** Human-readable value for leaf fields and discriminants. */
  readonly value?: string;
  readonly children: readonly XdrField[];
}

interface OpenField {
  name: string;
  type: string;
  offset: number;
  value?: string;
  children: XdrField[];
}

/**
 * Builds a field tree while an encoder or decoder walks a buffer. Callers
 * open a group, record leaves inside it, and close it at the end offset.
 */
export class FieldRecorder {
  private readonly root: XdrField[] = [];
  private readonly stack: OpenField[] = [];

  leaf(
    name: string,
    type: string,
    offset: number,
    length: number,
    value?: string,
  ): void {
    this.add({ name, type, offset, length, value, children: [] });
  }

  open(name: string, type: string, offset: number, value?: string): void {
    this.stack.push({ name, type, offset, value, children: [] });
  }

  /** Sets the display value of the innermost open group. */
  describe(value: string): void {
    const top = this.stack.at(-1);
    if (top) top.value = value;
  }

  close(endOffset: number): void {
    const open = this.stack.pop();
    if (!open)
      throw new Error("FieldRecorder.close called without an open field");
    // Back-patched items, such as a length written after its body, are
    // recorded out of order; the tree lists children in wire order.
    open.children.sort((a, b) => a.offset - b.offset);
    this.add({ ...open, length: endOffset - open.offset });
  }

  /** Closes any groups left open by an aborted decode. */
  fields(endOffset: number): XdrField[] {
    while (this.stack.length > 0) this.close(endOffset);
    return this.root;
  }

  private add(field: XdrField): void {
    const parent = this.stack.at(-1);
    if (parent) parent.children.push(field);
    else this.root.push(field);
  }
}

/** Returns a copy of `fields` with every offset moved by `delta` bytes. */
export function shiftFields(
  fields: readonly XdrField[],
  delta: number,
): XdrField[] {
  return fields.map((field) => ({
    ...field,
    offset: field.offset + delta,
    children: shiftFields(field.children, delta),
  }));
}

/** Returns the path from the root to the deepest field containing `offset`. */
export function fieldPathAt(
  fields: readonly XdrField[],
  offset: number,
): XdrField[] {
  for (const field of fields) {
    if (offset >= field.offset && offset < field.offset + field.length) {
      return [field, ...fieldPathAt(field.children, offset)];
    }
  }
  return [];
}
