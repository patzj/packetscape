import { describe, expect, it } from "vitest";
import {
  decodeMntArgs,
  decodeMntResult,
  encodeMntArgs,
  encodeMntResult,
  MountStat3,
  type MntResult,
} from "$lib/protocols/mount";
import {
  decodeFattr3,
  decodeGetattrResult,
  decodeLookupArgs,
  decodeLookupResult,
  decodeReadArgs,
  decodeReadResult,
  encodeFattr3,
  encodeGetattrResult,
  encodeLookupArgs,
  encodeLookupResult,
  encodeReadArgs,
  encodeReadResult,
  FATTR3_BYTES,
  Ftype3,
  Nfsstat3,
  type Fattr3,
  type LookupResult,
  type ReadResult,
} from "$lib/protocols/nfs3";
import {
  decodeGetportResult,
  decodeMapping,
  encodeGetportResult,
  encodeMapping,
  IPPROTO_TCP,
} from "$lib/protocols/portmap";
import {
  fromHex,
  toHex,
  XdrError,
  XdrReader,
  XdrWriter,
} from "$lib/protocols/xdr";

function bytesOf(build: (w: XdrWriter) => void): Uint8Array {
  const w = new XdrWriter();
  build(w);
  return w.finish().bytes;
}

function roundTrip<T>(
  encode: (w: XdrWriter) => void,
  decode: (r: XdrReader) => T,
): T {
  const r = new XdrReader(bytesOf(encode));
  const value = decode(r);
  r.assertEnd("value");
  return value;
}

const HANDLE = fromHex("00000001" + "0000000000000003" + "00000000");

const ATTR: Fattr3 = {
  type: Ftype3.NF3REG,
  mode: 0o644,
  nlink: 1,
  uid: 1000,
  gid: 1000,
  size: 13n,
  used: 4096n,
  rdev: { specdata1: 0, specdata2: 0 },
  fsid: 1n,
  fileid: 3n,
  atime: { seconds: 1767225600, nseconds: 0 },
  mtime: { seconds: 1767225600, nseconds: 5 },
  ctime: { seconds: 1767225600, nseconds: 5 },
};

describe("Portmapper (RFC 1833 §3)", () => {
  it("encodes a GETPORT mapping and its port result", () => {
    const mapping = {
      program: 100005,
      version: 3,
      protocol: IPPROTO_TCP,
      port: 0,
    };
    expect(toHex(bytesOf((w) => encodeMapping(w, "map", mapping)))).toBe(
      "000186a5" + "00000003" + "00000006" + "00000000",
    );
    expect(
      roundTrip(
        (w) => encodeMapping(w, "map", mapping),
        (r) => decodeMapping(r, "map"),
      ),
    ).toEqual(mapping);
    expect(
      roundTrip((w) => encodeGetportResult(w, 2049), decodeGetportResult),
    ).toBe(2049);
  });

  it("rejects a truncated mapping", () => {
    expect(() =>
      decodeMapping(new XdrReader(fromHex("000186a5" + "00000003")), "map"),
    ).toThrow(XdrError);
  });
});

describe("MOUNT v3 (RFC 1813 Appendix I)", () => {
  it("encodes the dirpath argument", () => {
    expect(toHex(bytesOf((w) => encodeMntArgs(w, "/export")))).toBe(
      "00000007" + "2f6578706f727400",
    );
    expect(roundTrip((w) => encodeMntArgs(w, "/export"), decodeMntArgs)).toBe(
      "/export",
    );
  });

  it("encodes MNT3_OK with the handle and auth flavors", () => {
    const ok: MntResult = {
      status: MountStat3.MNT3_OK,
      fhandle: HANDLE,
      authFlavors: [1],
    };
    expect(toHex(bytesOf((w) => encodeMntResult(w, ok)))).toBe(
      "00000000" + "00000010" + toHex(HANDLE) + "00000001" + "00000001",
    );
    expect(roundTrip((w) => encodeMntResult(w, ok), decodeMntResult)).toEqual(
      ok,
    );
  });

  it("encodes an error status alone", () => {
    const refused: MntResult = { status: MountStat3.MNT3ERR_ACCES };
    expect(toHex(bytesOf((w) => encodeMntResult(w, refused)))).toBe("0000000d");
    expect(
      roundTrip((w) => encodeMntResult(w, refused), decodeMntResult),
    ).toEqual(refused);
  });

  it("rejects dirpaths over MNTPATHLEN and handles over FHSIZE3", () => {
    expect(() => bytesOf((w) => encodeMntArgs(w, "/".repeat(1025)))).toThrow(
      /limit of 1024/,
    );
    expect(() =>
      decodeMntResult(new XdrReader(fromHex("00000000" + "00000041"))),
    ).toThrow(/limit of 64/);
  });
});

