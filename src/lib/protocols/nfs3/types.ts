import { enumLabel, type XdrReader, type XdrWriter } from "../xdr";
import { FTYPE3_NAMES, NFS3_FHSIZE, type Ftype3 } from "./constants";

// Basic NFS version 3 data types (RFC 1813 §2.5).

export interface NfsTime3 {
  readonly seconds: number;
  readonly nseconds: number;
}

export interface Specdata3 {
  readonly specdata1: number;
  readonly specdata2: number;
}

/** fattr3: the attributes of a file system object. */
export interface Fattr3 {
  readonly type: Ftype3;
  readonly mode: number;
  readonly nlink: number;
  readonly uid: number;
  readonly gid: number;
  readonly size: bigint;
  readonly used: bigint;
  readonly rdev: Specdata3;
  readonly fsid: bigint;
  readonly fileid: bigint;
  readonly atime: NfsTime3;
  readonly mtime: NfsTime3;
  readonly ctime: NfsTime3;
}

/** fattr3 always occupies 84 bytes on the wire. */
export const FATTR3_BYTES = 84;

export function formatMode(mode: number): string {
  return `0${(mode & 0o7777).toString(8).padStart(3, "0")}`;
}

/** nfs_fh3: an opaque handle of at most 64 bytes, meaningful only to the server. */
export function encodeFh3(
  w: XdrWriter,
  name: string,
  handle: Uint8Array,
): void {
  w.struct(name, "nfs_fh3", () =>
    w.opaque("data", "opaque<64>", handle, NFS3_FHSIZE),
  );
}

export function decodeFh3(r: XdrReader, name: string): Uint8Array {
  return r.struct(name, "nfs_fh3", () =>
    r.opaque("data", "opaque<64>", NFS3_FHSIZE),
  );
}

function encodeTime(w: XdrWriter, name: string, time: NfsTime3): void {
  w.struct(name, "nfstime3", () => {
    w.uint32("seconds", time.seconds);
    w.uint32("nseconds", time.nseconds);
  });
}

function decodeTime(r: XdrReader, name: string): NfsTime3 {
  return r.struct(name, "nfstime3", () => ({
    seconds: r.uint32("seconds"),
    nseconds: r.uint32("nseconds"),
  }));
}

export function encodeFattr3(w: XdrWriter, name: string, attr: Fattr3): void {
  w.struct(
    name,
    "fattr3",
    () => {
      w.enumeration(
        "type",
        "ftype3",
        attr.type,
        enumLabel(FTYPE3_NAMES, attr.type),
      );
      w.uint32("mode", attr.mode, "mode3", formatMode(attr.mode));
      w.uint32("nlink", attr.nlink);
      w.uint32("uid", attr.uid, "uid3");
      w.uint32("gid", attr.gid, "gid3");
      w.uint64("size", attr.size, "size3");
      w.uint64("used", attr.used, "size3");
      w.struct("rdev", "specdata3", () => {
        w.uint32("specdata1", attr.rdev.specdata1);
        w.uint32("specdata2", attr.rdev.specdata2);
      });
      w.uint64("fsid", attr.fsid);
      w.uint64("fileid", attr.fileid, "fileid3");
      encodeTime(w, "atime", attr.atime);
      encodeTime(w, "mtime", attr.mtime);
      encodeTime(w, "ctime", attr.ctime);
    },
    `fileid ${attr.fileid}`,
  );
}

export function decodeFattr3(r: XdrReader, name: string): Fattr3 {
  return r.struct(
    name,
    "fattr3",
    () => ({
      type: r.enumeration("type", "ftype3", FTYPE3_NAMES) as Ftype3,
      mode: r.uint32("mode", "mode3", formatMode),
      nlink: r.uint32("nlink"),
      uid: r.uint32("uid", "uid3"),
      gid: r.uint32("gid", "gid3"),
      size: r.uint64("size", "size3"),
      used: r.uint64("used", "size3"),
      rdev: r.struct("rdev", "specdata3", () => ({
        specdata1: r.uint32("specdata1"),
        specdata2: r.uint32("specdata2"),
      })),
      fsid: r.uint64("fsid"),
      fileid: r.uint64("fileid", "fileid3"),
      atime: decodeTime(r, "atime"),
      mtime: decodeTime(r, "mtime"),
      ctime: decodeTime(r, "ctime"),
    }),
    (attr) => `fileid ${attr.fileid}`,
  );
}

/** post_op_attr: a union on `bool attributes_follow` (RFC 1813 §2.6). */
export function encodePostOpAttr(
  w: XdrWriter,
  name: string,
  attr: Fattr3 | undefined,
): void {
  w.optional(name, "post_op_attr", "attributes_follow", attr, (value) =>
    encodeFattr3(w, "attributes", value),
  );
}

export function decodePostOpAttr(
  r: XdrReader,
  name: string,
): Fattr3 | undefined {
  return r.optional(name, "post_op_attr", "attributes_follow", () =>
    decodeFattr3(r, "attributes"),
  );
}
