import {
  decodeGetattrArgs,
  decodeLookupArgs,
  decodeReadArgs,
  encodeGetattrResult,
  encodeLookupResult,
  encodeReadResult,
  Nfs3Proc,
  Nfsstat3,
  NFSSTAT3_NAMES,
  type Fattr3,
  type GetattrResult,
  type LookupResult,
  type Nfsstat3Error,
  type ReadResult,
} from "$lib/protocols/nfs3";
import {
  decodeMntArgs,
  encodeMntResult,
  MOUNT_STAT_NAMES,
  MountProc3,
  MountStat3,
  type MntResult,
} from "$lib/protocols/mount";
import { AuthFlavor } from "$lib/protocols/rpc";
import {
  decodeMapping,
  encodeGetportResult,
  PmapProc,
  PORT_NOT_REGISTERED,
  PROTOCOL_NAMES,
} from "$lib/protocols/portmap";
import { enumLabel, type XdrReader, type XdrWriter } from "$lib/protocols/xdr";
import {
  FsError,
  getNode,
  isWithin,
  MAX_NAME_BYTES,
  normalizePath,
  pathOf,
  resolvePath,
  type FsNode,
} from "./filesystem";
import { decodeHandle, HANDLE_BYTES } from "./handles";
import {
  attributesOf,
  issueHandle,
  Permission,
  permits,
  REGISTRATIONS,
  tick,
  type Caller,
  type ServerState,
  type ServiceName,
} from "./state";

export type TouchRole = "export" | "directory" | "object" | "file";

export interface Touch {
  readonly fileid: number;
  readonly role: TouchRole;
}

export interface ProcedureOutcome {
  readonly status: string;
  readonly ok: boolean;
  readonly touched: readonly Touch[];
  readonly notes: readonly string[];
  /** Port a GETPORT resolved to, when it found a registration. */
  readonly mappedPort?: number;
  encode(w: XdrWriter): void;
}

export interface CallContext {
  readonly state: ServerState;
  /** AUTH_SYS identity, or undefined for other flavors. */
  readonly caller: Caller | undefined;
  readonly xid: number;
}

export interface ProcedureHandler {
  /** Short procedure name, such as LOOKUP. */
  readonly name: string;
  readonly argsType: string;
  readonly resultsType: string;
  /** Decodes the arguments (throwing XdrError if they are garbage) and returns the work to run. */
  prepare(r: XdrReader): (ctx: CallContext) => ProcedureOutcome;
}

export interface ServiceDefinition {
  readonly program: number;
  readonly version: number;
  /** Credential flavors the service accepts; others get AUTH_TOOWEAK (server policy). */
  readonly flavors: readonly number[];
  readonly procedures: ReadonlyMap<number, ProcedureHandler>;
}

interface Executed<R> {
  readonly result: R;
  readonly status: string;
  readonly ok: boolean;
  readonly touched?: readonly Touch[];
  readonly notes?: readonly string[];
  readonly mappedPort?: number;
}

function defineProcedure<A, R>(spec: {
  name: string;
  argsType: string;
  resultsType: string;
  decodeArgs: (r: XdrReader) => A;
  run: (ctx: CallContext, args: A) => Executed<R>;
  encodeResult: (w: XdrWriter, result: R) => void;
}): ProcedureHandler {
  return {
    name: spec.name,
    argsType: spec.argsType,
    resultsType: spec.resultsType,
    prepare(r) {
      const args = spec.decodeArgs(r);
      return (ctx) => {
        const done = spec.run(ctx, args);
        return {
          status: done.status,
          ok: done.ok,
          touched: done.touched ?? [],
          notes: done.notes ?? [],
          mappedPort: done.mappedPort,
          encode: (w) => spec.encodeResult(w, done.result),
        };
      };
    },
  };
}

/**
 * NULL: void arguments, void results, no work. Every program has one at
 * procedure 0 so a client can check that the service answers (RFC 1833 §3.1,
 * RFC 1813 §3.3.0 and §5.2.0).
 */
const nullProcedure = defineProcedure<void, void>({
  name: "NULL",
  argsType: "void",
  resultsType: "void",
  decodeArgs: () => undefined,
  run: () => ({
    result: undefined,
    status: "OK",
    ok: true,
    notes: ["NULL does nothing and returns nothing: the service is up."],
  }),
  encodeResult: () => {},
});

// --- Portmapper (RFC 1833 §3) ---

