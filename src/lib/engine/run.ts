import {
  AcceptStat,
  decodeFragmentHeader,
  decodeReplyHeader,
  decodeResults,
  describeReply,
  encodeCall,
  encodeRecord,
  fragmentHeaderField,
  RECORD_MARKER_BYTES,
  RecordDecoder,
  RpcDecodeError,
  type ReplyHeader,
} from "$lib/protocols/rpc";
import {
  hex32,
  shiftFields,
  XdrError,
  XdrReader,
  XdrWriter,
  type XdrField,
} from "$lib/protocols/xdr";
import {
  createClientState,
  credentialFor,
  portFor,
  planStep,
  type ClientCall,
  type ClientSettings,
  type ClientState,
} from "./client";
import type { SimEvent, Snapshot, WireMessage } from "./events";
import type { ScriptStep } from "./script";
import { dispatchCall } from "./server/dispatch";
import { FsError } from "./server/filesystem";
import {
  applyServerEdit,
  describeServerEdit,
  serviceOnPort,
  type ServerState,
} from "./server/state";

export interface SimulationInput {
  readonly server: ServerState;
  readonly client: ClientSettings;
  readonly script: readonly ScriptStep[];
}

export interface SimulationRun {
  readonly initial: Snapshot;
  readonly events: readonly SimEvent[];
}

/** Upper bound on events in one run, so a runaway scenario still finishes. */
export const MAX_EVENTS = 2000;

/** Distributes Omit over the event union so each variant keeps its own fields. */
type EventData = SimEvent extends infer E
  ? E extends SimEvent
    ? Omit<E, "index" | "step" | "after">
    : never
  : never;

/**
 * Runs a scenario from a starting server state. The result depends only on
 * the input: there are no clocks, random numbers or timers, so running the
 * same input twice gives the same events, byte for byte.
 */
export function runSimulation(input: SimulationInput): SimulationRun {
  const server = structuredClone(input.server);
  const client = createClientState();
  const initial = snapshot(server, client);
  const events: SimEvent[] = [];
  let stepIndex = 0;

  const emit = (
    data: EventData,
    after: Snapshot = snapshot(server, client),
  ) => {
    events.push({
      ...data,
      index: events.length,
      step: stepIndex,
      after,
    } as SimEvent);
  };

  /** Sends one call and handles its reply; returns the follow-up call, if any. */
  const exchange = (call: ClientCall): ClientCall | undefined => {
    const port = portFor(client, call);
    if (port === undefined) {
      emit({
        kind: "client-note",
        text: `The client does not know the port for ${call.service} v${call.version}. Run GETPORT for it first (client policy: no default ports).`,
      });
      return undefined;
    }
    const registration = serviceOnPort(port);
    if (!registration)
      throw new Error(`Client chose port ${port}, where nothing listens`);
    if (!client.connections.includes(port)) {
      // One TCP connection per service port, kept open (client policy).
      client.connections.push(port);
      emit({ kind: "connect", port, service: registration.service });
    }

    const xid = client.nextXid;
    const credential = credentialFor(call, input.client, client);
    client.nextXid += 1;
    const w = new XdrWriter();
    encodeCall(
      w,
      {
        xid,
        program: call.program,
        version: call.version,
        procedure: call.procedure,
        credential,
        verifier: { kind: "none" },
      },
      call.argsType,
      () => call.encodeArgs(w),
    );
    const callWire = encodeRecord(w.finish().bytes);
    client.awaiting = { xid, procedure: call.name };
    const beforeServer = snapshot(server, client);

    const callRecord = receiveRecord(callWire);
    const result = dispatchCall(server, port, callRecord);
    emit(
      {
        kind: "call",
        xid,
        port,
        service: registration.service,
        procedure: call.name,
        label: call.label,
        message: wireMessage(
          callWire,
          result.callFields,
          result.reply ? undefined : result.notes[0],
        ),
      },
      beforeServer,
    );
    emit({
      kind: "process",
      xid: result.xid,
      service: result.service,
      procedure: result.procedure,
      status: result.status,
      ok: result.ok,
      replied: result.reply !== undefined,
      dispatched: result.dispatched,
      touched: result.touched,
      notes: result.notes,
      mappedPort: result.mappedPort,
    });
    if (!result.reply) {
      client.awaiting = undefined;
      emit({
        kind: "client-note",
        text: `No reply to ${hex32(xid)}; the client stops this step (client policy: no retransmission).`,
      });
      return undefined;
    }

    const replyWire = encodeRecord(result.reply);
    const handled = handleReply(call, client, receiveRecord(replyWire), xid);
    client.awaiting = undefined;
    emit({
      kind: "reply",
      xid,
      port,
      service: registration.service,
      procedure: call.name,
      status: handled.status,
      ok: handled.ok,
      outcome: handled.outcome,
      message: wireMessage(replyWire, handled.fields, handled.error),
    });
    return handled.next;
  };

  for (const step of input.script) {
    if (events.length >= MAX_EVENTS) {
      emit({
        kind: "client-note",
        text: `The run stopped after ${MAX_EVENTS} events.`,
      });
      break;
    }
    if (step.op === "server") {
      const description = describeServerEdit(step.edit);
      try {
        applyServerEdit(server, step.edit);
        emit({ kind: "server-edit", description, ok: true });
      } catch (error) {
        if (!(error instanceof FsError)) throw error;
        emit({
          kind: "server-edit",
          description,
          ok: false,
          error: error.message,
        });
      }
    } else {
      const planned = planStep(client, input.client, step);
      if ("skip" in planned) {
        emit({ kind: "client-note", text: planned.skip });
      } else {
        let next: ClientCall | undefined = planned.call;
        while (next && events.length < MAX_EVENTS) next = exchange(next);
      }
    }
    stepIndex += 1;
  }
  return { initial, events };
}

