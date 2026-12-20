import type { Clip } from "./sprites";

// One presentation clock keeps the wire and the host's dotted path exclusive.
const WIRE = 900;
const TRANSFER = 450;
const RECEIVE = 240;
const CHECK = 480;
const INBOUND = WIRE + RECEIVE;
const PROCESS = INBOUND + TRANSFER;
const OUTBOUND = PROCESS + CHECK;
const REPLY = OUTBOUND + TRANSFER;
const ARRIVAL = REPLY + WIRE;

export function rpcExchangeAt(ms: number, replied: boolean) {
  const end = replied ? ARRIVAL + 480 : OUTBOUND;
  const time = Math.min(ms, end);
  const returning = replied && time >= OUTBOUND;
  const handoff =
    time >= INBOUND && time < PROCESS
      ? (time - INBOUND) / TRANSFER
      : returning && time < REPLY
        ? (time - OUTBOUND) / TRANSFER
        : undefined;
  const network =
    time < WIRE
      ? { kind: "call" as const, at: time / WIRE }
      : replied && time >= REPLY
        ? { kind: "reply" as const, at: Math.max(0, 1 - (time - REPLY) / WIRE) }
        : undefined;
  function actor(start: number, ...phases: string[]) {
    const clip: Clip | undefined =
      time < start ? undefined : { animation: "exchange", phases };
    return { clip, time: Math.max(0, time - start) };
  }
  return {
    done: time >= end,
    network,
    handoff,
    returning,
    client:
      time >= ARRIVAL ? actor(ARRIVAL, "reply") : actor(0, "request", "wait"),
    server: time >= REPLY ? actor(REPLY, "reply") : actor(WIRE, "receive"),
    processor: actor(PROCESS, "call", "arguments", "check-rpc"),
  };
}
