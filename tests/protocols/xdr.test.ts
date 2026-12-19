import { describe, expect, it } from "vitest";
import {
  fieldPathAt,
  fromHex,
  toHex,
  XdrError,
  XdrReader,
  XdrWriter,
} from "$lib/protocols/xdr";

function encode(build: (w: XdrWriter) => void) {
  const w = new XdrWriter();
  build(w);
  return w.finish();
}

function decodeError(hex: string, read: (r: XdrReader) => unknown): XdrError {
  try {
    read(new XdrReader(fromHex(hex)));
  } catch (error) {
    if (error instanceof XdrError) return error;
    throw error;
  }
  throw new Error("expected an XdrError");
}

describe("XDR encoding fixtures (RFC 4506 §4)", () => {
  it("encodes integers big-endian in four or eight bytes", () => {
    const { bytes } = encode((w) => {
      w.uint32("u", 0x01020304);
      w.int32("i", -2);
      w.uint64("h", 0x0102030405060708n);
      w.bool("b", true);
    });
    expect(toHex(bytes)).toBe(
      "01020304" + "fffffffe" + "0102030405060708" + "00000001",
    );
  });

  it("pads strings and opaque data to a four-byte boundary with zeros", () => {
    const { bytes, fields } = encode((w) => {
      w.string("name", "string<>", "abcde", 255);
      w.opaque(
        "data",
        "opaque<>",
        new Uint8Array([0xaa, 0xbb, 0xcc, 0xdd]),
        64,
      );
      w.fixedOpaque("tag", "opaque[3]", new Uint8Array([1, 2, 3]));
    });
    expect(toHex(bytes)).toBe(
      "00000005" + "6162636465000000" + "00000004" + "aabbccdd" + "01020300",
    );
    expect(fields.map((f) => [f.name, f.offset, f.length])).toEqual([
      ["name", 0, 12],
      ["data", 12, 8],
      ["tag", 20, 4],
    ]);
    expect(fields[0]?.children.map((f) => f.name)).toEqual([
      "length",
      "data",
      "padding",
    ]);
  });

  it("encodes an empty string as a zero length and nothing else", () => {
    expect(toHex(encode((w) => w.string("s", "string<>", "", 8)).bytes)).toBe(
      "00000000",
    );
  });

  it("encodes variable arrays and optional data", () => {
    const { bytes } = encode((w) => {
      w.array("gids", "unsigned int<16>", [10, 20], 16, (gid) =>
        w.uint32("gid", gid),
      );
      w.optional(
        "attr",
        "post_op_attr",
        "attributes_follow",
        undefined,
        () => {},
      );
      w.optional("attr", "post_op_attr", "attributes_follow", 7, (v) =>
        w.uint32("v", v),
      );
    });
    expect(toHex(bytes)).toBe(
      "00000002" +
        "0000000a" +
        "00000014" +
        "00000000" +
        "00000001" +
        "00000007",
    );
  });

  it("back-patches the length of nested opaque bodies and lists fields in wire order", () => {
    const { bytes, fields } = encode((w) =>
      w.opaqueWith("body", "opaque<400>", 400, () => {
        w.uint32("a", 1);
        w.string("s", "string<>", "x", 8);
      }),
    );
    expect(toHex(bytes)).toBe(
      "0000000c" + "00000001" + "00000001" + "78000000",
    );
    expect(fields[0]?.children.map((f) => f.name)).toEqual(["length", "body"]);
  });

  it("rejects values outside their range and data over its declared limit", () => {
    expect(() => encode((w) => w.uint32("u", -1))).toThrow(XdrError);
    expect(() => encode((w) => w.uint32("u", 2 ** 32))).toThrow(XdrError);
    expect(() => encode((w) => w.int32("i", 2 ** 31))).toThrow(XdrError);
    expect(() => encode((w) => w.uint64("h", -1n))).toThrow(XdrError);
    expect(() => encode((w) => w.string("s", "string<4>", "hello", 4))).toThrow(
      /limit of 4/,
    );
  });
});

