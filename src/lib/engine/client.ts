import {
  decodeMntResult,
  encodeMntArgs,
  MOUNT_PROGRAM,
  MOUNT_STAT_NAMES,
  MountProc3,
  MountStat3,
} from "$lib/protocols/mount";
import {
  decodeGetattrResult,
  decodeLookupResult,
  decodeReadResult,
  encodeGetattrArgs,
  encodeLookupArgs,
  encodeReadArgs,
  formatMode,
  FTYPE3_NAMES,
  NFS_PROGRAM,
  NFS_V3,
  Nfs3Proc,
  Nfsstat3,
  NFSSTAT3_NAMES,
  type Nfsstat3 as Nfsstat3Value,
} from "$lib/protocols/nfs3";
import {
  decodeGetportResult,
  encodeMapping,
  IPPROTO_TCP,
  PMAP_PROGRAM,
  PMAP_VERSION,
  PmapProc,
  PORT_NOT_REGISTERED,
} from "$lib/protocols/portmap";
import { AUTH_NONE, type OpaqueAuth } from "$lib/protocols/rpc";
import {
  fromHex,
  toHex,
  type XdrReader,
  type XdrWriter,
} from "$lib/protocols/xdr";
import { programName, type HandleRef, type ScriptStep } from "./script";
import type { ServiceName } from "./server/state";

// The simulated client. Everything here that the RFCs leave to the client is
// client policy: the XID sequence, the credentials it sends, how it caches
// handles by path, how much it asks READ for, and when it stops reading.

export type CredentialFlavor = "AUTH_SYS" | "AUTH_NONE";

export interface ClientSettings {
  readonly uid: number;
  readonly gid: number;
  /** Flavor for MOUNT and NFS calls; Portmapper calls always use AUTH_NONE. */
  readonly flavor: CredentialFlavor;
  /** Bytes requested by each READ when reading a file to eof. */
  readonly readCount: number;
}

export const DEFAULT_CLIENT_SETTINGS: ClientSettings = {
  uid: 1000,
  gid: 1000,
  flavor: "AUTH_SYS",
  readCount: 4096,
};

/** First XID; real clients pick an unpredictable start, this one is fixed for reproducibility. */
export const INITIAL_XID = 0x5743_0001;
export const MACHINE_NAME = "client";
/** Most READ calls one read-to-eof step issues before giving up. */
export const MAX_READS_PER_STEP = 64;
export const MAX_READ_COUNT = 1024 * 1024;

export interface CachedHandle {
  readonly key: string;
  readonly hex: string;
  readonly learnedBy: string;
}

export interface ReadBuffer {
  readonly key: string;
  readonly data: Uint8Array;
  readonly eof: boolean;
}

export interface ClientState {
  nextXid: number;
  /** Ports learned from GETPORT, for TCP. */
  readonly ports: {
    readonly program: number;
    readonly version: number;
    readonly port: number;
  }[];
  /** Ports with an open TCP connection. */
  readonly connections: number[];
  readonly handles: CachedHandle[];
  readonly reads: ReadBuffer[];
  /** The call sent and not yet answered. */
  awaiting?: { readonly xid: number; readonly procedure: string };
}

export function createClientState(): ClientState {
  return {
    nextXid: INITIAL_XID,
    ports: [],
    connections: [],
    handles: [],
    reads: [],
  };
}

export interface CallCompletion {
  /** The procedure's own status, such as NFS3ERR_NOENT or `port 2049`. */
  readonly status: string;
  readonly outcome: string;
  readonly ok: boolean;
  readonly next?: ClientCall;
}

/** A call the client is about to send, and how it handles the results. */
export interface ClientCall {
  readonly service: ServiceName;
  readonly program: number;
  readonly version: number;
  readonly procedure: number;
  /** Short name, such as LOOKUP. */
  readonly name: string;
  readonly label: string;
  readonly argsType: string;
  readonly resultsType: string;
  readonly credential: "none" | "configured";
  encodeArgs(w: XdrWriter): void;
  /** Decodes accepted SUCCESS results and updates the client. */
  complete(r: XdrReader, client: ClientState): CallCompletion;
}

export type PlannedStep =
  { readonly call: ClientCall } | { readonly skip: string };

export function credentialFor(
  call: ClientCall,
  settings: ClientSettings,
  client: ClientState,
): OpaqueAuth {
  if (call.credential === "none" || settings.flavor === "AUTH_NONE")
    return AUTH_NONE;
  return {
    kind: "sys",
    // The stamp is arbitrary (RFC 5531 Appendix A); this client uses its XID counter.
    params: {
      stamp: client.nextXid,
      machineName: MACHINE_NAME,
      uid: settings.uid,
      gid: settings.gid,
      gids: [settings.gid],
    },
  };
}

export function portFor(
  client: ClientState,
  call: ClientCall,
): number | undefined {
  if (call.service === "Portmapper") return 111;
  return client.ports.find(
    (entry) => entry.program === call.program && entry.version === call.version,
  )?.port;
}

