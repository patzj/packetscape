import { errorLength } from "$lib/renderer/byte-error";
import { INITIAL_XID, MACHINE_NAME } from "$lib/engine/client";
import { createDefaultServer } from "$lib/engine/setup";
import { dispatchCall, type DispatchResult } from "$lib/engine/server";
import { resolvePath } from "$lib/engine/server/filesystem";
import { handleFor, type ServerState } from "$lib/engine/server/state";
import {
  decodeMntResult,
  MOUNT_PROGRAM,
  MountProc3,
} from "$lib/protocols/mount";
import {
  decodeGetattrResult,
  decodeLookupResult,
  decodeReadResult,
  encodeFh3,
  NFS_PROGRAM,
  Nfs3Proc,
} from "$lib/protocols/nfs3";
import {
  decodeGetportResult,
  PMAP_PROGRAM,
  PmapProc,
} from "$lib/protocols/portmap";
import {
  AcceptStat,
  AUTH_NONE,
  AuthStat,
  decodeReplyHeader,
  decodeResults,
  describeReply,
  encodeCall,
  RejectStat,
  type OpaqueAuth,
  type ReplyHeader,
} from "$lib/protocols/rpc";
import {
  fromHex,
  hex32,
  toHex,
  XdrError,
  XdrReader,
  XdrWriter,
} from "$lib/protocols/xdr";
import type { Step } from "./types";
import type { XdrBytes } from "./xdr";

// Chapter 2's bench: build an RPC call field by field (or edit its bytes),
// send it to the simulated server's real dispatcher, and decode the reply
// as a client would.

export interface RpcInput {
  /** Port the call is sent to: which service receives it. */
  readonly port: number;
  readonly xid: string;
  readonly program: string;
  readonly version: string;
  readonly procedure: string;
  readonly flavor: "none" | "sys";
  readonly uid: string;
  readonly gid: string;
  /** Supplementary gids, separated by commas. */
  readonly gids: string;
  /** Argument bytes in hex, appended after the call header as they are. */
  readonly args: string;
  /** Hex the learner typed over the whole call, sent instead of it. */
  readonly hex?: string;
}

export interface RpcRun {
  readonly input: RpcInput;
  readonly inputError?: string;
  /** The call as built from the form, before any byte edits. */
  readonly built?: Uint8Array;
  /** The call sent, with the server's decode of it. */
  readonly call?: XdrBytes;
  readonly dispatch?: DispatchResult;
  /** The reply, with the client's decode of it. */
  readonly reply?: XdrBytes;
  readonly replyHeader?: ReplyHeader;
  /** Short status of the reply, such as `MSG_ACCEPTED SUCCESS`. */
  readonly replyStatus?: string;
  readonly edited: boolean;
  /** The server after it handled the call. */
  readonly server: ServerState;
}

export const RPC_PORTS = [
  { port: 111, label: "111 · Portmapper" },
  { port: 20048, label: "20048 · MOUNT" },
  { port: 2049, label: "2049 · NFS" },
] as const;

export const DEFAULT_RPC_INPUT: RpcInput = {
  port: 2049,
  xid: hex32(INITIAL_XID).replace(/^0x/, ""),
  program: String(NFS_PROGRAM),
  version: "3",
  procedure: String(Nfs3Proc.NULL),
  flavor: "sys",
  uid: "1000",
  gid: "1000",
  gids: "",
  args: "",
};

/** Result decoders for the procedures the simulated services implement. */
const RESULTS: Readonly<
  Record<string, { type: string; decode: (r: XdrReader) => unknown }>
> = {
  [`${PMAP_PROGRAM}/${PmapProc.NULL}`]: { type: "void", decode: () => {} },
  [`${PMAP_PROGRAM}/${PmapProc.GETPORT}`]: {
    type: "unsigned int",
    decode: decodeGetportResult,
  },
  [`${MOUNT_PROGRAM}/${MountProc3.NULL}`]: { type: "void", decode: () => {} },
  [`${MOUNT_PROGRAM}/${MountProc3.MNT}`]: {
    type: "mountres3",
    decode: decodeMntResult,
  },
  [`${NFS_PROGRAM}/${Nfs3Proc.NULL}`]: { type: "void", decode: () => {} },
  [`${NFS_PROGRAM}/${Nfs3Proc.GETATTR}`]: {
    type: "GETATTR3res",
    decode: decodeGetattrResult,
  },
  [`${NFS_PROGRAM}/${Nfs3Proc.LOOKUP}`]: {
    type: "LOOKUP3res",
    decode: decodeLookupResult,
  },
  [`${NFS_PROGRAM}/${Nfs3Proc.READ}`]: {
    type: "READ3res",
    decode: decodeReadResult,
  },
};