const getport = defineProcedure({
  name: "GETPORT",
  argsType: "mapping",
  resultsType: "unsigned int",
  decodeArgs: (r) => decodeMapping(r, "map"),
  run: (_ctx, mapping) => {
    const match = REGISTRATIONS.find(
      (entry) =>
        entry.program === mapping.program &&
        entry.version === mapping.version &&
        entry.protocol === mapping.protocol,
    );
    const wanted = `program ${mapping.program} version ${mapping.version} over ${enumLabel(PROTOCOL_NAMES, mapping.protocol)}`;
    if (!match) {
      return {
        result: PORT_NOT_REGISTERED,
        status: "port 0",
        ok: false,
        notes: [
          `Nothing is registered for ${wanted}, so GETPORT returns 0 (RFC 1833 §3.2).`,
        ],
      };
    }
    return {
      result: match.port,
      status: `port ${match.port}`,
      ok: true,
      mappedPort: match.port,
      notes: [
        `${match.service} is registered for ${wanted} on port ${match.port}.`,
      ],
    };
  },
  encodeResult: encodeGetportResult,
});

export const PORTMAPPER_SERVICE: ServiceDefinition = {
  program: REGISTRATIONS[0]!.program,
  version: REGISTRATIONS[0]!.version,
  // The port mapper answers anyone (server policy).
  flavors: [AuthFlavor.AUTH_NONE, AuthFlavor.AUTH_SYS],
  procedures: new Map([
    [PmapProc.NULL, nullProcedure],
    [PmapProc.GETPORT, getport],
  ]),
};

// --- MOUNT v3 (RFC 1813 Appendix I) ---

function mountError(
  status: Exclude<MountStat3, typeof MountStat3.MNT3_OK>,
  note: string,
): Executed<MntResult> {
  return {
    result: { status },
    status: MOUNT_STAT_NAMES[status] ?? String(status),
    ok: false,
    notes: [note],
  };
}

const mnt = defineProcedure({
  name: "MNT",
  argsType: "dirpath",
  resultsType: "mountres3",
  decodeArgs: decodeMntArgs,
  run: (ctx, dirpath): Executed<MntResult> => {
    const { state } = ctx;
    let path: string;
    let node: FsNode;
    try {
      path = normalizePath(dirpath);
      node = resolvePath(state.fs, path);
    } catch (error) {
      if (!(error instanceof FsError)) throw error;
      if (error.code === "noent")
        return mountError(MountStat3.MNT3ERR_NOENT, `${error.message}.`);
      if (error.code === "notdir")
        return mountError(MountStat3.MNT3ERR_NOTDIR, `${error.message}.`);
      return mountError(MountStat3.MNT3ERR_INVAL, `${error.message}.`);
    }
    if (node.type !== "dir")
      return mountError(
        MountStat3.MNT3ERR_NOTDIR,
        `${path} is a file, not a directory.`,
      );
    const exported = state.settings.exports.some(
      (entry) => normalizePath(entry) === path,
    );
    if (!exported) {
      return {
        ...mountError(
          MountStat3.MNT3ERR_ACCES,
          `${path} exists but is not in the export list (server policy).`,
        ),
        touched: [{ fileid: node.fileid, role: "directory" }],
      };
    }
    const fhandle = issueHandle(state, node, "MNT", ctx.xid);
    return {
      result: {
        status: MountStat3.MNT3_OK,
        fhandle,
        authFlavors: [AuthFlavor.AUTH_SYS],
      },
      status: "MNT3_OK",
      ok: true,
      touched: [{ fileid: node.fileid, role: "export" }],
      notes: [
        `Issued the root handle of export ${path} (fileid ${node.fileid}). The server accepts AUTH_SYS.`,
      ],
    };
  },
  encodeResult: encodeMntResult,
});

export const MOUNT_SERVICE: ServiceDefinition = {
  program: REGISTRATIONS[1]!.program,
  version: REGISTRATIONS[1]!.version,
  flavors: [AuthFlavor.AUTH_SYS],
  procedures: new Map([
    [MountProc3.NULL, nullProcedure],
    [MountProc3.MNT, mnt],
  ]),
};

// --- NFS v3 (RFC 1813 §3.3) ---

type Resolved =
  | { readonly node: FsNode }
  | { readonly status: Nfsstat3Error; readonly note: string };

