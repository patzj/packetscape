import { createDefaultServer } from "$lib/engine/setup";
import { FsError, getNode, resolvePath } from "$lib/engine/server/filesystem";
import { decodeHandle, HANDLE_BYTES } from "$lib/engine/server/handles";
import {
  applyServerEdit,
  attributesOf,
  describeServerEdit,
  issueHandle,
  type ServerEdit,
  type ServerState,
} from "$lib/engine/server/state";
import { encodeFattr3, FATTR3_BYTES } from "$lib/protocols/nfs3";
import { fromHex, XdrReader, XdrWriter } from "$lib/protocols/xdr";
import type { Step } from "./types";
import type { XdrBytes } from "./xdr";

// Chapter 4's bench: act on the server's file system as its administrator,
// ask it for handles by path, and look inside what it hands out.

export type FsAction =
  | { readonly kind: "handle"; readonly path: string }
  | { readonly kind: "edit"; readonly edit: ServerEdit };

export interface FsInput {
  readonly actions: readonly FsAction[];
  /** Path whose attributes are encoded as fattr3. */
  readonly inspect: string;
  /** Hex of a handle to take apart; the newest handle when empty. */
  readonly handle: string;
}

export interface ActionResult {
  readonly action: FsAction;
  readonly ok: boolean;
  readonly text: string;
}

export interface FsRun {
  readonly input: FsInput;
  readonly server: ServerState;
  readonly results: readonly ActionResult[];
  /** fattr3 of the inspected path, as the server would encode it. */
  readonly attributes?: XdrBytes;
  readonly attributesError?: string;
  /** The handle taken apart by this server's layout. */
  readonly handle?: XdrBytes & {
    readonly status?: "valid" | "stale" | "unknown";
  };
}

/** Whether a handle still names its object on this server, as NFS requests would find it. */
export function handleStatus(
  server: ServerState,
  bytes: Uint8Array,
): "valid" | "stale" | "unknown" {
  const contents = decodeHandle(bytes);
  if (!contents) return "unknown";
  const node = getNode(server.fs, contents.fileid);
  return contents.fsid === server.fs.fsid &&
    node?.generation === contents.generation
    ? "valid"
    : "stale";
}

export function describeAction(action: FsAction): string {
  return action.kind === "handle"
    ? `Get a handle for ${action.path}`
    : describeServerEdit(action.edit);
}

/** Takes a handle apart by this server's own layout (server policy). */
export function handleAnatomy(bytes: Uint8Array): XdrBytes {
  const r = new XdrReader(bytes);
  if (bytes.length !== HANDLE_BYTES) {
    return {
      bytes,
      fields: [],
      error: `This server's handles are ${HANDLE_BYTES} bytes, not ${bytes.length}`,
    };
  }
  r.struct("handle", "server handle layout", () => {
    r.uint32("fsid");
    r.uint64("fileid");
    r.uint32("generation");
  });
  return { bytes, fields: r.fields() };
}

export function runFs(input: FsInput): FsRun {
  const server = createDefaultServer();
  const results: ActionResult[] = [];
  let newest: Uint8Array | undefined;
  for (const action of input.actions) {
    try {
      if (action.kind === "handle") {
        const node = resolvePath(server.fs, action.path);
        newest = issueHandle(server, node, "by path", 0);
        results.push({
          action,
          ok: true,
          text: `fileid ${node.fileid}, generation ${node.generation}`,
        });
      } else {
        applyServerEdit(server, action.edit);
        results.push({ action, ok: true, text: "done" });
      }
    } catch (error) {
      if (!(error instanceof FsError)) throw error;
      results.push({ action, ok: false, text: error.message });
    }
  }

  let attributes: XdrBytes | undefined;
  let attributesError: string | undefined;
  try {
    const node = resolvePath(server.fs, input.inspect);
    const w = new XdrWriter();
    encodeFattr3(w, "attributes", attributesOf(server, node));
    attributes = w.finish();
  } catch (error) {
    if (!(error instanceof FsError)) throw error;
    attributesError = error.message;
  }

  let handleBytes = newest;
  let handleError: string | undefined;
  if (input.handle.trim() !== "") {
    try {
      handleBytes = fromHex(input.handle);
    } catch (error) {
      handleError = (error as Error).message;
    }
  }
  const handle = handleError
    ? { bytes: new Uint8Array(0), fields: [], error: handleError }
    : handleBytes && {
        ...handleAnatomy(handleBytes),
        status: handleStatus(server, handleBytes),
      };
  return { input, server, results, attributes, attributesError, handle };
}