function unsigned(text: string, label: string, base = 10): number {
  const clean = text.trim();
  const pattern = base === 16 ? /^(0x)?[0-9a-f]{1,8}$/i : /^\d+$/;
  const value = pattern.test(clean)
    ? Number.parseInt(clean.replace(/^0x/i, ""), base)
    : NaN;
  if (!Number.isInteger(value) || value < 0 || value > 0xffff_ffff)
    throw new Error(`${label} must be an unsigned 32-bit number`);
  return value;
}

function credentialOf(input: RpcInput, xid: number): OpaqueAuth {
  if (input.flavor === "none") return AUTH_NONE;
  const gids = input.gids
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .map((part) => unsigned(part, "Each gid"));
  return {
    kind: "sys",
    params: {
      // Client policy: the stamp is the xid, which is unique per call.
      stamp: xid,
      machineName: MACHINE_NAME,
      uid: unsigned(input.uid, "uid"),
      gid: unsigned(input.gid, "gid"),
      gids,
    },
  };
}

/** Encodes the call the form describes. Throws on a malformed form value. */
export function buildCall(input: RpcInput): Uint8Array {
  return previewCall(input).bytes;
}

/** The encoder records the header. Raw argument bytes have no inferred schema. */
export function previewCall(input: RpcInput): XdrBytes {
  const xid = unsigned(input.xid, "The XID", 16);
  const args = fromHex(input.args);
  const w = new XdrWriter();
  try {
    encodeCall(
      w,
      {
        xid,
        program: unsigned(input.program, "The program"),
        version: unsigned(input.version, "The version"),
        procedure: unsigned(input.procedure, "The procedure"),
        credential: credentialOf(input, xid),
        verifier: AUTH_NONE,
      },
      "raw bytes",
      () => {},
    );
  } catch (error) {
    if (error instanceof XdrError)
      throw new Error(error.message.replace(/ at offset \d+$/, ""), {
        cause: error,
      });
    throw error;
  }
  const { bytes: header, fields } = w.finish();
  const out = new Uint8Array(header.length + args.length);
  out.set(header);
  out.set(args, header.length);
  return { bytes: out, fields };
}

/** The export root's handle as nfs_fh3 arguments, in hex, for GETATTR. */
export function rootHandleArgs(): string {
  const server = createDefaultServer();
  const w = new XdrWriter();
  encodeFh3(w, "object", handleFor(server, resolvePath(server.fs, "/export")));
  return toHex(w.finish().bytes);
}

/** Decodes a reply as the client would, keeping the fields read before any failure. */
export function decodeReply(
  bytes: Uint8Array,
  program: number,
  procedure: number,
): XdrBytes & { header?: ReplyHeader } {
  const r = new XdrReader(bytes);
  let header: ReplyHeader | undefined;
  try {
    header = decodeReplyHeader(r);
    const body = header.body;
    const results = RESULTS[`${program}/${procedure}`];
    if (
      body.status === "accepted" &&
      body.data.stat === AcceptStat.SUCCESS &&
      results
    ) {
      decodeResults(r, results.type, () => results.decode(r));
    }
    r.assertEnd("the reply");
    return { bytes, fields: r.fields(), header };
  } catch (error) {
    if (!(error instanceof XdrError)) throw error;
    return {
      bytes,
      fields: r.fields(),
      header,
      error: error.message,
      errorLength: errorLength(error.code),
      errorOffset: error.offset,
    };
  }
}

/** Sends the call to a fresh default server and decodes what comes back. */
export function runRpc(input: RpcInput): RpcRun {
  const server = createDefaultServer();
  let built: Uint8Array | undefined;
  let inputError: string | undefined;
  try {
    built = buildCall(input);
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    inputError = error.message;
  }
  let record = built;
  let edited = false;
  if (input.hex !== undefined) {
    try {
      record = fromHex(input.hex);
      edited = built === undefined || toHex(record) !== toHex(built);
    } catch (error) {
      return {
        input,
        inputError: (error as Error).message,
        built,
        edited: true,
        server,
      };
    }
  }
  if (!record) return { input, inputError, built, edited, server };

  const dispatch = dispatchCall(server, input.port, record);
  const call: XdrBytes = { bytes: record, fields: dispatch.callFields };
  if (!dispatch.reply)
    return { input, inputError, built, call, dispatch, edited, server };

  // The client decodes the reply by what it asked for, from the bytes it sent.
  const sent = new XdrReader(record);
  let program = -1;
  let procedure = -1;
  try {
    sent.uint32("xid");
    sent.uint32("mtype");
    sent.uint32("rpcvers");
    program = sent.uint32("prog");
    sent.uint32("vers");
    procedure = sent.uint32("proc");
  } catch (error) {
    if (!(error instanceof XdrError)) throw error;
  }
  const { header, ...reply } = decodeReply(dispatch.reply, program, procedure);
  return {
    input,
    inputError,
    built,
    call,
    dispatch,
    reply,
    replyHeader: header,
    replyStatus: header ? describeReply(header.body) : undefined,
    edited,
    server,
  };
}

