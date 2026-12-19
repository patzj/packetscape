import { FTYPE3_NAMES, Ftype3 } from "$lib/protocols/nfs3";
import {
  decodeMapping,
  encodeMapping,
  IPPROTO_TCP,
  type Mapping,
} from "$lib/protocols/portmap";
import {
  fromHex,
  toHex,
  XdrError,
  XdrReader,
  XdrWriter,
  type XdrErrorCode,
  type XdrField,
} from "$lib/protocols/xdr";
import type { Step } from "./types";

// Chapter 1's bench: type a value of one XDR type, encode it with the real
// writer, then decode the bytes (as encoded, or as the learner edited them)
// with the real reader.

export type XdrKind =
  | "int"
  | "hyper"
  | "enum"
  | "string"
  | "opaque"
  | "array"
  | "optional"
  | "struct";

export interface XdrInput {
  readonly kind: XdrKind;
  /** The value as typed; its syntax depends on the kind. */
  readonly value: string;
  /** Hex the learner typed over the encoding, decoded instead of it. */
  readonly hex?: string;
}

export interface XdrBytes {
  readonly bytes: Uint8Array;
  readonly fields: readonly XdrField[];
  readonly error?: string;
  readonly errorOffset?: number;
}

export interface XdrRun {
  readonly input: XdrInput;
  /** Why the typed value could not be encoded. */
  readonly inputError?: string;
  /** The writer's output, when the value encoded. */
  readonly encoded?: XdrBytes;
  /** The reader's view of the bytes in play. */
  readonly decoded?: XdrBytes & { readonly value?: string };
  /** The decode failure's code, when there was one. */
  readonly errorCode?: XdrErrorCode;
  /** True when the bytes in play are the learner's hex, not the encoding. */
  readonly edited: boolean;
}

interface KindSpec {
  readonly label: string;
  readonly type: string;
  /** How to type a value, shown under the input. */
  readonly hint: string;
  encode(w: XdrWriter, text: string): void;
  decode(r: XdrReader): string;
}

const GIDS_MAX = 16;
const FILENAME_MAX = 255;
const OPAQUE_MAX = 64;

function parseInteger(text: string, label: string): number {
  const clean = text.trim();
  if (!/^[+-]?\d+$/.test(clean))
    throw new Error(`${label} must be a whole number`);
  return Number(clean);
}

function parseUnsignedList(text: string): number[] {
  const parts = text
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "");
  return parts.map((part) => parseInteger(part, "Each item"));
}

