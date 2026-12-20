import type { XdrField } from "$lib/protocols/xdr";
import type { ClientState } from "./client";
import type { Touch } from "./server/services";
import type { ServerState, ServiceName } from "./server/state";

/** Bytes as they crossed the TCP connection, with the receiver's decode of them. */
export interface WireMessage {
  readonly bytes: Uint8Array;
  /** Field tree with offsets into `bytes`, starting with the record marker. */
  readonly fields: readonly XdrField[];
  /** Set when the receiver could not decode the whole message. */
  readonly error?: string;
}

export interface Snapshot {
  readonly server: ServerState;
  readonly client: ClientState;
}

interface EventBase {
  readonly index: number;
  /** Index of the script step that produced the event. */
  readonly step: number;
  /** Simulation state after the event. Never mutated once recorded. */
  readonly after: Snapshot;
}

export interface ConnectEvent extends EventBase {
  readonly kind: "connect";
  readonly port: number;
  readonly service: ServiceName;
}

export interface CallEvent extends EventBase {
  readonly kind: "call";
  readonly xid: number;
  readonly port: number;
  readonly service: ServiceName;
  readonly procedure: string;
  readonly label: string;
  readonly message: WireMessage;
}

export interface ProcessEvent extends EventBase {
  readonly kind: "process";
  readonly xid?: number;
  readonly service: ServiceName;
  readonly procedure: string;
  readonly status: string;
  readonly ok: boolean;
  readonly replied: boolean;
  /** The call reached the service's procedure; false when the RPC layer
      dropped or refused it first. */
  readonly dispatched: boolean;
  readonly touched: readonly Touch[];
  readonly notes: readonly string[];
  /** Port a GETPORT resolved to, when it found a registration. */
  readonly mappedPort?: number;
}

export interface ReplyEvent extends EventBase {
  readonly kind: "reply";
  readonly xid: number;
  readonly port: number;
  readonly service: ServiceName;
  readonly procedure: string;
  readonly status: string;
  readonly ok: boolean;
  readonly outcome: string;
  readonly message: WireMessage;
}

export interface ServerEditEvent extends EventBase {
  readonly kind: "server-edit";
  readonly description: string;
  readonly ok: boolean;
  readonly error?: string;
}

export interface ClientNoteEvent extends EventBase {
  readonly kind: "client-note";
  readonly text: string;
}

export type SimEvent =
  | ConnectEvent
  | CallEvent
  | ProcessEvent
  | ReplyEvent
  | ServerEditEvent
  | ClientNoteEvent;

export type MessageEvent = CallEvent | ReplyEvent;

export function isMessageEvent(event: SimEvent): event is MessageEvent {
  return event.kind === "call" || event.kind === "reply";
}
