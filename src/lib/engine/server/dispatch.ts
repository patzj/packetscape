import {
  AcceptStat,
  AUTH_NONE,
  AuthStat,
  decodeArguments,
  decodeCallHeader,
  encodeReply,
  flavorOf,
  RejectStat,
  RPC_VERSION,
  RpcDecodeError,
  type DecodedCall,
  type ReplyBody,
} from "$lib/protocols/rpc";
import {
  XdrError,
  XdrReader,
  XdrWriter,
  type XdrField,
} from "$lib/protocols/xdr";
import { SERVICES, type ProcedureOutcome, type Touch } from "./services";
import { serviceOnPort, type ServerState, type ServiceName } from "./state";

export interface DispatchResult {
  /** The server's decode of the call, with offsets relative to the RPC record. */
  readonly callFields: XdrField[];
  readonly xid?: number;
  readonly service: ServiceName;
  /** Procedure name, or `proc N` when the service has no such procedure. */
  readonly procedure: string;
  /** The encoded reply record; absent when the call was dropped unanswered. */
  readonly reply?: Uint8Array;
  readonly status: string;
  readonly ok: boolean;
  readonly touched: readonly Touch[];
  readonly notes: readonly string[];
  readonly mappedPort?: number;
  /** True when the RPC layer accepted the call and handed it to the
      service's procedure; false when it was dropped or refused first. */
  readonly dispatched: boolean;
}

/**
 * Handles one RPC record received on `port`. RPC-level errors follow
 * RFC 5531 §9: a version mismatch is denied with RPC_MISMATCH, an unknown
 * program, version or procedure gets PROG_UNAVAIL, PROG_MISMATCH or
 * PROC_UNAVAIL, and undecodable arguments get GARBAGE_ARGS. Mutates `state`.
 */
export function dispatchCall(
  state: ServerState,
  port: number,
  record: Uint8Array,
): DispatchResult {
  const registration = serviceOnPort(port);
  if (!registration) throw new Error(`No service listens on port ${port}`);
  const service = SERVICES[registration.service];
  const r = new XdrReader(record);
  const base = {
    service: registration.service,
    touched: [] as Touch[],
    dispatched: false,
  };

  let decoded: DecodedCall;
  try {
    decoded = decodeCallHeader(r);
  } catch (error) {
    if (!(error instanceof XdrError || error instanceof RpcDecodeError))
      throw error;
    // Without a readable call header there is no xid to answer, so the call is dropped.
    return {
      ...base,
      callFields: r.fields(),
      procedure: "unknown",
      status: "dropped",
      ok: false,
      notes: [
        `The record is not a decodable RPC call: ${error.message}. The server drops it without replying.`,
      ],
    };
  }

  const xid = decoded.kind === "call" ? decoded.header.xid : decoded.xid;
  const reply = (
    body: ReplyBody,
    procedure: string,
    status: string,
    notes: string[],
  ): DispatchResult => {
    const w = new XdrWriter();
    encodeReply(w, { xid, body });
    return {
      ...base,
      callFields: r.fields(),
      xid,
      procedure,
      reply: w.finish().bytes,
      status,
      ok: false,
      notes,
    };
  };
  const accepted = (
    data: Extract<ReplyBody, { status: "accepted" }>["data"],
  ): ReplyBody => ({
    status: "accepted",
    verifier: AUTH_NONE,
    data,
  });

  if (decoded.kind === "rpc-mismatch") {
    return reply(
      {
        status: "denied",
        data: {
          stat: RejectStat.RPC_MISMATCH,
          mismatch: { low: RPC_VERSION, high: RPC_VERSION },
        },
      },
      "unknown",
      "RPC_MISMATCH",
      [
        `The call uses RPC version ${decoded.rpcVersion}; this server speaks only version ${RPC_VERSION}.`,
      ],
    );
  }
  if (decoded.kind === "bad-credential") {
    return reply(
      {
        status: "denied",
        data: { stat: RejectStat.AUTH_ERROR, authStat: AuthStat.AUTH_BADCRED },
      },
      "unknown",
      "AUTH_BADCRED",
      [
        `The credential could not be decoded: ${decoded.error.xdrError.message}.`,
      ],
    );
  }

  const { header } = decoded;
  const unknownProc = `proc ${header.procedure}`;
  if (header.program !== service.program) {
    return reply(
      accepted({ stat: AcceptStat.PROG_UNAVAIL }),
      unknownProc,
      "PROG_UNAVAIL",
      [
        `Program ${header.program} is not served on port ${port}; ${registration.service} is.`,
      ],
    );
  }
  if (header.version !== service.version) {
    return reply(
      accepted({
        stat: AcceptStat.PROG_MISMATCH,
        mismatch: { low: service.version, high: service.version },
      }),
      unknownProc,
      "PROG_MISMATCH",
      [
        `${registration.service} supports only version ${service.version}, not ${header.version}.`,
      ],
    );
  }
  const handler = service.procedures.get(header.procedure);
  if (!handler) {
    return reply(
      accepted({ stat: AcceptStat.PROC_UNAVAIL }),
      unknownProc,
      "PROC_UNAVAIL",
      [
        `This simulated ${registration.service} service does not implement procedure ${header.procedure}.`,
      ],
    );
  }
  if (!service.flavors.includes(flavorOf(header.credential))) {
    return reply(
      {
        status: "denied",
        data: { stat: RejectStat.AUTH_ERROR, authStat: AuthStat.AUTH_TOOWEAK },
      },
      handler.name,
      "AUTH_TOOWEAK",
      [
        `${registration.service} requires AUTH_SYS credentials (server policy).`,
      ],
    );
  }

  let run: ReturnType<typeof handler.prepare>;
  try {
    run = decodeArguments(r, handler.argsType, () => handler.prepare(r));
    r.assertEnd("the arguments");
  } catch (error) {
    if (!(error instanceof XdrError)) throw error;
    return reply(
      accepted({ stat: AcceptStat.GARBAGE_ARGS }),
      handler.name,
      "GARBAGE_ARGS",
      [`The ${handler.argsType} arguments do not decode: ${error.message}.`],
    );
  }

  const caller =
    header.credential.kind === "sys" ? header.credential.params : undefined;
  const outcome: ProcedureOutcome = run({ state, caller, xid: header.xid });
  const w = new XdrWriter();
  encodeReply(
    w,
    { xid: header.xid, body: accepted({ stat: AcceptStat.SUCCESS }) },
    {
      type: handler.resultsType,
      encode: () => outcome.encode(w),
    },
  );
  return {
    ...base,
    callFields: r.fields(),
    xid: header.xid,
    procedure: handler.name,
    reply: w.finish().bytes,
    status: outcome.status,
    ok: outcome.ok,
    touched: outcome.touched,
    notes: [...outcome.notes],
    mappedPort: outcome.mappedPort,
    dispatched: true,
  };
}
