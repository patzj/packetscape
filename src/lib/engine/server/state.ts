import { MOUNT_PROGRAM, MOUNT_V3 } from "$lib/protocols/mount";
import { Ftype3, NFS_PROGRAM, NFS_V3, type Fattr3 } from "$lib/protocols/nfs3";
import {
  IPPROTO_TCP,
  PMAP_PORT,
  PMAP_PROGRAM,
  PMAP_VERSION,
} from "$lib/protocols/portmap";
import { toHex } from "$lib/protocols/xdr";
import {
  BLOCK_SIZE,
  createNode,
  DIRECTORY_SIZE,
  FsError,
  normalizePath,
  pathOf,
  removeNode,
  renameNode,
  setOwnership,
  writeFile,
  type FileSystem,
  type FsNode,
  type SimTime,
} from "./filesystem";
import { encodeHandle } from "./handles";

export type ServiceName = "Portmapper" | "MOUNT" | "NFS";

export interface Registration {
  readonly service: ServiceName;
  readonly program: number;
  readonly version: number;
  readonly protocol: number;
  readonly port: number;
}

/**
 * Services the simulated host registers with its port mapper. 2049 is the
 * customary NFS port; MOUNT has no fixed port, so 20048 is a server choice.
 */
export const REGISTRATIONS: readonly Registration[] = [
  {
    service: "Portmapper",
    program: PMAP_PROGRAM,
    version: PMAP_VERSION,
    protocol: IPPROTO_TCP,
    port: PMAP_PORT,
  },
  {
    service: "MOUNT",
    program: MOUNT_PROGRAM,
    version: MOUNT_V3,
    protocol: IPPROTO_TCP,
    port: 20048,
  },
  {
    service: "NFS",
    program: NFS_PROGRAM,
    version: NFS_V3,
    protocol: IPPROTO_TCP,
    port: 2049,
  },
];

export function serviceOnPort(port: number): Registration | undefined {
  return REGISTRATIONS.find((registration) => registration.port === port);
}

export interface ServerSettings {
  /** Directory paths that MOUNT will hand out handles for. */
  readonly exports: readonly string[];
  /** Most bytes one READ returns (server policy; RFC 1813 advertises it as FSINFO rtmax). */
  readonly maxRead: number;
}

export const MAX_READ_LIMIT = 1024 * 1024;

export interface IssuedHandle {
  readonly hex: string;
  readonly fileid: number;
  readonly generation: number;
  /** Path of the object when the handle was issued. */
  readonly path: string;
  readonly procedure: string;
  readonly xid: number;
}

export interface ServerState {
  readonly fs: FileSystem;
  readonly settings: ServerSettings;
  clock: SimTime;
  readonly issued: IssuedHandle[];
}

/** Simulated time advanced per server action, so timestamps differ but stay deterministic. */
const CLOCK_STEP_NS = 1_000_000;

export function tick(state: ServerState): SimTime {
  const total = state.clock.nseconds + CLOCK_STEP_NS;
  state.clock = {
    seconds: state.clock.seconds + Math.floor(total / 1e9),
    nseconds: total % 1e9,
  };
  return state.clock;
}

export function handleFor(state: ServerState, node: FsNode): Uint8Array {
  return encodeHandle({
    fsid: state.fs.fsid,
    fileid: node.fileid,
    generation: node.generation,
  });
}

/** Issues a handle for `node` and records it in the server's handle list. */
export function issueHandle(
  state: ServerState,
  node: FsNode,
  procedure: string,
  xid: number,
): Uint8Array {
  const handle = handleFor(state, node);
  const hex = toHex(handle);
  if (!state.issued.some((issued) => issued.hex === hex)) {
    state.issued.push({
      hex,
      fileid: node.fileid,
      generation: node.generation,
      path: pathOf(state.fs, node),
      procedure,
      xid,
    });
  }
  return handle;
}