describe("NFSv3 types and procedures (RFC 1813 §2.5, §3.3)", () => {
  it("encodes fattr3 in a fixed 84 bytes, in declaration order", () => {
    const bytes = bytesOf((w) => encodeFattr3(w, "attr", ATTR));
    expect(bytes.length).toBe(FATTR3_BYTES);
    expect(toHex(bytes)).toBe(
      "00000001" + // type NF3REG
        "000001a4" + // mode 0644
        "00000001" + // nlink
        "000003e8" + // uid
        "000003e8" + // gid
        "000000000000000d" + // size
        "0000000000001000" + // used
        "0000000000000000" + // rdev
        "0000000000000001" + // fsid
        "0000000000000003" + // fileid
        "6955b90000000000" + // atime
        "6955b90000000005" + // mtime
        "6955b90000000005", // ctime
    );
    expect(
      roundTrip(
        (w) => encodeFattr3(w, "attr", ATTR),
        (r) => decodeFattr3(r, "attr"),
      ),
    ).toEqual(ATTR);
  });

  it("encodes LOOKUP arguments as a diropargs3", () => {
    const args = { dir: HANDLE, name: "docs" };
    expect(toHex(bytesOf((w) => encodeLookupArgs(w, args)))).toBe(
      "00000010" + toHex(HANDLE) + "00000004" + "646f6373",
    );
    expect(
      roundTrip((w) => encodeLookupArgs(w, args), decodeLookupArgs),
    ).toEqual(args);
  });

  it("round-trips LOOKUP success and failure results", () => {
    const ok: LookupResult = {
      status: Nfsstat3.NFS3_OK,
      object: HANDLE,
      objectAttributes: ATTR,
      dirAttributes: undefined,
    };
    expect(
      roundTrip((w) => encodeLookupResult(w, ok), decodeLookupResult),
    ).toEqual(ok);
    const fail: LookupResult = {
      status: Nfsstat3.NFS3ERR_NOENT,
      dirAttributes: ATTR,
    };
    expect(
      roundTrip((w) => encodeLookupResult(w, fail), decodeLookupResult),
    ).toEqual(fail);
    expect(
      toHex(
        bytesOf((w) =>
          encodeLookupResult(w, { status: Nfsstat3.NFS3ERR_NOTDIR }),
        ),
      ),
    ).toBe("00000014" + "00000000");
  });

  it("encodes READ arguments with a 64-bit offset", () => {
    const args = { file: HANDLE, offset: 4096n, count: 512 };
    expect(toHex(bytesOf((w) => encodeReadArgs(w, args)))).toBe(
      "00000010" + toHex(HANDLE) + "0000000000001000" + "00000200",
    );
    expect(roundTrip((w) => encodeReadArgs(w, args), decodeReadArgs)).toEqual(
      args,
    );
  });

  it("encodes a short READ result with eof and padded data", () => {
    const short: ReadResult = {
      status: Nfsstat3.NFS3_OK,
      fileAttributes: undefined,
      count: 5,
      eof: true,
      data: new TextEncoder().encode("hello"),
    };
    expect(toHex(bytesOf((w) => encodeReadResult(w, short)))).toBe(
      "00000000" +
        "00000000" +
        "00000005" +
        "00000001" +
        "00000005" +
        "68656c6c6f000000",
    );
    expect(
      roundTrip((w) => encodeReadResult(w, short), decodeReadResult),
    ).toEqual(short);
    const stale: ReadResult = {
      status: Nfsstat3.NFS3ERR_STALE,
      fileAttributes: undefined,
    };
    expect(
      roundTrip((w) => encodeReadResult(w, stale), decodeReadResult),
    ).toEqual(stale);
  });

  it("round-trips GETATTR results", () => {
    const ok = { status: Nfsstat3.NFS3_OK, attributes: ATTR } as const;
    expect(
      roundTrip((w) => encodeGetattrResult(w, ok), decodeGetattrResult),
    ).toEqual(ok);
  });

  it("rejects malformed results", () => {
    // Undeclared nfsstat3.
    expect(() =>
      decodeGetattrResult(new XdrReader(fromHex("00000003"))),
    ).toThrow(/nfsstat3/);
    // An eof that is not a bool.
    expect(() =>
      decodeReadResult(
        new XdrReader(
          fromHex(
            "00000000" + "00000000" + "00000000" + "00000002" + "00000000",
          ),
        ),
      ),
    ).toThrow(/not a bool/);
    // A file handle longer than NFS3_FHSIZE.
    expect(() => decodeLookupArgs(new XdrReader(fromHex("00000044")))).toThrow(
      /limit of 64/,
    );
    // Truncated attributes.
    expect(() =>
      decodeFattr3(new XdrReader(fromHex("00000001000001a4")), "attr"),
    ).toThrow(/remain/);
  });
});