const ok = (detail: string) => ({ done: true, detail });
const notYet = (detail: string) => ({ done: false, detail });

const RFC1813 = 1813;

export const FS_STEPS: readonly Step<FsInput, FsRun>[] = [
  {
    id: "handles",
    title: "Handles name objects",
    text: [
      "NFS clients never send paths to read a file. The server hands out file handles, and every later request names its object by handle.",
      "To the client a handle is opaque: up to 64 bytes it must not interpret. Inside, the server packs whatever it needs to find the object again. This server packs the file system ID, the fileid and a generation, 16 bytes in all (server policy).",
      "Get a handle by path, then take it apart.",
    ],
    cite: [{ rfc: RFC1813, section: "2.5", title: "Basic Data Types" }],
    start: {
      actions: [{ kind: "handle", path: "/export" }],
      inspect: "/export",
      handle: "",
    },
    task: {
      goal: "Get a handle for /export/docs/notes.txt, then find its fileid in the handle's bytes.",
      check: (run) => {
        const issued = run.server.issued.find(
          (entry) => entry.path === "/export/docs/notes.txt",
        );
        return issued
          ? ok(
              `fileid ${issued.fileid} sits in bytes 4 to 11 of ${issued.hex}.`,
            )
          : notYet("No handle for /export/docs/notes.txt yet.");
      },
    },
  },
  {
    id: "attributes",
    title: "Attributes: fattr3",
    text: [
      "Every object has attributes, returned as `fattr3`: 84 bytes holding the type, mode, link count, owner, sizes, file system and file IDs, and three times.",
      "Clients cache attributes and compare `mtime` and `ctime` to notice changes made by others.",
      "Write new contents to a file, then inspect it: the size and times move.",
    ],
    cite: [
      { rfc: RFC1813, section: "2.5", title: "Basic Data Types" },
      { rfc: RFC1813, section: "3.1", title: "General comments on attributes" },
    ],
    start: { actions: [], inspect: "/export/docs/notes.txt", handle: "" },
    task: {
      goal: "Write new contents to /export/docs/notes.txt, then look at its size and mtime in the attributes.",
      check: (run) => {
        const written = run.results.some(
          (result) =>
            result.ok &&
            result.action.kind === "edit" &&
            result.action.edit.kind === "write" &&
            result.action.edit.path === run.input.inspect,
        );
        return written && run.attributes
          ? ok(
              `${FATTR3_BYTES} bytes; size is now ${sizeOf(run)} and mtime moved.`,
            )
          : notYet(
              "Write to a file, then inspect that same path's attributes.",
            );
      },
    },
  },
  {
    id: "stale",
    title: "Stale handles",
    text: [
      "A handle must keep naming the same object, even after the server restarts. If that object is deleted, the handle is stale: the server answers NFS3ERR_STALE rather than guessing.",
      "This server reuses a freed fileid for the next new object, so it bumps that fileid's generation. An old handle carries the old generation and no longer matches.",
    ],
    cite: [
      { rfc: RFC1813, section: "2.6", title: "Defined Error Numbers" },
      { rfc: RFC1813, section: "2.5", title: "Basic Data Types" },
    ],
    start: {
      actions: [{ kind: "handle", path: "/export/docs/notes.txt" }],
      inspect: "/export/docs/notes.txt",
      handle: "",
    },
    task: {
      goal: "Delete /export/docs/notes.txt, then create any new file, to make the old handle stale.",
      check: (run) => {
        const stale = run.server.issued.find(
          (entry) => handleStatus(run.server, fromHex(entry.hex)) === "stale",
        );
        const now = stale && getNode(run.server.fs, stale.fileid);
        return stale && now
          ? ok(
              `fileid ${stale.fileid} now names a new object with generation ${now.generation}; the old handle says ${stale.generation}.`,
            )
          : stale
            ? notYet(
                "The handle is stale because its file is gone. Create a new file to see the fileid reused.",
              )
            : notYet("Every handle still names its object.");
      },
    },
  },
];

function sizeOf(run: FsRun): string {
  const node = resolvePath(run.server.fs, run.input.inspect);
  return node.type === "file" ? `${node.data.length} bytes` : "unchanged";
}
