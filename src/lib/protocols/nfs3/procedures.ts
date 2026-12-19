import { enumLabel, type XdrReader, type XdrWriter } from "../xdr";
import {
  NFS3_UNBOUNDED,
  Nfsstat3,
  NFSSTAT3_NAMES,
  type Nfsstat3Error,
} from "./constants";
import {
  decodeFattr3,
  decodeFh3,
  decodePostOpAttr,
  encodeFattr3,
  encodeFh3,
  encodePostOpAttr,
  type Fattr3,
} from "./types";

// Arguments and results for GETATTR, LOOKUP and READ (RFC 1813 §3.3.1, §3.3.3, §3.3.6).

export interface GetattrArgs {
  readonly object: Uint8Array;
}

export type GetattrResult =
  | { readonly status: typeof Nfsstat3.NFS3_OK; readonly attributes: Fattr3 }
  | { readonly status: Nfsstat3Error };

export interface LookupArgs {
  readonly dir: Uint8Array;
  readonly name: string;
}

export type LookupResult =
  | {
      readonly status: typeof Nfsstat3.NFS3_OK;
      readonly object: Uint8Array;
      readonly objectAttributes?: Fattr3;
      readonly dirAttributes?: Fattr3;
    }
  | { readonly status: Nfsstat3Error; readonly dirAttributes?: Fattr3 };

export interface ReadArgs {
  readonly file: Uint8Array;
  readonly offset: bigint;
  readonly count: number;
}

export type ReadResult =
  | {
      readonly status: typeof Nfsstat3.NFS3_OK;
      readonly fileAttributes?: Fattr3;
      readonly count: number;
      readonly eof: boolean;
      readonly data: Uint8Array;
    }
  | { readonly status: Nfsstat3Error; readonly fileAttributes?: Fattr3 };

function encodeStatus(w: XdrWriter, status: Nfsstat3): void {
  w.enumeration(
    "status",
    "nfsstat3",
    status,
    enumLabel(NFSSTAT3_NAMES, status),
  );
}

function decodeStatus(r: XdrReader): Nfsstat3 {
  return r.enumeration("status", "nfsstat3", NFSSTAT3_NAMES) as Nfsstat3;
}

export function encodeGetattrArgs(w: XdrWriter, args: GetattrArgs): void {
  encodeFh3(w, "object", args.object);
}

export function decodeGetattrArgs(r: XdrReader): GetattrArgs {
  return { object: decodeFh3(r, "object") };
}

export function encodeGetattrResult(w: XdrWriter, result: GetattrResult): void {
  encodeStatus(w, result.status);
  if (result.status === Nfsstat3.NFS3_OK) {
    const { attributes } = result;
    w.struct("resok", "GETATTR3resok", () =>
      encodeFattr3(w, "obj_attributes", attributes),
    );
  }
}

export function decodeGetattrResult(r: XdrReader): GetattrResult {
  const status = decodeStatus(r);
  if (status !== Nfsstat3.NFS3_OK) return { status };
  return {
    status,
    attributes: r.struct("resok", "GETATTR3resok", () =>
      decodeFattr3(r, "obj_attributes"),
    ),
  };
}

/** LOOKUP3args holds a diropargs3: a directory handle and a filename3. */
export function encodeLookupArgs(w: XdrWriter, args: LookupArgs): void {
  w.struct("what", "diropargs3", () => {
    encodeFh3(w, "dir", args.dir);
    w.string("name", "filename3", args.name, NFS3_UNBOUNDED);
  });
}

export function decodeLookupArgs(r: XdrReader): LookupArgs {
  return r.struct("what", "diropargs3", () => ({
    dir: decodeFh3(r, "dir"),
    name: r.string("name", "filename3", NFS3_UNBOUNDED),
  }));
}

export function encodeLookupResult(w: XdrWriter, result: LookupResult): void {
  encodeStatus(w, result.status);
  if (result.status === Nfsstat3.NFS3_OK) {
    const ok = result;
    w.struct("resok", "LOOKUP3resok", () => {
      encodeFh3(w, "object", ok.object);
      encodePostOpAttr(w, "obj_attributes", ok.objectAttributes);
      encodePostOpAttr(w, "dir_attributes", ok.dirAttributes);
    });
  } else {
    const fail = result;
    w.struct("resfail", "LOOKUP3resfail", () =>
      encodePostOpAttr(w, "dir_attributes", fail.dirAttributes),
    );
  }
}

export function decodeLookupResult(r: XdrReader): LookupResult {
  const status = decodeStatus(r);
  if (status === Nfsstat3.NFS3_OK) {
    return r.struct("resok", "LOOKUP3resok", () => ({
      status,
      object: decodeFh3(r, "object"),
      objectAttributes: decodePostOpAttr(r, "obj_attributes"),
      dirAttributes: decodePostOpAttr(r, "dir_attributes"),
    }));
  }
  return r.struct("resfail", "LOOKUP3resfail", () => ({
    status,
    dirAttributes: decodePostOpAttr(r, "dir_attributes"),
  }));
}

export function encodeReadArgs(w: XdrWriter, args: ReadArgs): void {
  encodeFh3(w, "file", args.file);
  w.uint64("offset", args.offset, "offset3");
  w.uint32("count", args.count, "count3");
}

export function decodeReadArgs(r: XdrReader): ReadArgs {
  return {
    file: decodeFh3(r, "file"),
    offset: r.uint64("offset", "offset3"),
    count: r.uint32("count", "count3"),
  };
}

export function encodeReadResult(w: XdrWriter, result: ReadResult): void {
  encodeStatus(w, result.status);
  if (result.status === Nfsstat3.NFS3_OK) {
    const ok = result;
    w.struct("resok", "READ3resok", () => {
      encodePostOpAttr(w, "file_attributes", ok.fileAttributes);
      w.uint32("count", ok.count, "count3");
      w.bool("eof", ok.eof);
      w.opaque("data", "opaque<>", ok.data, NFS3_UNBOUNDED);
    });
  } else {
    const fail = result;
    w.struct("resfail", "READ3resfail", () =>
      encodePostOpAttr(w, "file_attributes", fail.fileAttributes),
    );
  }
}

export function decodeReadResult(r: XdrReader): ReadResult {
  const status = decodeStatus(r);
  if (status === Nfsstat3.NFS3_OK) {
    return r.struct("resok", "READ3resok", () => ({
      status,
      fileAttributes: decodePostOpAttr(r, "file_attributes"),
      count: r.uint32("count", "count3"),
      eof: r.bool("eof"),
      data: r.opaque("data", "opaque<>", NFS3_UNBOUNDED),
    }));
  }
  return r.struct("resfail", "READ3resfail", () => ({
    status,
    fileAttributes: decodePostOpAttr(r, "file_attributes"),
  }));
}
