import {
  cached,
  DEFAULT_CLIENT_SETTINGS,
  DEFAULT_PRESET,
  runSimulation,
  type ClientSettings,
  type ProcessEvent,
  type ReplyEvent,
  type ScriptStep,
  type SimulationRun,
} from "$lib/engine";
import { createDefaultServer } from "$lib/engine/setup";
import type { ServerState } from "$lib/engine/server/state";
import { MOUNT_PROGRAM, MOUNT_V3 } from "$lib/protocols/mount";
import {
  decodeReadResult,
  NFS_PROGRAM,
  NFS_V3,
  Nfsstat3,
} from "$lib/protocols/nfs3";
import { IPPROTO_TCP } from "$lib/protocols/portmap";
import {
  AcceptStat,
  decodeReplyHeader,
  decodeResults,
  RECORD_MARKER_BYTES,
} from "$lib/protocols/rpc";
import { XdrError, XdrReader } from "$lib/protocols/xdr";
import type { Step } from "./types";

// Chapters 5 to 7 run whole client sessions through the engine: the client
// policy, the TCP connections, record marking, RPC and the server model.

export interface SessionInput {
  readonly script: readonly ScriptStep[];
  readonly server: ServerState;
  readonly client: ClientSettings;
}

export interface SessionRun extends SimulationRun {
  readonly input: SessionInput;
}

export function runSession(input: SessionInput): SessionRun {
  return { ...runSimulation(input), input };
}

const processes = (run: SessionRun, procedure?: string) =>
  run.events.filter(
    (event): event is ProcessEvent =>
      event.kind === "process" &&
      (procedure === undefined || event.procedure === procedure),
  );

const statuses = (run: SessionRun) =>
  new Set(processes(run).map((event) => event.status));

/** A READ reply's results, decoded again from its bytes on the wire. */
function readResult(event: ReplyEvent) {
  const r = new XdrReader(event.message.bytes.subarray(RECORD_MARKER_BYTES));
  try {
    const header = decodeReplyHeader(r);
    if (
      header.body.status !== "accepted" ||
      header.body.data.stat !== AcceptStat.SUCCESS
    )
      return undefined;
    const result = decodeResults(r, "READ3res", () => decodeReadResult(r));
    return result.status === Nfsstat3.NFS3_OK ? result : undefined;
  } catch (error) {
    if (!(error instanceof XdrError)) throw error;
    return undefined;
  }
}

/** The count each READ call asked for, by xid, from the script and client policy. */
function requestedCounts(run: SessionRun): Map<number, number> {
  const counts = new Map<number, number>();
  for (const event of run.events) {
    if (event.kind !== "call" || event.procedure !== "READ") continue;
    const step = run.input.script[event.step];
    counts.set(
      event.xid,
      step?.op === "read" ? step.count : run.input.client.readCount,
    );
  }
  return counts;
}

function reads(run: SessionRun) {
  const counts = requestedCounts(run);
  return run.events.flatMap((event) => {
    if (event.kind !== "reply" || event.procedure !== "READ") return [];
    const result = readResult(event);
    return result ? [{ ...result, requested: counts.get(event.xid) ?? 0 }] : [];
  });
}

const ok = (detail: string) => ({ done: true, detail });
const notYet = (detail: string) => ({ done: false, detail });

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
const mounted: readonly ScriptStep[] = [
  getportMount,
  { op: "mount", path: "/export" },
  getportNfs,
];
const README = "/export/docs/readme.txt";
const toReadme: readonly ScriptStep[] = [
  ...mounted,
  { op: "lookup", dir: cached("/export"), name: "docs" },
  { op: "lookup", dir: cached("/export/docs"), name: "readme.txt" },
];

const session = (script: readonly ScriptStep[]): SessionInput => ({
  script,
  server: createDefaultServer(),
  client: DEFAULT_CLIENT_SETTINGS,
});

const lastStatus = (run: SessionRun) => {
  const last = processes(run).at(-1);
  return last ? `The last answer was ${last.status}.` : "No calls yet.";
};

const PORTMAP = {
  rfc: 1833,
  section: "3",
  title: "Port Mapper Program Protocol",
};
const MOUNT = { rfc: 1813, section: "5.2.1", title: "MNT: Add mount entry" };