/** Turns a handle back into an object, or explains why it no longer names one. */
function resolveHandle(state: ServerState, handle: Uint8Array): Resolved {
  const contents = decodeHandle(handle);
  if (!contents) {
    return {
      status: Nfsstat3.NFS3ERR_BADHANDLE,
      note: `The handle is ${handle.length} bytes; this server only issues ${HANDLE_BYTES}-byte handles.`,
    };
  }
  if (contents.fsid !== state.fs.fsid) {
    return {
      status: Nfsstat3.NFS3ERR_STALE,
      note: `The handle names file system ${contents.fsid}, which this server does not have.`,
    };
  }
  const node = getNode(state.fs, contents.fileid);
  if (!node) {
    return {
      status: Nfsstat3.NFS3ERR_STALE,
      note: `fileid ${contents.fileid} no longer exists.`,
    };
  }
  if (node.generation !== contents.generation) {
    return {
      status: Nfsstat3.NFS3ERR_STALE,
      note: `fileid ${contents.fileid} was reused: the handle has generation ${contents.generation}, the file now has ${node.generation}.`,
    };
  }
  if (!exportRootOf(state, node)) {
    return {
      status: Nfsstat3.NFS3ERR_ACCES,
      note: `${pathOf(state.fs, node)} is outside every export (server policy).`,
    };
  }
  return { node };
}

function exportRootOf(state: ServerState, node: FsNode): FsNode | undefined {
  for (const entry of state.settings.exports) {
    try {
      const root = resolvePath(state.fs, entry);
      if (isWithin(state.fs, node, root)) return root;
    } catch (error) {
      if (!(error instanceof FsError)) throw error;
    }
  }
  return undefined;
}

function statusName(status: Nfsstat3): string {
  return NFSSTAT3_NAMES[status] ?? String(status);
}

function nfsError<R>(
  result: R,
  status: Nfsstat3Error,
  note: string,
  touched: Touch[] = [],
): Executed<R> {
  return {
    result,
    status: statusName(status),
    ok: false,
    notes: [note],
    touched,
  };
}

const getattr = defineProcedure({
  name: "GETATTR",
  argsType: "GETATTR3args",
  resultsType: "GETATTR3res",
  decodeArgs: decodeGetattrArgs,
  run: (ctx, args): Executed<GetattrResult> => {
    const resolved = resolveHandle(ctx.state, args.object);
    if ("status" in resolved)
      return nfsError(
        { status: resolved.status },
        resolved.status,
        resolved.note,
      );
    const { node } = resolved;
    return {
      result: {
        status: Nfsstat3.NFS3_OK,
        attributes: attributesOf(ctx.state, node),
      },
      status: "NFS3_OK",
      ok: true,
      touched: [{ fileid: node.fileid, role: "object" }],
      notes: [`Returned the attributes of ${pathOf(ctx.state.fs, node)}.`],
    };
  },
  encodeResult: encodeGetattrResult,
});

const lookup = defineProcedure({
  name: "LOOKUP",
  argsType: "LOOKUP3args",
  resultsType: "LOOKUP3res",
  decodeArgs: decodeLookupArgs,
  run: (ctx, args): Executed<LookupResult> => {
    const { state } = ctx;
    const resolved = resolveHandle(state, args.dir);
    if ("status" in resolved)
      return nfsError(
        { status: resolved.status },
        resolved.status,
        resolved.note,
      );
    const dir = resolved.node;
    const dirTouch: Touch[] = [{ fileid: dir.fileid, role: "directory" }];
    const dirAttributes: Fattr3 = attributesOf(state, dir);
    const fail = (status: Nfsstat3Error, note: string) =>
      nfsError({ status, dirAttributes }, status, note, dirTouch);
    const dirPath = pathOf(state.fs, dir);
    if (dir.type !== "dir")
      return fail(
        Nfsstat3.NFS3ERR_NOTDIR,
        `${dirPath} is a file, so it has no entries.`,
      );
    if (!ctx.caller || !permits(dir, ctx.caller, Permission.EXECUTE)) {
      return fail(
        Nfsstat3.NFS3ERR_ACCES,
        `uid ${ctx.caller?.uid ?? "?"} lacks search (x) permission on ${dirPath}.`,
      );
    }
    if (new TextEncoder().encode(args.name).length > MAX_NAME_BYTES) {
      return fail(
        Nfsstat3.NFS3ERR_NAMETOOLONG,
        `Names are limited to ${MAX_NAME_BYTES} bytes (server policy).`,
      );
    }
    let found: FsNode | undefined;
    let note: string;
    if (args.name === ".") {
      found = dir;
      note = `"." is ${dirPath} itself.`;
    } else if (args.name === "..") {
      // Clients cannot climb out of an export through ".." (server policy).
      const atExportRoot = exportRootOf(state, dir)?.fileid === dir.fileid;
      found =
        atExportRoot || dir.parent === null
          ? dir
          : getNode(state.fs, dir.parent);
      note = atExportRoot
        ? `".." at the export root stays at ${dirPath} (server policy).`
        : `".." is the parent of ${dirPath}.`;
    } else {
      const childId = dir.children.get(args.name);
      found = childId === undefined ? undefined : getNode(state.fs, childId);
      note = `Found "${args.name}" in ${dirPath}.`;
    }
    if (!found)
      return fail(
        Nfsstat3.NFS3ERR_NOENT,
        `${dirPath} has no entry named "${args.name}".`,
      );
    const object = issueHandle(state, found, "LOOKUP", ctx.xid);
    return {
      result: {
        status: Nfsstat3.NFS3_OK,
        object,
        objectAttributes: attributesOf(state, found),
        dirAttributes,
      },
      status: "NFS3_OK",
      ok: true,
      touched: [...dirTouch, { fileid: found.fileid, role: "object" }],
      notes: [
        `${note} Issued a handle for fileid ${found.fileid}, generation ${found.generation}.`,
      ],
    };
  },
  encodeResult: encodeLookupResult,
});