export const XDR_KINDS: Readonly<Record<XdrKind, KindSpec>> = {
  int: {
    label: "int",
    type: "int",
    hint: "A whole number from -2147483648 to 2147483647.",
    encode: (w, text) => w.int32("value", parseInteger(text, "The value")),
    decode: (r) => String(r.int32("value")),
  },
  hyper: {
    label: "unsigned hyper",
    type: "unsigned hyper",
    hint: "A whole number from 0 to 18446744073709551615.",
    encode: (w, text) => {
      const clean = text.trim();
      if (!/^\d+$/.test(clean))
        throw new Error("The value must be a whole number of 0 or more");
      w.uint64("value", BigInt(clean));
    },
    decode: (r) => r.uint64("value").toString(),
  },
  enum: {
    label: "enum ftype3",
    type: "ftype3",
    hint: `A name such as NF3REG or NF3DIR, or its number. Declared: ${Object.entries(
      FTYPE3_NAMES,
    )
      .map(([value, name]) => `${name} = ${value}`)
      .join(", ")}.`,
    encode: (w, text) => {
      const clean = text.trim().toUpperCase();
      const named = Ftype3[clean as keyof typeof Ftype3] as number | undefined;
      const value = named ?? parseInteger(clean, "The value");
      const label = FTYPE3_NAMES[value];
      // The writer encodes what it is given; declaring the value is the
      // sender's job, so an undeclared number is refused here.
      if (label === undefined)
        throw new Error(`${value} is not a declared ftype3 value`);
      w.enumeration("type", "ftype3", value, `${label} (${value})`);
    },
    decode: (r) => {
      const value = r.enumeration("type", "ftype3", FTYPE3_NAMES);
      return FTYPE3_NAMES[value] ?? String(value);
    },
  },
  string: {
    label: "string<255>",
    type: "filename3",
    hint: "Any text up to 255 bytes of UTF-8.",
    encode: (w, text) => w.string("name", "string<255>", text, FILENAME_MAX),
    decode: (r) =>
      JSON.stringify(r.string("name", "string<255>", FILENAME_MAX)),
  },
  opaque: {
    label: "opaque<64>",
    type: "opaque<64>",
    hint: "Hex bytes, such as 01 02 03, up to 64 bytes.",
    encode: (w, text) => {
      let bytes: Uint8Array;
      try {
        bytes = fromHex(text);
      } catch (error) {
        throw new Error((error as Error).message, { cause: error });
      }
      w.opaque("data", "opaque<64>", bytes, OPAQUE_MAX);
    },
    decode: (r) => toHex(r.opaque("data", "opaque<64>", OPAQUE_MAX)),
  },
  array: {
    label: "unsigned int gids<16>",
    type: "unsigned int<16>",
    hint: "Numbers separated by commas, such as 1000, 27. Up to 16 of them.",
    encode: (w, text) => {
      const items = parseUnsignedList(text);
      w.array("gids", "unsigned int<16>", items, GIDS_MAX, (gid, index) =>
        w.uint32(`gids[${index}]`, gid),
      );
    },
    decode: (r) =>
      r
        .array("gids", "unsigned int<16>", GIDS_MAX, (index) =>
          r.uint32(`gids[${index}]`),
        )
        .join(", "),
  },
  optional: {
    label: "unsigned int *",
    type: "unsigned int *",
    hint: "A whole number, or leave it empty for no value.",
    encode: (w, text) => {
      const value =
        text.trim() === "" ? undefined : parseInteger(text, "The value");
      w.optional("size", "unsigned int *", "present", value, (v) =>
        w.uint32("value", v),
      );
    },
    decode: (r) => {
      const value = r.optional("size", "unsigned int *", "present", () =>
        r.uint32("value"),
      );
      return value === undefined ? "(absent)" : String(value);
    },
  },
  struct: {
    label: "struct mapping",
    type: "mapping",
    hint: "Four numbers: program, version, protocol, port. TCP is 6.",
    encode: (w, text) => {
      const parts = parseUnsignedList(text);
      if (parts.length !== 4)
        throw new Error("A mapping needs exactly four numbers");
      const [program, version, protocol, port] = parts as [
        number,
        number,
        number,
        number,
      ];
      encodeMapping(w, "map", { program, version, protocol, port });
    },
    decode: (r) => {
      const map: Mapping = decodeMapping(r, "map");
      return `${map.program}, ${map.version}, ${map.protocol}, ${map.port}`;
    },
  },
};

function encodeInput(input: XdrInput): XdrBytes | string {
  const w = new XdrWriter();
  try {
    XDR_KINDS[input.kind].encode(w, input.value);
  } catch (error) {
    if (error instanceof XdrError)
      return error.message.replace(/ at offset \d+$/, "");
    if (error instanceof Error) return error.message;
    throw error;
  }
  return w.finish();
}

/** Decodes `bytes` as `kind`, keeping the fields read before any failure. */
export function decodeXdr(
  kind: XdrKind,
  bytes: Uint8Array,
): XdrBytes & { value?: string; code?: XdrErrorCode } {
  const r = new XdrReader(bytes);
  try {
    const value = XDR_KINDS[kind].decode(r);
    r.assertEnd("the value");
    return { bytes, fields: r.fields(), value };
  } catch (error) {
    if (!(error instanceof XdrError)) throw error;
    return {
      bytes,
      fields: r.fields(),
      error: error.message,
      errorOffset: Math.min(error.offset, Math.max(bytes.length - 1, 0)),
      code: error.code,
    };
  }
}

export function runXdr(input: XdrInput): XdrRun {
  const encoded = encodeInput(input);
  const encodedBytes = typeof encoded === "string" ? undefined : encoded;
  const inputError = typeof encoded === "string" ? encoded : undefined;

  let bytes = encodedBytes?.bytes;
  let edited = false;
  if (input.hex !== undefined) {
    try {
      const typed = fromHex(input.hex);
      edited =
        encodedBytes === undefined ||
        toHex(typed) !== toHex(encodedBytes.bytes);
      bytes = typed;
    } catch (error) {
      return {
        input,
        inputError: (error as Error).message,
        encoded: encodedBytes,
        edited: true,
      };
    }
  }
  if (!bytes) return { input, inputError, edited };
  const { code, ...decoded } = decodeXdr(input.kind, bytes);
  return {
    input,
    inputError,
    encoded: encodedBytes,
    decoded,
    errorCode: code,
    edited,
  };
}

const field = (run: XdrRun, name: string) =>
  run.decoded?.fields
    .flatMap(function all(f): XdrField[] {
      return [f, ...f.children.flatMap(all)];
    })
    .find((f) => f.name === name);