export const PORTMAP_MOUNT_STEPS: readonly Step<SessionInput, SessionRun>[] = [
  {
    id: "getport",
    title: "Where is the service?",
    text: [
      "A client knows the program numbers it needs, not the ports. The Portmapper listens on the well-known port 111 and maps program, version and protocol to a port.",
      "GETPORT takes the `mapping` struct from chapter 1, with the port left 0, and returns the port. Client policy here: no ports are assumed, so every session asks first.",
      "Each call goes out as one record on its own TCP connection, as in chapters 2 and 3. A service's slot on the stage turns cyan while its connection is open. Step through it, then add your own GETPORT.",
    ],
    cite: [
      PORTMAP,
      { rfc: 1833, section: "3.2", title: "Port Mapper Operation" },
    ],
    start: session([getportMount]),
    task: {
      goal: "Add a GETPORT for NFS, version 3, over TCP, and get the port it listens on.",
      check: (run) => {
        const found = processes(run, "GETPORT").find(
          (event) => event.mappedPort === 2049,
        );
        return found
          ? ok("GETPORT returned 2049, NFS's registered port.")
          : notYet(lastStatus(run));
      },
    },
  },
  {
    id: "unregistered",
    title: "Nothing registered",
    text: [
      "When nothing is registered for the program, version and protocol, GETPORT still succeeds. It returns port 0, and the client has nowhere to send its calls.",
      "This server registers MOUNT and NFS over TCP only.",
    ],
    cite: [{ rfc: 1833, section: "3.2", title: "Port Mapper Operation" }],
    start: session([getportMount]),
    task: {
      goal: "Add a GETPORT for something not registered: the Unregistered program, another version, or UDP.",
      check: (run) =>
        processes(run, "GETPORT").some((event) => event.status === "port 0")
          ? ok("GETPORT answered 0: not registered.")
          : notYet(lastStatus(run)),
    },
  },
  {
    id: "mnt",
    title: "MNT: a path becomes a handle",
    text: [
      "NFS itself has no way to start from a path. The MOUNT protocol fills that gap: MNT takes an export path and returns the root's file handle, along with the authentication flavors the server accepts.",
      "From then on the client works by handle. The client's handle cache is client policy, keyed here by path.",
    ],
    cite: [MOUNT, { rfc: 1813, section: "5.1", title: "RPC Information" }],
    start: session([getportMount]),
    task: {
      goal: "Add a MOUNT of /export and get its root handle.",
      check: (run) => {
        const mnt = processes(run, "MNT").find((event) => event.ok);
        const handle = run.events
          .at(-1)
          ?.after.client.handles.find((entry) => entry.key === "/export");
        return mnt && handle
          ? ok(`MNT3_OK with handle ${handle.hex}.`)
          : notYet(lastStatus(run));
      },
    },
  },
  {
    id: "refused",
    title: "Refused mounts",
    text: [
      "The server decides what may be mounted. A path that is not exported, or not there at all, is refused with a `mountstat3` error and no handle.",
      "The exports list is in the server tab. Change it and run again.",
    ],
    cite: [MOUNT],
    start: session([getportMount, { op: "mount", path: "/export" }]),
    task: {
      goal: "Add a MOUNT of a path the server does not export, such as /home.",
      check: (run) => {
        const refused = processes(run, "MNT").find((event) => !event.ok);
        return refused
          ? ok(`Refused with ${refused.status}: no handle came back.`)
          : notYet(lastStatus(run));
      },
    },
  },
];

const NFS = (section: string, title: string) => ({
  rfc: 1813,
  section,
  title,
});