/** The state shown before any event, or after event `position - 1`. */
export function snapshotAt(run: SimulationRun, position: number): Snapshot {
  if (position <= 0) return run.initial;
  return run.events[Math.min(position, run.events.length) - 1]!.after;
}

function snapshot(server: ServerState, client: ClientState): Snapshot {
  return structuredClone({ server, client });
}

/** Removes the record marker the way the receiving side of the connection does (RFC 5531 §11). */
function receiveRecord(wire: Uint8Array): Uint8Array {
  const records = new RecordDecoder().push(wire);
  if (records.length !== 1)
    throw new Error(`Expected one record on the wire, found ${records.length}`);
  return records[0]!;
}

/**
 * Builds the inspector's view of a single-fragment message: the record marker,
 * then the RPC fields moved past it. Every message here is sent as one
 * fragment (client and server policy), so record offsets map directly.
 */
function wireMessage(
  wire: Uint8Array,
  recordFields: readonly XdrField[],
  error?: string,
): WireMessage {
  const view = new DataView(wire.buffer, wire.byteOffset, wire.byteLength);
  const markerField = fragmentHeaderField(
    0,
    decodeFragmentHeader(view.getUint32(0)),
  );
  const rpc: XdrField = {
    name: "rpc_msg",
    type: "rpc_msg",
    offset: RECORD_MARKER_BYTES,
    length: wire.length - RECORD_MARKER_BYTES,
    children: shiftFields(recordFields, RECORD_MARKER_BYTES),
  };
  return { bytes: wire, fields: [markerField, rpc], error };
}

interface HandledReply {
  readonly fields: XdrField[];
  readonly status: string;
  readonly ok: boolean;
  readonly outcome: string;
  readonly next?: ClientCall;
  readonly error?: string;
}

/** The client's side: decode the reply, match its XID, and apply the results. */
function handleReply(
  call: ClientCall,
  client: ClientState,
  record: Uint8Array,
  xid: number,
): HandledReply {
  const r = new XdrReader(record);
  let header: ReplyHeader;
  try {
    header = decodeReplyHeader(r);
    if (header.xid !== xid)
      throw new RpcDecodeError(
        `Reply XID ${hex32(header.xid)} does not match call ${hex32(xid)}`,
      );
  } catch (error) {
    if (!(error instanceof XdrError || error instanceof RpcDecodeError))
      throw error;
    return {
      fields: r.fields(),
      status: "undecodable",
      ok: false,
      outcome: error.message,
      error: error.message,
    };
  }
  const status = describeReply(header.body);
  if (
    header.body.status !== "accepted" ||
    header.body.data.stat !== AcceptStat.SUCCESS
  ) {
    return {
      fields: r.fields(),
      status,
      ok: false,
      outcome: `The call failed at the RPC layer: ${status}.`,
    };
  }
  try {
    const completion = decodeResults(r, call.resultsType, () =>
      call.complete(r, client),
    );
    r.assertEnd("the results");
    return {
      fields: r.fields(),
      status: completion.status,
      ok: completion.ok,
      outcome: completion.outcome,
      next: completion.next,
    };
  } catch (error) {
    if (!(error instanceof XdrError)) throw error;
    return {
      fields: r.fields(),
      status: "undecodable",
      ok: false,
      outcome: error.message,
      error: error.message,
    };
  }
}
