import { MOUNT_PROGRAM, MOUNT_V3 } from "$lib/protocols/mount";
import { NFS_PROGRAM, NFS_V3 } from "$lib/protocols/nfs3";
import { IPPROTO_TCP, PROTOCOL_NAMES } from "$lib/protocols/portmap";
import { enumLabel } from "$lib/protocols/xdr";
import { describeServerEdit, type ServerEdit } from "./server/state";

/**
 * Names a file handle for a client operation: either one the client has
 * cached under a path (client policy), or literal handle bytes in hex.
 */
export type HandleRef =
  | { readonly kind: "cached"; readonly key: string }
  | { readonly kind: "hex"; readonly hex: string };

/** One thing that happens in a scenario: a client operation, or an administrator's change on the server. */
export type ScriptStep =
  | {
      readonly op: "getport";
      readonly program: number;
      readonly version: number;
      readonly protocol: number;
    }
  | { readonly op: "mount"; readonly path: string }
  | { readonly op: "getattr"; readonly object: HandleRef }
  | { readonly op: "lookup"; readonly dir: HandleRef; readonly name: string }
  | {
      readonly op: "read";
      readonly file: HandleRef;
      readonly offset: number;
      readonly count: number;
    }
  | { readonly op: "read-to-eof"; readonly file: HandleRef }
  | { readonly op: "server"; readonly edit: ServerEdit };

export const cached = (key: string): HandleRef => ({ kind: "cached", key });

const PROGRAM_NAMES: Readonly<Record<number, string>> = {
  [MOUNT_PROGRAM]: "MOUNT",
  [NFS_PROGRAM]: "NFS",
  100000: "Portmapper",
};

export function programName(program: number): string {
  return PROGRAM_NAMES[program] ?? `program ${program}`;
}

export function describeHandleRef(ref: HandleRef): string {
  return ref.kind === "cached"
    ? ref.key
    : `handle ${ref.hex.slice(0, 12)}${ref.hex.length > 12 ? "…" : ""}`;
}

export function describeStep(step: ScriptStep): string {
  switch (step.op) {
    case "getport":
      return `GETPORT ${programName(step.program)} v${step.version} ${enumLabel(PROTOCOL_NAMES, step.protocol).replace(/ \(\d+\)$/, "")}`;
    case "mount":
      return `MNT ${step.path}`;
    case "getattr":
      return `GETATTR ${describeHandleRef(step.object)}`;
    case "lookup":
      return `LOOKUP "${step.name}" in ${describeHandleRef(step.dir)}`;
    case "read":
      return `READ ${step.count} bytes at ${step.offset} from ${describeHandleRef(step.file)}`;
    case "read-to-eof":
      return `READ ${describeHandleRef(step.file)} until eof`;
    case "server":
      return `Server: ${describeServerEdit(step.edit)}`;
  }
}

const getportMount: ScriptStep = {
  op: "getport",
  program: MOUNT_PROGRAM,
  version: MOUNT_V3,
  protocol: IPPROTO_TCP,
};
const getportNfs: ScriptStep = {
  op: "getport",
  program: NFS_PROGRAM,
  version: NFS_V3,
  protocol: IPPROTO_TCP,
};
const README = "/export/docs/readme.txt";

export interface Preset {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly script: readonly ScriptStep[];
}

export const PRESETS: readonly Preset[] = [
  {
    id: "mount-and-read",
    title: "Mount and read",
    description:
      "Find the MOUNT and NFS ports, mount /export, look up docs/readme.txt, and read it to the end.",
    script: [
      getportMount,
      { op: "mount", path: "/export" },
      getportNfs,
      { op: "lookup", dir: cached("/export"), name: "docs" },
      { op: "lookup", dir: cached("/export/docs"), name: "readme.txt" },
      { op: "getattr", object: cached(README) },
      { op: "read-to-eof", file: cached(README) },
    ],
  },
  {
    id: "stale-handle",
    title: "Stale handle",
    description:
      "Look up readme.txt, then the server deletes and recreates it. The old handle names a reused fileid with an old generation.",
    script: [
      getportMount,
      { op: "mount", path: "/export" },
      getportNfs,
      { op: "lookup", dir: cached("/export"), name: "docs" },
      { op: "lookup", dir: cached("/export/docs"), name: "readme.txt" },
      { op: "server", edit: { kind: "delete", path: README } },
      {
        op: "server",
        edit: {
          kind: "create",
          path: README,
          type: "file",
          contents: "Recreated by the server.\n",
        },
      },
      { op: "getattr", object: cached(README) },
      { op: "lookup", dir: cached("/export/docs"), name: "readme.txt" },
      { op: "read-to-eof", file: cached(README) },
    ],
  },
  {
    id: "error-paths",
    title: "Error paths",
    description:
      "Mount refusals, a missing name, a lookup inside a file, a permission failure, and an unregistered program.",
    script: [
      getportMount,
      { op: "mount", path: "/srv" },
      { op: "mount", path: "/missing" },
      { op: "mount", path: "/export" },
      {
        op: "getport",
        program: NFS_PROGRAM,
        version: 4,
        protocol: IPPROTO_TCP,
      },
      getportNfs,
      { op: "lookup", dir: cached("/export"), name: "missing.txt" },
      { op: "lookup", dir: cached("/export"), name: "private.txt" },
      { op: "lookup", dir: cached("/export/private.txt"), name: "inside" },
      { op: "read-to-eof", file: cached("/export/private.txt") },
    ],
  },
];

export const DEFAULT_PRESET = PRESETS[0]!;