/** Turns a script step into the first call it makes, or explains why the client cannot make it. */
export function planStep(
  client: ClientState,
  settings: ClientSettings,
  step: Exclude<ScriptStep, { op: "server" }>,
): PlannedStep {
  switch (step.op) {
    case "getport":
      return { call: getportCall(step.program, step.version, step.protocol) };
    case "mount":
      return { call: mountCall(step.path) };
    case "getattr":
      return withHandle(client, step.object, (handle) => getattrCall(handle));
    case "lookup":
      return withHandle(client, step.dir, (dir) => lookupCall(dir, step.name));
    case "read":
      return withHandle(client, step.file, (file) =>
        readCall(file, step.offset, step.count, false, 1),
      );
    case "read-to-eof":
      return withHandle(client, step.file, (file) =>
        readCall(file, 0, settings.readCount, true, 1),
      );
  }
}

interface ResolvedHandle {
  readonly bytes: Uint8Array;
  readonly key: string;
}

function withHandle(
  client: ClientState,
  ref: HandleRef,
  build: (handle: ResolvedHandle) => ClientCall,
): PlannedStep {
  if (ref.kind === "hex") {
    try {
      const bytes = fromHex(ref.hex);
      return { call: build({ bytes, key: `[${toHex(bytes).slice(0, 8)}]` }) };
    } catch (error) {
      return {
        skip: `The client cannot send handle "${ref.hex}": ${(error as Error).message}.`,
      };
    }
  }
  const entry = client.handles.find((handle) => handle.key === ref.key);
  if (!entry) {
    return {
      skip: `The client has no handle for ${ref.key}, so it cannot send this call (client policy: handles come from MNT and LOOKUP replies).`,
    };
  }
  return { call: build({ bytes: fromHex(entry.hex), key: entry.key }) };
}

function cacheHandle(
  client: ClientState,
  key: string,
  handle: Uint8Array,
  learnedBy: string,
): void {
  const index = client.handles.findIndex((entry) => entry.key === key);
  const entry = { key, hex: toHex(handle), learnedBy };
  if (index >= 0) client.handles[index] = entry;
  else client.handles.push(entry);
}

/** Reports an NFS error. A stale handle is useless, so the client forgets it (client policy). */
function nfsFailure(
  client: ClientState,
  key: string,
  status: Nfsstat3Value,
): CallCompletion {
  const name = NFSSTAT3_NAMES[status] ?? String(status);
  const index = client.handles.findIndex((entry) => entry.key === key);
  if (status !== Nfsstat3.NFS3ERR_STALE || index < 0) {
    return { status: name, outcome: `The server answered ${name}.`, ok: false };
  }
  client.handles.splice(index, 1);
  return {
    status: name,
    outcome: `The server answered ${name}; the client drops its cached handle for ${key} (client policy).`,
    ok: false,
  };
}

/** Cache key for a name looked up in a directory: the joined path. */
function childKey(dirKey: string, name: string): string {
  if (name === ".") return dirKey;
  if (name === "..") {
    const cut = dirKey.lastIndexOf("/");
    return cut <= 0 ? dirKey : dirKey.slice(0, cut);
  }
  return dirKey.endsWith("/") ? `${dirKey}${name}` : `${dirKey}/${name}`;
}

function getportCall(
  program: number,
  version: number,
  protocol: number,
): ClientCall {
  return {
    service: "Portmapper",
    program: PMAP_PROGRAM,
    version: PMAP_VERSION,
    procedure: PmapProc.GETPORT,
    name: "GETPORT",
    label: `GETPORT ${programName(program)} v${version}`,
    argsType: "mapping",
    resultsType: "unsigned int",
    credential: "none",
    encodeArgs: (w) =>
      encodeMapping(w, "map", { program, version, protocol, port: 0 }),
    complete: (r, client) => {
      const port = decodeGetportResult(r);
      if (port === PORT_NOT_REGISTERED) {
        return {
          status: "port 0",
          outcome: `${programName(program)} v${version} is not registered.`,
          ok: false,
        };
      }
      if (protocol !== IPPROTO_TCP) {
        return {
          status: `port ${port}`,
          outcome: `Port ${port}, but this client only uses TCP (client policy).`,
          ok: true,
        };
      }
      const known = client.ports.findIndex(
        (entry) => entry.program === program && entry.version === version,
      );
      if (known >= 0) client.ports.splice(known, 1);
      client.ports.push({ program, version, port });
      return {
        status: `port ${port}`,
        outcome: `${programName(program)} v${version} listens on TCP port ${port}.`,
        ok: true,
      };
    },
  };
}