export const NFS_STEPS: readonly Step<SessionInput, SessionRun>[] = [
  {
    id: "getattr",
    title: "GETATTR",
    text: [
      "GETATTR takes a handle and returns the object's `fattr3`, from chapter 4. It is how a client checks whether its cached view is still current.",
      "This session already found the ports and mounted /export. Add a GETATTR on the root handle.",
    ],
    cite: [NFS("3.3.1", "GETATTR: Get file attributes")],
    start: session(mounted),
    task: {
      goal: "Add a GETATTR on the /export handle.",
      check: (run) =>
        processes(run, "GETATTR").some((event) => event.ok)
          ? ok("NFS3_OK with the root's attributes.")
          : notYet(lastStatus(run)),
    },
  },
  {
    id: "lookup",
    title: "LOOKUP, one name at a time",
    text: [
      "LOOKUP takes a directory handle and one name, never a path. It returns the child's handle and attributes, so a client walks a path one component at a time.",
      "`..` at the export root stays at the root here (server policy).",
    ],
    cite: [
      NFS("3.3.3", "LOOKUP: Lookup filename"),
      NFS("3.2", "General comments on filenames"),
    ],
    start: session(mounted),
    task: {
      goal: "Add two LOOKUPs: docs in /export, then readme.txt in /export/docs.",
      check: (run) =>
        run.events
          .at(-1)
          ?.after.client.handles.some((entry) => entry.key === README)
          ? ok("Two LOOKUPs: docs in /export, then readme.txt in docs.")
          : notYet(lastStatus(run)),
    },
  },
  {
    id: "lookup-errors",
    title: "When LOOKUP fails",
    text: [
      "LOOKUP fails with NFS3ERR_NOENT when the name is not in the directory, and NFS3ERR_NOTDIR when the handle is not a directory at all.",
      "Each error comes from the server's state at that moment, not from the request alone.",
    ],
    cite: [
      NFS("3.3.3", "LOOKUP: Lookup filename"),
      NFS("2.6", "Defined Error Numbers"),
    ],
    start: session(toReadme),
    task: {
      goal: "Add a LOOKUP of a name that does not exist, and a LOOKUP inside readme.txt, which is a file.",
      check: (run) => {
        const seen = new Set(
          processes(run, "LOOKUP").map((event) => event.status),
        );
        const missing = ["NFS3ERR_NOENT", "NFS3ERR_NOTDIR"].filter(
          (status) => !seen.has(status),
        );
        return missing.length === 0
          ? ok("Both: a missing name, and a lookup inside a file.")
          : notYet(`Still to get: ${missing.join(" and ")}.`);
      },
    },
  },
  {
    id: "read",
    title: "READ and eof",
    text: [
      "READ takes a file handle, an offset and a count. It returns the bytes, how many there are, and `eof`, which is TRUE when no data lies beyond them.",
      "Client policy: `READ until eof` repeats READ at the next offset until eof is TRUE.",
    ],
    cite: [NFS("3.3.6", "READ: Read from file")],
    start: session(toReadme),
    task: {
      goal: "Add a READ until eof on readme.txt.",
      check: (run) => {
        const done = reads(run).find((result) => result.eof);
        return done
          ? ok(`The last READ returned ${done.count} bytes with eof TRUE.`)
          : notYet(lastStatus(run));
      },
    },
  },
  {
    id: "short-read",
    title: "Short reads",
    text: [
      "A server may return fewer bytes than asked, and eof FALSE, even mid-file. The client must check `count` and ask again from where the data ended.",
      "This server caps every READ at its maximum read size (server policy). Lower it in the server tab, below the count the client asks for.",
    ],
    cite: [NFS("3.3.6", "READ: Read from file")],
    start: session(toReadme),
    task: {
      goal: "In the server tab, lower the maximum read size, to 100 say, then add a READ until eof on readme.txt.",
      check: (run) => {
        const short = reads(run).find(
          (result) => result.count < result.requested && !result.eof,
        );
        return short
          ? ok(
              `Asked for ${short.requested}, got ${short.count}, eof FALSE: more follows.`,
            )
          : notYet(
              `Max read is ${run.input.server.settings.maxRead} bytes. ${lastStatus(run)}`,
            );
      },
    },
  },
  {
    id: "access",
    title: "Permissions",
    text: [
      "The server checks each request against the AUTH_SYS uid and gids in the call, and the object's mode and owner. NFS3ERR_ACCES means the caller may not.",
      "/export/private.txt is mode 0600, owned by root. The client runs as uid 1000; you can change that in the client tab.",
    ],
    cite: [
      NFS("3.3.6", "READ: Read from file"),
      { rfc: 5531, section: "Appendix A", title: "System Authentication" },
    ],
    start: session([
      ...mounted,
      { op: "lookup", dir: cached("/export"), name: "private.txt" },
    ]),
    task: {
      goal: "Add a READ of /export/private.txt, and get NFS3ERR_ACCES.",
      check: (run) =>
        processes(run, "READ").some((event) => event.status === "NFS3ERR_ACCES")
          ? ok("NFS3ERR_ACCES: uid 1000 may not read a 0600 root file.")
          : notYet(lastStatus(run)),
    },
  },
  {
    id: "stale",
    title: "Stale handles on the wire",
    text: [
      "Chapter 4 showed handles going stale inside the server. Here the client holds one: it cached readme.txt's handle, and then the server changes.",
      "Add a server-side change, then use the cached handle again.",
    ],
    cite: [NFS("2.6", "Defined Error Numbers")],
    start: session(toReadme),
    task: {
      goal: "Add a server-side change that deletes readme.txt, then a GETATTR on readme.txt's handle.",
      check: (run) =>
        statuses(run).has("NFS3ERR_STALE")
          ? ok(
              "NFS3ERR_STALE. Client policy: the stale handle leaves the cache.",
            )
          : notYet(lastStatus(run)),
    },
  },
];

export const TOGETHER_STEPS: readonly Step<SessionInput, SessionRun>[] = [
  {
    id: "sandbox",
    title: "Your own scenarios",
    text: [
      "This chapter runs all the layers together. Each GETPORT, MNT, LOOKUP and READ is an XDR-encoded RPC call, record-marked onto TCP and answered from the server's state.",
      "Load a scenario or write your own, change the server's files and settings, and step through the run in either direction.",
    ],
    cite: [
      { rfc: 1813, section: "3", title: "Server Procedures" },
      { rfc: 5531, section: "11", title: "Record Marking Standard" },
    ],
    start: session(DEFAULT_PRESET.script),
  },
];