export function attributesOf(state: ServerState, node: FsNode): Fattr3 {
  const size = node.type === "file" ? node.data.length : DIRECTORY_SIZE;
  const subdirectories =
    node.type === "dir"
      ? [...node.children.values()].filter(
          (id) => state.fs.nodes.get(id)?.type === "dir",
        ).length
      : 0;
  return {
    type: node.type === "file" ? Ftype3.NF3REG : Ftype3.NF3DIR,
    mode: node.mode,
    // A directory is linked from its parent, from its own ".", and from each child's "..".
    nlink: node.type === "file" ? 1 : 2 + subdirectories,
    uid: node.uid,
    gid: node.gid,
    size: BigInt(size),
    used: BigInt(Math.ceil(size / BLOCK_SIZE) * BLOCK_SIZE),
    rdev: { specdata1: 0, specdata2: 0 },
    fsid: BigInt(state.fs.fsid),
    fileid: BigInt(node.fileid),
    atime: node.atime,
    mtime: node.mtime,
    ctime: node.ctime,
  };
}

export const Permission = { READ: 4, WRITE: 2, EXECUTE: 1 } as const;
export type Permission = (typeof Permission)[keyof typeof Permission];

export interface Caller {
  readonly uid: number;
  readonly gid: number;
  readonly gids: readonly number[];
}

/**
 * Unix permission check against AUTH_SYS identity. uid 0 is trusted (server
 * policy: this server does not squash root).
 */
export function permits(
  node: FsNode,
  caller: Caller,
  permission: Permission,
): boolean {
  if (caller.uid === 0) return true;
  const shift =
    caller.uid === node.uid
      ? 6
      : caller.gid === node.gid || caller.gids.includes(node.gid)
        ? 3
        : 0;
  return ((node.mode >> shift) & permission) !== 0;
}

export type ServerEdit =
  | {
      readonly kind: "create";
      readonly path: string;
      readonly type: "file" | "dir";
      readonly contents?: string;
    }
  | { readonly kind: "delete"; readonly path: string }
  | { readonly kind: "rename"; readonly from: string; readonly to: string }
  | { readonly kind: "write"; readonly path: string; readonly contents: string }
  | {
      readonly kind: "chmod";
      readonly path: string;
      readonly mode: number;
      readonly uid: number;
      readonly gid: number;
    };

export function describeServerEdit(edit: ServerEdit): string {
  switch (edit.kind) {
    case "create":
      return `Create ${edit.type === "dir" ? "directory" : "file"} ${edit.path}`;
    case "delete":
      return `Delete ${edit.path}`;
    case "rename":
      return `Rename ${edit.from} to ${edit.to}`;
    case "write":
      return `Write ${new TextEncoder().encode(edit.contents).length} bytes to ${edit.path}`;
    case "chmod":
      return `Set ${edit.path} to mode 0${edit.mode.toString(8)}, owner ${edit.uid}:${edit.gid}`;
  }
}

/** New objects created by edits get these attributes unless the edit says otherwise. */
const DEFAULT_OWNER = { uid: 1000, gid: 1000 };

/** Applies an administrator's change to the server's files. Throws FsError when it cannot. */
export function applyServerEdit(state: ServerState, edit: ServerEdit): void {
  const time = tick(state);
  const fs = state.fs;
  switch (edit.kind) {
    case "create":
      createNode(
        fs,
        edit.path,
        {
          type: edit.type,
          mode: edit.type === "dir" ? 0o755 : 0o644,
          ...DEFAULT_OWNER,
          data:
            edit.type === "file"
              ? new TextEncoder().encode(edit.contents ?? "")
              : undefined,
        },
        time,
      );
      return;
    case "delete":
      removeNode(fs, edit.path, time);
      return;
    case "rename":
      renameNode(fs, edit.from, edit.to, time);
      return;
    case "write":
      writeFile(fs, edit.path, new TextEncoder().encode(edit.contents), time);
      return;
    case "chmod":
      setOwnership(
        fs,
        edit.path,
        { mode: edit.mode, uid: edit.uid, gid: edit.gid },
        time,
      );
      return;
  }
}

export function validateSettings(settings: ServerSettings): string | undefined {
  if (
    !Number.isInteger(settings.maxRead) ||
    settings.maxRead < 1 ||
    settings.maxRead > MAX_READ_LIMIT
  ) {
    return `Maximum read size must be a whole number from 1 to ${MAX_READ_LIMIT}`;
  }
  for (const path of settings.exports) {
    try {
      normalizePath(path);
    } catch (error) {
      if (error instanceof FsError) return error.message;
      throw error;
    }
  }
  return undefined;
}