function mountCall(path: string): ClientCall {
  return {
    service: "MOUNT",
    program: MOUNT_PROGRAM,
    version: 3,
    procedure: MountProc3.MNT,
    name: "MNT",
    label: `MNT ${path}`,
    argsType: "dirpath",
    resultsType: "mountres3",
    credential: "configured",
    encodeArgs: (w) => encodeMntArgs(w, path),
    complete: (r, client) => {
      const result = decodeMntResult(r);
      if (result.status !== MountStat3.MNT3_OK) {
        const status = MOUNT_STAT_NAMES[result.status] ?? String(result.status);
        return {
          status,
          outcome: `The server refused the mount with ${status}.`,
          ok: false,
        };
      }
      cacheHandle(client, path, result.fhandle, "MNT");
      return {
        status: "MNT3_OK",
        outcome: `Mounted ${path}; cached its root handle.`,
        ok: true,
      };
    },
  };
}

function getattrCall(handle: ResolvedHandle): ClientCall {
  return {
    service: "NFS",
    program: NFS_PROGRAM,
    version: NFS_V3,
    procedure: Nfs3Proc.GETATTR,
    name: "GETATTR",
    label: `GETATTR ${handle.key}`,
    argsType: "GETATTR3args",
    resultsType: "GETATTR3res",
    credential: "configured",
    encodeArgs: (w) => encodeGetattrArgs(w, { object: handle.bytes }),
    complete: (r, client) => {
      const result = decodeGetattrResult(r);
      if (result.status !== Nfsstat3.NFS3_OK) {
        return nfsFailure(client, handle.key, result.status);
      }
      const a = result.attributes;
      return {
        status: "NFS3_OK",
        outcome: `${FTYPE3_NAMES[a.type]}, mode ${formatMode(a.mode)}, ${a.size} bytes, owner ${a.uid}:${a.gid}, fileid ${a.fileid}.`,
        ok: true,
      };
    },
  };
}

function lookupCall(dir: ResolvedHandle, name: string): ClientCall {
  const key = childKey(dir.key, name);
  return {
    service: "NFS",
    program: NFS_PROGRAM,
    version: NFS_V3,
    procedure: Nfs3Proc.LOOKUP,
    name: "LOOKUP",
    label: `LOOKUP "${name}"`,
    argsType: "LOOKUP3args",
    resultsType: "LOOKUP3res",
    credential: "configured",
    encodeArgs: (w) => encodeLookupArgs(w, { dir: dir.bytes, name }),
    complete: (r, client) => {
      const result = decodeLookupResult(r);
      if (result.status !== Nfsstat3.NFS3_OK) {
        return nfsFailure(client, dir.key, result.status);
      }
      cacheHandle(client, key, result.object, "LOOKUP");
      return {
        status: "NFS3_OK",
        outcome: `Cached the handle for ${key}.`,
        ok: true,
      };
    },
  };
}

function readCall(
  file: ResolvedHandle,
  offset: number,
  count: number,
  toEof: boolean,
  attempt: number,
): ClientCall {
  return {
    service: "NFS",
    program: NFS_PROGRAM,
    version: NFS_V3,
    procedure: Nfs3Proc.READ,
    name: "READ",
    label: `READ ${count} @ ${offset}`,
    argsType: "READ3args",
    resultsType: "READ3res",
    credential: "configured",
    encodeArgs: (w) =>
      encodeReadArgs(w, { file: file.bytes, offset: BigInt(offset), count }),
    complete: (r, client) => {
      const result = decodeReadResult(r);
      if (result.status !== Nfsstat3.NFS3_OK) {
        return nfsFailure(client, file.key, result.status);
      }
      storeRead(client, file.key, offset, result.data, result.eof);
      const got = `Got ${result.count} of ${count} bytes at offset ${offset}, eof ${result.eof ? "TRUE" : "FALSE"}.`;
      const status = "NFS3_OK";
      if (!toEof || result.eof) return { status, outcome: got, ok: true };
      if (result.count === 0) {
        return {
          status,
          outcome: `${got} A zero-byte read without eof: the client stops (client policy).`,
          ok: false,
        };
      }
      if (attempt >= MAX_READS_PER_STEP) {
        return {
          status,
          outcome: `${got} The client gives up after ${MAX_READS_PER_STEP} READs (client policy).`,
          ok: false,
        };
      }
      return {
        status,
        outcome: `${got} The client asks again from offset ${offset + result.count}.`,
        ok: true,
        next: readCall(file, offset + result.count, count, true, attempt + 1),
      };
    },
  };
}

/** Writes READ data into the client's copy of the file at `offset`. */
function storeRead(
  client: ClientState,
  key: string,
  offset: number,
  data: Uint8Array,
  eof: boolean,
): void {
  const index = client.reads.findIndex((entry) => entry.key === key);
  const previous =
    offset === 0 || index < 0 ? new Uint8Array(0) : client.reads[index]!.data;
  const merged = new Uint8Array(
    Math.max(previous.length, offset + data.length),
  );
  merged.set(previous);
  merged.set(data, offset);
  const entry = { key, data: merged, eof };
  if (index >= 0) client.reads[index] = entry;
  else client.reads.push(entry);
}