const paddingOf = (run: XdrRun) => field(run, "padding")?.length ?? 0;

const ok = (detail: string) => ({ done: true, detail });
const notYet = (detail: string) => ({ done: false, detail });

const RFC4506 = 4506;

export const XDR_STEPS: readonly Step<XdrInput, XdrRun>[] = [
  {
    id: "int",
    title: "Four bytes, big-endian",
    text: [
      "XDR is the encoding every message in this series uses. Its basic block is four bytes: every item takes a multiple of four.",
      "An `int` is four bytes, most significant byte first. Negative numbers use two's complement, so -1 is `ff ff ff ff`.",
      "Type a number and watch the encoder write it. Every byte you see comes from the encoder running on your input.",
    ],
    cite: [
      { rfc: RFC4506, section: "3", title: "Basic Block Size" },
      { rfc: RFC4506, section: "4.1", title: "Integer" },
    ],
    start: { kind: "int", value: "258" },
    task: {
      goal: "Type a negative number, such as -2, and find the byte that shows the sign.",
      check: (run) => {
        const value = Number(run.decoded?.value);
        if (run.decoded?.error || run.edited || !(value < 0))
          return notYet("The value on the bench is not a negative int yet.");
        return ok(
          `${value} encodes as ${toHex(run.decoded!.bytes).match(/../g)!.join(" ")}: the top bit of the first byte is set.`,
        );
      },
    },
  },
  {
    id: "hyper",
    title: "Hyper: eight bytes",
    text: [
      "A `hyper` is a 64-bit integer: eight bytes, the high four first, then the low four. NFS uses `unsigned hyper` for file sizes, offsets and file IDs.",
      "Small values leave the high word all zeros.",
    ],
    cite: [
      {
        rfc: RFC4506,
        section: "4.5",
        title: "Hyper Integer and Unsigned Hyper Integer",
      },
    ],
    start: { kind: "hyper", value: "1035" },
    task: {
      goal: "Type a number of 4294967296 (2^32) or more, so the first four bytes are not all zero.",
      check: (run) => {
        const high = run.decoded?.bytes.subarray(0, 4);
        if (
          run.decoded?.error ||
          run.edited ||
          !high ||
          high.every((b) => b === 0)
        )
          return notYet("The high word is still zero.");
        return ok(
          `${run.decoded!.value} needs the high word: ${toHex(high)}. It is at least 2^32.`,
        );
      },
    },
  },
  {
    id: "enum",
    title: "Enumerations",
    text: [
      "An `enum` is encoded as an `int`, but only its declared values are legal. A `bool` is the enum FALSE = 0, TRUE = 1.",
      "This bench uses `ftype3`, the NFSv3 file type, which you will see again in file attributes.",
      "A decoder must refuse a value the enum does not declare. Edit the bytes below to try it.",
    ],
    cite: [
      { rfc: RFC4506, section: "4.3", title: "Enumeration" },
      { rfc: RFC4506, section: "4.4", title: "Boolean" },
    ],
    start: { kind: "enum", value: "NF3DIR" },
    task: {
      goal: "In the bytes, change 00000002 to a value ftype3 does not declare, such as 00000009.",
      check: (run) =>
        run.errorCode === "invalid-enum"
          ? ok(`The decoder refused it: ${run.decoded?.error}.`)
          : notYet("The bytes still decode as a declared ftype3."),
    },
  },
  {
    id: "string",
    title: "Strings and padding",
    text: [
      "A `string` is a four-byte length, the bytes, then zero bytes up to the next multiple of four. Those zeros are padding.",
      "The length counts only the data, never the padding.",
    ],
    cite: [
      { rfc: RFC4506, section: "4.11", title: "String" },
      { rfc: RFC4506, section: "3", title: "Basic Block Size" },
    ],
    start: { kind: "string", value: "docs" },
    task: {
      goal: "Change the text until it needs exactly 3 padding bytes. Try a 1- or 5-letter word.",
      check: (run) => {
        if (run.edited || run.decoded?.error)
          return notYet("Encode a string without editing the bytes.");
        const padding = paddingOf(run);
        const length = Number(field(run, "length")?.value ?? 0);
        return padding === 3
          ? ok(
              `${length} bytes of data, plus 3 zeros, fill ${length + 3} bytes.`,
            )
          : notYet(
              `This one has ${padding} padding byte${padding === 1 ? "" : "s"}.`,
            );
      },
    },
  },
  {
    id: "utf8",
    title: "Bytes, not characters",
    text: [
      "The length of a `string` counts bytes. Here the text is UTF-8, so a character outside ASCII takes two to four bytes.",
      "NFSv3 file names are strings like this one, limited to 255 bytes.",
    ],
    cite: [{ rfc: RFC4506, section: "4.11", title: "String" }],
    start: { kind: "string", value: "notes" },
    task: {
      goal: "Type text with an accented letter or an emoji, such as café, so the length counts more bytes than characters.",
      check: (run) => {
        if (run.edited || run.decoded?.error || run.input.kind !== "string")
          return notYet("Encode a string without editing the bytes.");
        const length = Number(field(run, "length")?.value ?? 0);
        const characters = [...run.input.value].length;
        return length > characters
          ? ok(`${characters} characters, ${length} bytes.`)
          : notYet(`${characters} characters, ${length} bytes: all ASCII.`);
      },
    },
  },
  {
    id: "padding",
    title: "Padding must be zero",
    text: [
      "Variable-length `opaque` data is encoded like a string: length, bytes, padding. File handles are opaque data.",
      "The padding bytes must be zero, so a strict decoder rejects anything else.",
    ],
    cite: [
      { rfc: RFC4506, section: "4.10", title: "Variable-Length Opaque Data" },
      { rfc: RFC4506, section: "3", title: "Basic Block Size" },
    ],
    start: { kind: "opaque", value: "ca fe 01" },
    task: {
      goal: "In the bytes, change the last 00, which is padding, to anything else, such as ff.",
      check: (run) =>
        run.errorCode === "nonzero-padding"
          ? ok(`Rejected: ${run.decoded?.error}.`)
          : notYet("The padding still decodes."),
    },
  },
  {
    id: "array",
    title: "Variable-length arrays",
    text: [
      "A variable-length array is a four-byte count, then each element. Each `unsigned int` here takes four bytes.",
      "This array has the shape of AUTH_SYS's supplementary group IDs, which come back in chapter 2.",
      "A decoder must not trust the count. Every element needs at least four bytes, so a count that cannot fit in the bytes left is an error before anything is allocated.",
    ],
    cite: [{ rfc: RFC4506, section: "4.13", title: "Variable-Length Array" }],
    start: { kind: "array", value: "1000, 27" },
    task: {
      goal: "In the bytes, change the count (the first group, 00000002) to a number from 3 to 16, such as 00000005.",
      check: (run) =>
        run.errorCode === "short-buffer" && run.edited
          ? ok(`Rejected: ${run.decoded?.error}.`)
          : run.errorCode === "length-limit"
            ? notYet(
                `That count is over the array's limit of ${GIDS_MAX}, a different error. Try 3 to ${GIDS_MAX}.`,
              )
            : notYet("The count still matches the bytes."),
    },
  },
  {
    id: "optional",
    title: "Optional data",
    text: [
      "`type *name` is optional data: a `bool` saying whether a value follows, then the value if it does.",
      "NFSv3 uses the same shape for `post_op_attr`, which carries attributes only when the server has them.",
    ],
    cite: [{ rfc: RFC4506, section: "4.19", title: "Optional-Data" }],
    start: { kind: "optional", value: "4096" },
    task: {
      goal: "Empty the value box so no value is sent, and see how many bytes are left.",
      check: (run) =>
        run.decoded && !run.decoded.error && run.decoded.value === "(absent)"
          ? ok(
              `${run.decoded.bytes.length} bytes: only the FALSE discriminant.`,
            )
          : notYet("A value is still present."),
    },
  },
  {
    id: "struct",
    title: "Structures",
    text: [
      "A `struct` is its members in order, with nothing between them: no tags, no lengths, no padding beyond the members' own.",
      "This is the Portmapper's `mapping`, which you will send in chapter 5. It names a program, a version and a protocol, and holds the port.",
    ],
    cite: [
      { rfc: RFC4506, section: "4.14", title: "Structure" },
      {
        rfc: 1833,
        section: "3.1",
        title: "Port Mapper Protocol Specification",
      },
    ],
    start: { kind: "struct", value: `100005, 3, ${IPPROTO_TCP}, 0` },
    task: {
      goal: "Change the mapping to NFS version 3 over TCP on port 2049: 100003, 3, 6, 2049.",
      check: (run) => {
        const value = run.decoded?.error ? undefined : run.decoded?.value;
        return value === "100003, 3, 6, 2049"
          ? ok(
              "Sixteen bytes: four unsigned ints, one after another. Nothing in the bytes names the fields.",
            )
          : notYet("The mapping on the bench describes something else.");
      },
    },
  },
];