const ok = (detail: string) => ({ done: true, detail });
const notYet = (detail: string) => ({ done: false, detail });

const accepted = (run: RpcRun, stat: number) =>
  run.replyHeader?.body.status === "accepted" &&
  run.replyHeader.body.data.stat === stat;

const nothingYet = (run: RpcRun) =>
  run.replyStatus
    ? `The last reply was ${run.replyStatus}.`
    : run.dispatch
      ? `The server ${run.dispatch.status === "dropped" ? "dropped the call" : `answered ${run.dispatch.status}`}.`
      : "Nothing sent yet.";

const RFC5531 = 5531;

export const RPC_STEPS: readonly Step<RpcInput, RpcRun>[] = [
  {
    id: "call",
    title: "A call and its reply",
    text: [
      "ONC RPC carries every NFS request. A call is an XDR `rpc_msg`: an XID, the type CALL, then `call_body`. The body holds the RPC version (always 2), the program, version and procedure numbers, a credential and a verifier.",
      "The procedure's arguments follow, in XDR. The reply is another `rpc_msg` with the same XID.",
      "Procedure 0 of every program is NULL: no arguments, no results.",
    ],
    cite: [
      { rfc: RFC5531, section: "9", title: "The RPC Message Protocol" },
      { rfc: 1813, section: "3.3.0", title: "NULL: Do nothing" },
    ],
    start: DEFAULT_RPC_INPUT,
    task: {
      goal: "Press Send to deliver the NULL call, and get MSG_ACCEPTED SUCCESS back.",
      check: (run) =>
        accepted(run, AcceptStat.SUCCESS)
          ? ok(
              `${run.replyStatus}, ${run.reply?.bytes.length} bytes, with nothing after the status.`,
            )
          : notYet(nothingYet(run)),
    },
  },
  {
    id: "xid",
    title: "The XID",
    text: [
      "The XID is the client's own number for a call. The server copies it into the reply, and that is how a client matches replies to calls. Nothing else in the reply says which call it answers.",
      "Client policy here: XIDs start at 0x57430001 and count up.",
    ],
    cite: [{ rfc: RFC5531, section: "9", title: "The RPC Message Protocol" }],
    start: DEFAULT_RPC_INPUT,
    task: {
      goal: "Change the XID to any other hex number, such as 1234, send, and check the reply carries it back.",
      check: (run) => {
        const sent = run.dispatch?.xid;
        if (sent === undefined || !run.replyHeader)
          return notYet(nothingYet(run));
        if (sent === INITIAL_XID)
          return notYet("That is still the default XID.");
        return run.replyHeader.xid === sent
          ? ok(`Call and reply both carry ${hex32(sent)}.`)
          : notYet("The reply's XID differs.");
      },
    },
  },
  {
    id: "version",
    title: "Programs and versions",
    text: [
      "Each RPC service is a program number with one or more versions: NFS is 100003, MOUNT 100005, the Portmapper 100000.",
      "A server that has the program but not the version answers PROG_MISMATCH with the lowest and highest versions it supports. One without the program answers PROG_UNAVAIL.",
    ],
    cite: [{ rfc: RFC5531, section: "9", title: "The RPC Message Protocol" }],
    start: DEFAULT_RPC_INPUT,
    task: {
      goal: "Change the version to 2, send, and read which versions the server offers.",
      check: (run) => {
        const body = run.replyHeader?.body;
        return body?.status === "accepted" &&
          body.data.stat === AcceptStat.PROG_MISMATCH
          ? ok(
              `PROG_MISMATCH: versions ${body.data.mismatch.low} to ${body.data.mismatch.high}.`,
            )
          : notYet(nothingYet(run));
      },
    },
  },
  {
    id: "procedure",
    title: "Procedures",
    text: [
      "Within a version, each procedure has a number. NFSv3 defines 22, from NULL (0) to COMMIT (21).",
      "This simulated server implements only NULL, GETATTR (1), LOOKUP (3) and READ (6). The rest get PROC_UNAVAIL.",
    ],
    cite: [
      { rfc: RFC5531, section: "9", title: "The RPC Message Protocol" },
      { rfc: 1813, section: "3", title: "Server Procedures" },
    ],
    start: DEFAULT_RPC_INPUT,
    task: {
      goal: "Change the procedure to one the server does not implement, such as 2, and send.",
      check: (run) =>
        accepted(run, AcceptStat.PROC_UNAVAIL)
          ? ok(`PROC_UNAVAIL for procedure ${run.input.procedure}.`)
          : notYet(nothingYet(run)),
    },
  },
  {
    id: "arguments",
    title: "Arguments are XDR too",
    text: [
      "After the header come the procedure's arguments. GETATTR takes one `nfs_fh3`: an opaque handle of up to 64 bytes.",
      "The server decodes the handle and replies with the object's attributes. A button below fills in the export's root handle.",
    ],
    cite: [
      { rfc: 1813, section: "3.3.1", title: "GETATTR: Get file attributes" },
      { rfc: 1813, section: "2.5", title: "Basic Data Types" },
    ],
    start: { ...DEFAULT_RPC_INPUT, procedure: String(Nfs3Proc.GETATTR) },
    task: {
      goal: 'Press "Use the /export root handle", then send, and get NFS3_OK.',
      check: (run) =>
        run.dispatch?.procedure === "GETATTR" &&
        run.dispatch.status === "NFS3_OK"
          ? ok("NFS3_OK, followed by the 84-byte fattr3 of /export.")
          : notYet(nothingYet(run)),
    },
  },
  {
    id: "garbage",
    title: "Garbage arguments",
    text: [
      "If the arguments do not decode as the procedure's type, the server cannot run it. It answers GARBAGE_ARGS.",
      "Too few bytes, a length larger than the limit, or bytes left over all count. The server decodes exactly the arguments and nothing more.",
    ],
    cite: [
      { rfc: RFC5531, section: "9", title: "The RPC Message Protocol" },
      { rfc: 4506, section: "4.10", title: "Variable-Length Opaque Data" },
    ],
    start: {
      ...DEFAULT_RPC_INPUT,
      procedure: String(Nfs3Proc.GETATTR),
      args: rootHandleArgs(),
    },
    task: {
      goal: "Break the argument bytes, by deleting the last two hex digits or adding 00 at the end, and send to get GARBAGE_ARGS.",
      check: (run) =>
        accepted(run, AcceptStat.GARBAGE_ARGS)
          ? ok(`GARBAGE_ARGS. The server said: ${run.dispatch?.notes[0]}`)
          : notYet(nothingYet(run)),
    },
  },
  {
    id: "credentials",
    title: "Credentials",
    text: [
      "Every call carries a credential: a flavor and up to 400 bytes of body. AUTH_NONE has an empty body. AUTH_SYS holds a stamp, the machine name, a uid, a gid and up to 16 more gids.",
      "AUTH_SYS proves nothing: the server takes the client's word for it. This server requires it anyway, for MOUNT and NFS (server policy), and answers other flavors with AUTH_ERROR and AUTH_TOOWEAK.",
    ],
    cite: [
      {
        rfc: RFC5531,
        section: "8.2",
        title: "Authentication, Integrity, and Privacy",
      },
      { rfc: RFC5531, section: "10.1", title: "Null Authentication" },
      { rfc: RFC5531, section: "Appendix A", title: "System Authentication" },
    ],
    start: DEFAULT_RPC_INPUT,
    task: {
      goal: "Switch the credential flavor to AUTH_NONE and send, to get the call refused.",
      check: (run) => {
        const body = run.replyHeader?.body;
        return body?.status === "denied" &&
          body.data.stat === RejectStat.AUTH_ERROR &&
          body.data.authStat === AuthStat.AUTH_TOOWEAK
          ? ok("MSG_DENIED, AUTH_ERROR, AUTH_TOOWEAK: no results follow.")
          : notYet(nothingYet(run));
      },
    },
  },
  {
    id: "rpc-mismatch",
    title: "Rejected replies",
    text: [
      "A server that cannot even read the call's header denies it. MSG_DENIED has two cases: AUTH_ERROR, which you just saw, and RPC_MISMATCH, for an RPC version other than 2.",
      "The form always writes version 2. In the bytes, `rpcvers` is the third four-byte word of the call.",
    ],
    cite: [{ rfc: RFC5531, section: "9", title: "The RPC Message Protocol" }],
    start: DEFAULT_RPC_INPUT,
    task: {
      goal: "In the call's bytes, change rpcvers (the third group, 00000002) to 00000003, and send.",
      check: (run) => {
        const body = run.replyHeader?.body;
        return body?.status === "denied" &&
          body.data.stat === RejectStat.RPC_MISMATCH
          ? ok(
              `RPC_MISMATCH: the server speaks versions ${body.data.mismatch.low} to ${body.data.mismatch.high}.`,
            )
          : notYet(nothingYet(run));
      },
    },
  },
];