const read = defineProcedure({
  name: "READ",
  argsType: "READ3args",
  resultsType: "READ3res",
  decodeArgs: decodeReadArgs,
  run: (ctx, args): Executed<ReadResult> => {
    const { state } = ctx;
    const resolved = resolveHandle(state, args.file);
    if ("status" in resolved)
      return nfsError(
        { status: resolved.status },
        resolved.status,
        resolved.note,
      );
    const file = resolved.node;
    const path = pathOf(state.fs, file);
    const touched: Touch[] = [{ fileid: file.fileid, role: "file" }];
    if (file.type !== "file") {
      return nfsError(
        {
          status: Nfsstat3.NFS3ERR_INVAL,
          fileAttributes: attributesOf(state, file),
        },
        Nfsstat3.NFS3ERR_INVAL,
        `${path} is not a regular file.`,
        touched,
      );
    }
    if (!ctx.caller || !permits(file, ctx.caller, Permission.READ)) {
      return nfsError(
        {
          status: Nfsstat3.NFS3ERR_ACCES,
          fileAttributes: attributesOf(state, file),
        },
        Nfsstat3.NFS3ERR_ACCES,
        `uid ${ctx.caller?.uid ?? "?"} lacks read permission on ${path}.`,
        touched,
      );
    }
    const size = BigInt(file.data.length);
    const start = args.offset < size ? Number(args.offset) : file.data.length;
    const available = file.data.length - start;
    const count = Math.min(args.count, state.settings.maxRead, available);
    const eof = BigInt(start + count) >= size;
    const data = file.data.slice(start, start + count);
    file.atime = tick(state);
    const notes = [
      `Read ${count} of ${args.count} requested bytes at offset ${args.offset} of ${path} (${size} bytes).`,
    ];
    if (count < args.count) {
      const cappedByServer =
        state.settings.maxRead < args.count &&
        state.settings.maxRead <= available;
      notes.push(
        cappedByServer
          ? `Short read: the server caps READ at ${state.settings.maxRead} bytes (server policy; RFC 1813 §3.3.6 allows fewer bytes than requested).`
          : "Short read: the request runs past the end of the file.",
      );
    }
    notes.push(
      eof
        ? "eof is TRUE: no data lies beyond this read."
        : "eof is FALSE: more data follows.",
    );
    return {
      result: {
        status: Nfsstat3.NFS3_OK,
        fileAttributes: attributesOf(state, file),
        count,
        eof,
        data,
      },
      status: "NFS3_OK",
      ok: true,
      touched,
      notes,
    };
  },
  encodeResult: encodeReadResult,
});

export const NFS_SERVICE: ServiceDefinition = {
  program: REGISTRATIONS[2]!.program,
  version: REGISTRATIONS[2]!.version,
  flavors: [AuthFlavor.AUTH_SYS],
  procedures: new Map([
    [Nfs3Proc.NULL, nullProcedure],
    [Nfs3Proc.GETATTR, getattr],
    [Nfs3Proc.LOOKUP, lookup],
    [Nfs3Proc.READ, read],
  ]),
};

export const SERVICES: Readonly<Record<ServiceName, ServiceDefinition>> = {
  Portmapper: PORTMAPPER_SERVICE,
  MOUNT: MOUNT_SERVICE,
  NFS: NFS_SERVICE,
};