describe("XDR decoding", () => {
  it("round-trips every primitive", () => {
    const { bytes } = encode((w) => {
      w.uint32("u", 4_000_000_000);
      w.int32("i", -123);
      w.uint64("h", 2n ** 64n - 1n);
      w.bool("b", false);
      w.string("s", "string<>", "héllo", 255);
      w.opaque("o", "opaque<>", new Uint8Array([9, 8, 7]), 8);
      w.array("a", "int<>", [1, 2, 3], 3, (v) => w.int32("v", v));
      w.optional("p", "int *", "follows", 5, (v) => w.int32("v", v));
    });
    const r = new XdrReader(bytes);
    expect(r.uint32("u")).toBe(4_000_000_000);
    expect(r.int32("i")).toBe(-123);
    expect(r.uint64("h")).toBe(2n ** 64n - 1n);
    expect(r.bool("b")).toBe(false);
    expect(r.string("s", "string<>", 255)).toBe("héllo");
    expect(Array.from(r.opaque("o", "opaque<>", 8))).toEqual([9, 8, 7]);
    expect(r.array("a", "int<>", 3, () => r.int32("v"))).toEqual([1, 2, 3]);
    expect(r.optional("p", "int *", "follows", () => r.int32("v"))).toBe(5);
    r.assertEnd("test values");
  });

  it("records the same field tree the encoder does", () => {
    const build = (w: XdrWriter) => {
      w.uint32("xid", 1);
      w.struct("pair", "pair", () => {
        w.string("name", "string<>", "ab", 8);
        w.bool("flag", true);
      });
    };
    const { bytes, fields } = encode(build);
    const r = new XdrReader(bytes);
    r.uint32("xid");
    r.struct("pair", "pair", () => {
      r.string("name", "string<>", 8);
      r.bool("flag");
    });
    expect(r.fields()).toEqual(fields);
  });

  it("finds the deepest field containing a byte", () => {
    const { fields } = encode((w) =>
      w.struct("s", "s", () => w.string("name", "string<>", "abc", 8)),
    );
    expect(fieldPathAt(fields, 5).map((f) => f.name)).toEqual([
      "s",
      "name",
      "data",
    ]);
    expect(fieldPathAt(fields, 7).map((f) => f.name)).toEqual([
      "s",
      "name",
      "padding",
    ]);
    expect(fieldPathAt(fields, 8)).toEqual([]);
  });

  it("rejects short input with the offset where it ran out", () => {
    const error = decodeError("000000", (r) => r.uint32("xid"));
    expect(error.code).toBe("short-buffer");
    expect(error.offset).toBe(0);
    expect(
      decodeError("00000008616263", (r) => r.opaque("o", "opaque<>", 64)).code,
    ).toBe("short-buffer");
    expect(
      decodeError("00000001", (r) => (r.uint32("a"), r.uint64("h"))).offset,
    ).toBe(4);
  });

  it("rejects nonzero padding", () => {
    const error = decodeError("00000001" + "61000100", (r) =>
      r.string("s", "string<>", 8),
    );
    expect(error.code).toBe("nonzero-padding");
    expect(error.offset).toBe(6);
  });

  it("rejects lengths over the declared limit before reading the data", () => {
    const error = decodeError("00000041", (r) =>
      r.opaque("fh", "opaque<64>", 64),
    );
    expect(error.code).toBe("length-limit");
  });

  it("rejects array counts that cannot fit in the remaining bytes", () => {
    expect(
      decodeError("ffffffff", (r) =>
        r.array("a", "int<>", 2 ** 32, () => r.int32("v")),
      ).code,
    ).toBe("short-buffer");
    expect(
      decodeError("00000011", (r) =>
        r.array("gids", "unsigned int<16>", 16, () => r.uint32("g")),
      ).code,
    ).toBe("length-limit");
  });

  it("rejects bools other than 0 and 1, undeclared enum values and invalid UTF-8", () => {
    expect(decodeError("00000002", (r) => r.bool("b")).code).toBe(
      "invalid-bool",
    );
    expect(
      decodeError("00000009", (r) =>
        r.enumeration("e", "msg_type", { 0: "CALL", 1: "REPLY" }),
      ).code,
    ).toBe("invalid-enum");
    expect(
      decodeError("00000001" + "ff000000", (r) => r.string("s", "string<>", 8))
        .code,
    ).toBe("invalid-string");
  });

  it("confines nested bodies to their declared length", () => {
    // Declares 8 bytes but the body reads only 4.
    const short = decodeError("00000008" + "00000001" + "00000002", (r) =>
      r.opaqueWith("cred", "opaque<400>", 400, () => r.uint32("a")),
    );
    expect(short.code).toBe("length-mismatch");
    // Declares 4 bytes but the body tries to read 8.
    const over = decodeError("00000004" + "00000001" + "00000002", (r) =>
      r.opaqueWith("cred", "opaque<400>", 400, () => r.uint64("h")),
    );
    expect(over.code).toBe("short-buffer");
  });

  it("rejects trailing bytes when asked", () => {
    const r = new XdrReader(fromHex("0000000100000002"));
    r.uint32("a");
    expect(() => r.assertEnd("arguments")).toThrow(
      /4 unexpected bytes after arguments/,
    );
  });
});
