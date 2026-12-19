import { enumLabel, hex32, type XdrReader, type XdrWriter } from "../xdr";
import {
  CredentialError,
  decodeOpaqueAuth,
  encodeOpaqueAuth,
  type OpaqueAuth,
} from "./auth";
import {
  ACCEPT_STAT_NAMES,
  AcceptStat,
  AUTH_STAT_NAMES,
  MSG_TYPE_NAMES,
  MsgType,
  REJECT_STAT_NAMES,
  RejectStat,
  REPLY_STAT_NAMES,
  ReplyStat,
  RPC_VERSION,
} from "./constants";

/** The fixed part of an RPC call (RFC 5531 §9, call_body). */
export interface CallHeader {
  readonly xid: number;
  readonly program: number;
  readonly version: number;
  readonly procedure: number;
  readonly credential: OpaqueAuth;
  readonly verifier: OpaqueAuth;
}

export interface VersionRange {
  readonly low: number;
  readonly high: number;
}

/** accepted_reply's union on accept_stat (RFC 5531 §9). */
export type AcceptedData =
  | { readonly stat: typeof AcceptStat.SUCCESS }
  | {
      readonly stat: typeof AcceptStat.PROG_MISMATCH;
      readonly mismatch: VersionRange;
    }
  | {
      readonly stat:
        | typeof AcceptStat.PROG_UNAVAIL
        | typeof AcceptStat.PROC_UNAVAIL
        | typeof AcceptStat.GARBAGE_ARGS
        | typeof AcceptStat.SYSTEM_ERR;
    };

/** rejected_reply's union on reject_stat (RFC 5531 §9). */
export type RejectedData =
  | {
      readonly stat: typeof RejectStat.RPC_MISMATCH;
      readonly mismatch: VersionRange;
    }
  | { readonly stat: typeof RejectStat.AUTH_ERROR; readonly authStat: number };

export type ReplyBody =
  | {
      readonly status: "accepted";
      readonly verifier: OpaqueAuth;
      readonly data: AcceptedData;
    }
  | { readonly status: "denied"; readonly data: RejectedData };

export interface ReplyHeader {
  readonly xid: number;
  readonly body: ReplyBody;
}

/**
 * What a server learns from the start of a call. RFC 5531 §9 has it answer
 * an unsupported RPC version with RPC_MISMATCH, and an unusable credential
 * with AUTH_ERROR, so both outcomes are values rather than exceptions.
 */
export type DecodedCall =
  | { readonly kind: "call"; readonly header: CallHeader }
  | {
      readonly kind: "rpc-mismatch";
      readonly xid: number;
      readonly rpcVersion: number;
    }
  | {
      readonly kind: "bad-credential";
      readonly xid: number;
      readonly error: CredentialError;
    };

export class RpcDecodeError extends Error {
  override readonly name = "RpcDecodeError";
}

const xidLabel = (xid: number) => hex32(xid);

/** Encodes rpc_msg with a CALL body, then the procedure's arguments. */
export function encodeCall(
  w: XdrWriter,
  call: CallHeader,
  argumentsType: string,
  encodeArguments: () => void,
): void {
  w.uint32("xid", call.xid, "unsigned int", xidLabel(call.xid));
  w.enumeration(
    "mtype",
    "msg_type",
    MsgType.CALL,
    enumLabel(MSG_TYPE_NAMES, MsgType.CALL),
  );
  w.struct("cbody", "call_body", () => {
    w.uint32("rpcvers", RPC_VERSION);
    w.uint32("prog", call.program);
    w.uint32("vers", call.version);
    w.uint32("proc", call.procedure);
    encodeOpaqueAuth(w, "cred", call.credential);
    encodeOpaqueAuth(w, "verf", call.verifier);
  });
  w.struct("arguments", argumentsType, encodeArguments);
}

/**
 * Decodes the call header and leaves the reader at the arguments. Throws
 * XdrError or RpcDecodeError when the bytes are not a call at all.
 */
export function decodeCallHeader(r: XdrReader): DecodedCall {
  const xid = r.uint32("xid", "unsigned int", xidLabel);
  const mtype = r.enumeration("mtype", "msg_type", MSG_TYPE_NAMES);
  if (mtype !== MsgType.CALL)
    throw new RpcDecodeError(`Expected a CALL, got msg_type ${mtype}`);
  return r.struct("cbody", "call_body", (): DecodedCall => {
    const rpcVersion = r.uint32("rpcvers");
    // Later fields may be laid out differently in another RPC version, so stop here.
    if (rpcVersion !== RPC_VERSION)
      return { kind: "rpc-mismatch", xid, rpcVersion };
    const program = r.uint32("prog");
    const version = r.uint32("vers");
    const procedure = r.uint32("proc");
    try {
      const credential = decodeOpaqueAuth(r, "cred");
      const verifier = decodeOpaqueAuth(r, "verf");
      return {
        kind: "call",
        header: { xid, program, version, procedure, credential, verifier },
      };
    } catch (error) {
      if (error instanceof CredentialError)
        return { kind: "bad-credential", xid, error };
      throw error;
    }
  });
}

