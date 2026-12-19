import type { XdrField } from "$lib/protocols/xdr";

// Colours bytes by the field that holds them, so neighbouring fields differ.
// Leaves cycle through four hues, matching the byte sprites; padding and
// record markers get their own. Presentation only: no protocol meaning.

export type ByteColor = 0 | 1 | 2 | 3 | "padding" | "marker" | "none";

export const LEAF_HUES = 4;

/** The colour of every byte, and of every leaf field. */
export function byteColors(
  fields: readonly XdrField[],
  length: number,
): { bytes: ByteColor[]; fields: Map<XdrField, ByteColor> } {
  const bytes: ByteColor[] = new Array<ByteColor>(length).fill("none");
  const colors = new Map<XdrField, ByteColor>();
  let leaf = 0;
  const walk = (list: readonly XdrField[]) => {
    for (const field of list) {
      let color: ByteColor | undefined;
      if (field.name === "padding") color = "padding";
      else if (field.name === "record marker") color = "marker";
      else if (field.children.length === 0)
        color = (leaf++ % LEAF_HUES) as ByteColor;
      if (color !== undefined) {
        colors.set(field, color);
        const end = Math.min(field.offset + field.length, length);
        for (let i = field.offset; i < end; i++) bytes[i] = color;
      }
      // A marker's bits are one 4-byte unit; they keep the marker's colour.
      if (color !== "marker") walk(field.children);
    }
  };
  walk(fields);
  return { bytes, fields: colors };
}
