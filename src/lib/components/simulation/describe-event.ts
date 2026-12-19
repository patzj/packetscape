import type { SimEvent } from "$lib/engine";
import { hex32 } from "$lib/protocols/xdr";

/** Sprite names of the procedure icons the sprite set provides. */
const PROCEDURE_ICONS: Readonly<Record<string, string>> = {
  GETATTR: "GETATTR",
  LOOKUP: "LOOKUP",
  READ: "READ",
};

export function procedureIcon(procedure: string): string | undefined {
  return PROCEDURE_ICONS[procedure];
}

/** One-line summary for timelines and labels. */
export function summarizeEvent(event: SimEvent): string {
  switch (event.kind) {
    case "connect":
      return `TCP connect to port ${event.port} (${event.service})`;
    case "call":
      return `${event.procedure} call · ${event.label}`;
    case "process":
      return `${event.service} ${event.procedure} → ${event.status}`;
    case "reply":
      return `${event.procedure} reply · ${event.status}`;
    case "server-edit":
      return event.ok ? event.description : `${event.description} (failed)`;
    case "client-note":
      return event.text;
  }
}

/** A sentence describing the event, for the scene caption. */
export function narrateEvent(event: SimEvent): string {
  switch (event.kind) {
    case "connect":
      return `The client opens a TCP connection to port ${event.port}, where ${event.service} listens.`;
    case "call":
      return `The client sends ${event.service} ${event.procedure} with xid ${hex32(event.xid)} to port ${event.port}: ${event.message.bytes.length} bytes including the 4-byte record marker.`;
    case "process":
      return `The server decodes the call and runs ${event.service} ${event.procedure}: ${event.status}. ${event.notes.join(" ")}`;
    case "reply":
      return `The reply to ${hex32(event.xid)} returns ${event.message.bytes.length} bytes: ${event.status}. ${event.outcome}`;
    case "server-edit":
      return event.ok
        ? `On the server: ${event.description}.`
        : `On the server: ${event.description} failed: ${event.error ?? "unknown error"}.`;
    case "client-note":
      return event.text;
  }
}

export function eventOk(event: SimEvent): boolean | undefined {
  switch (event.kind) {
    case "process":
    case "reply":
    case "server-edit":
      return event.ok;
    case "client-note":
      return false;
    default:
      return undefined;
  }
}