/** Encodes rpc_msg with a REPLY body; results follow only an accepted SUCCESS. */
export function encodeReply(
  w: XdrWriter,
  reply: ReplyHeader,
  results?: { readonly type: string; readonly encode: () => void },
): void {
  w.uint32("xid", reply.xid, "unsigned int", xidLabel(reply.xid));
  w.enumeration(
    "mtype",
    "msg_type",
    MsgType.REPLY,
    enumLabel(MSG_TYPE_NAMES, MsgType.REPLY),
  );
  const { body } = reply;
  w.struct("rbody", "reply_body", () => {
    if (body.status === "accepted") {
      w.enumeration(
        "stat",
        "reply_stat",
        ReplyStat.MSG_ACCEPTED,
        enumLabel(REPLY_STAT_NAMES, ReplyStat.MSG_ACCEPTED),
      );
      w.struct("areply", "accepted_reply", () => {
        encodeOpaqueAuth(w, "verf", body.verifier);
        w.enumeration(
          "stat",
          "accept_stat",
          body.data.stat,
          enumLabel(ACCEPT_STAT_NAMES, body.data.stat),
        );
        if (body.data.stat === AcceptStat.PROG_MISMATCH)
          encodeMismatch(w, body.data.mismatch);
      });
    } else {
      w.enumeration(
        "stat",
        "reply_stat",
        ReplyStat.MSG_DENIED,
        enumLabel(REPLY_STAT_NAMES, ReplyStat.MSG_DENIED),
      );
      w.struct("rreply", "rejected_reply", () => {
        w.enumeration(
          "stat",
          "reject_stat",
          body.data.stat,
          enumLabel(REJECT_STAT_NAMES, body.data.stat),
        );
        if (body.data.stat === RejectStat.RPC_MISMATCH)
          encodeMismatch(w, body.data.mismatch);
        else
          w.enumeration(
            "auth_stat",
            "auth_stat",
            body.data.authStat,
            enumLabel(AUTH_STAT_NAMES, body.data.authStat),
          );
      });
    }
  });
  const accepted =
    body.status === "accepted" && body.data.stat === AcceptStat.SUCCESS;
  if (accepted !== (results !== undefined)) {
    throw new TypeError(
      "Results are sent with, and only with, an accepted SUCCESS reply",
    );
  }
  if (results) w.struct("results", results.type, results.encode);
}

/** Decodes a reply header and leaves the reader at the results, if any. */
export function decodeReplyHeader(r: XdrReader): ReplyHeader {
  const xid = r.uint32("xid", "unsigned int", xidLabel);
  const mtype = r.enumeration("mtype", "msg_type", MSG_TYPE_NAMES);
  if (mtype !== MsgType.REPLY)
    throw new RpcDecodeError(`Expected a REPLY, got msg_type ${mtype}`);
  const body = r.struct("rbody", "reply_body", (): ReplyBody => {
    const stat = r.enumeration("stat", "reply_stat", REPLY_STAT_NAMES);
    if (stat === ReplyStat.MSG_ACCEPTED) {
      return r.struct("areply", "accepted_reply", () => {
        const verifier = decodeOpaqueAuth(r, "verf");
        const acceptStat = r.enumeration(
          "stat",
          "accept_stat",
          ACCEPT_STAT_NAMES,
        ) as AcceptStat;
        const data: AcceptedData =
          acceptStat === AcceptStat.PROG_MISMATCH
            ? { stat: acceptStat, mismatch: decodeMismatch(r) }
            : { stat: acceptStat };
        return { status: "accepted", verifier, data };
      });
    }
    return r.struct("rreply", "rejected_reply", () => {
      const rejectStat = r.enumeration(
        "stat",
        "reject_stat",
        REJECT_STAT_NAMES,
      );
      const data: RejectedData =
        rejectStat === RejectStat.RPC_MISMATCH
          ? { stat: RejectStat.RPC_MISMATCH, mismatch: decodeMismatch(r) }
          : {
              stat: RejectStat.AUTH_ERROR,
              authStat: r.enumeration(
                "auth_stat",
                "auth_stat",
                AUTH_STAT_NAMES,
              ),
            };
      return { status: "denied", data };
    });
  });
  return { xid, body };
}

/** Opens the results group so procedure decoders nest under it. */
export function decodeResults<T>(
  r: XdrReader,
  type: string,
  decode: () => T,
): T {
  return r.struct("results", type, decode);
}

/** Opens the arguments group so procedure decoders nest under it. */
export function decodeArguments<T>(
  r: XdrReader,
  type: string,
  decode: () => T,
): T {
  return r.struct("arguments", type, decode);
}

/** Short status text for a reply, such as `MSG_DENIED AUTH_ERROR AUTH_TOOWEAK`. */
export function describeReply(body: ReplyBody): string {
  if (body.status === "accepted")
    return `MSG_ACCEPTED ${ACCEPT_STAT_NAMES[body.data.stat]}`;
  if (body.data.stat === RejectStat.RPC_MISMATCH)
    return "MSG_DENIED RPC_MISMATCH";
  return `MSG_DENIED AUTH_ERROR ${AUTH_STAT_NAMES[body.data.authStat] ?? body.data.authStat}`;
}

function encodeMismatch(w: XdrWriter, range: VersionRange): void {
  w.struct("mismatch_info", "struct", () => {
    w.uint32("low", range.low);
    w.uint32("high", range.high);
  });
}

function decodeMismatch(r: XdrReader): VersionRange {
  return r.struct("mismatch_info", "struct", () => ({
    low: r.uint32("low"),
    high: r.uint32("high"),
  }));
}
