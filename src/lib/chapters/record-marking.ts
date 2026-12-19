import { createDefaultServer } from "$lib/engine/setup";
import { resolvePath } from "$lib/engine/server/filesystem";
import { handleFor } from "$lib/engine/server/state";
import { encodeReadArgs, Nfs3Proc } from "$lib/protocols/nfs3";
import {
  decodeFragmentHeader,
  encodeRecord,
  fragmentHeaderField,
  RECORD_MARKER_BYTES,
  RecordDecoder,
  RecordMarkingError,
} from "$lib/protocols/rpc";
import {
  fromHex,
  previewBytes,
  toHex,
  XdrWriter,
  type XdrField,
} from "$lib/protocols/xdr";
import { buildCall, DEFAULT_RPC_INPUT, rootHandleArgs, runRpc } from "./rpc";
import type { Step } from "./types";
import type { XdrBytes } from "./xdr";

// Chapter 3's bench: frame one RPC message for TCP with the real record
// marking encoder, cut the stream into TCP segments, and feed them to the
// real reassembler one by one.

export type RecordSource = "null-call" | "getattr-reply" | "read-reply";

export interface RecordInput {
  readonly source: RecordSource;
  /** Largest fragment the sender writes, in bytes. */
  readonly fragment: string;
  /** Size of each TCP segment the stream arrives in. */
  readonly chunk: string;
  /** Hex the learner typed over the stream, delivered instead of it. */
  readonly hex?: string;
}

/** One push of a TCP segment into the receiver's buffer. */
export interface Delivery {
  readonly from: number;
  readonly to: number;
  /** Bytes the receiver holds after this segment, not yet a whole record. */
  readonly buffered: number;
  /** Records completed by this segment. */
  readonly records: number;
}

export interface RecordRun {
  readonly input: RecordInput;
  readonly inputError?: string;
  /** The RPC message being framed. */
  readonly record: Uint8Array;
  /** The bytes on the TCP stream, with each fragment's fields. */
  readonly stream?: XdrBytes;
  readonly fragments: number;
  readonly deliveries: readonly Delivery[];
  /** Records the receiver reassembled. */
  readonly received: readonly Uint8Array[];
  /** True when exactly one record came out and it matches the message. */
  readonly intact: boolean;
  /** Bytes left in the receiver's buffer at the end. */
  readonly leftover: number;
  readonly receiverError?: string;
  readonly edited: boolean;
}

export const RECORD_SOURCES: readonly { value: RecordSource; label: string }[] =
  [
    { value: "null-call", label: "NULL call (client to server)" },
    { value: "getattr-reply", label: "GETATTR reply (server to client)" },
    { value: "read-reply", label: "READ reply of readme.txt" },
  ];

function readArgsHex(): string {
  const server = createDefaultServer();
  const file = resolvePath(server.fs, "/export/docs/readme.txt");
  const w = new XdrWriter();
  encodeReadArgs(w, { file: handleFor(server, file), offset: 0n, count: 4096 });
  return toHex(w.finish().bytes);
}

/** The RPC message to frame, built and answered by the real codecs and server. */
export function recordFor(source: RecordSource): Uint8Array {
  switch (source) {
    case "null-call":
      return buildCall(DEFAULT_RPC_INPUT);
    case "getattr-reply":
      return runRpc({
        ...DEFAULT_RPC_INPUT,
        procedure: String(Nfs3Proc.GETATTR),
        args: rootHandleArgs(),
      }).dispatch!.reply!;
    case "read-reply":
      return runRpc({
        ...DEFAULT_RPC_INPUT,
        procedure: String(Nfs3Proc.READ),
        args: readArgsHex(),
      }).dispatch!.reply!;
  }
}

/** Fields for a record-marked stream, read marker by marker. */
export function streamFields(stream: Uint8Array): XdrField[] {
  const view = new DataView(
    stream.buffer,
    stream.byteOffset,
    stream.byteLength,
  );
  const fields: XdrField[] = [];
  let offset = 0;
  let index = 1;
  while (offset + RECORD_MARKER_BYTES <= stream.length) {
    const header = decodeFragmentHeader(view.getUint32(offset));
    const dataOffset = offset + RECORD_MARKER_BYTES;
    const length = Math.min(header.length, stream.length - dataOffset);
    const children: XdrField[] = [fragmentHeaderField(offset, header)];
    if (length > 0) {
      children.push({
        name: "fragment data",
        type: "bytes",
        offset: dataOffset,
        length,
        value:
          length < header.length
            ? `${length} of ${header.length} bytes arrived`
            : previewBytes(stream.subarray(dataOffset, dataOffset + length)),
        children: [],
      });
    }
    fields.push({
      name: `fragment ${index++}`,
      type: header.last ? "last fragment" : "fragment",
      offset,
      length: RECORD_MARKER_BYTES + length,
      value: `${header.length} bytes`,
      children,
    });
    offset = dataOffset + length;
  }
  return fields;
}

function positive(text: string, label: string): number {
  const value = Number(text.trim());
  if (!/^\d+$/.test(text.trim()) || value < 1 || value > 0x7fff_ffff)
    throw new Error(`${label} must be a whole number of at least 1`);
  return value;
}

const sameBytes = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((byte, i) => byte === b[i]);

export function runRecord(input: RecordInput): RecordRun {
  const record = recordFor(input.source);
  const empty = {
    input,
    record,
    fragments: 0,
    deliveries: [],
    received: [],
    intact: false,
    leftover: 0,
  };
  let fragment: number;
  let chunk: number;
  let stream: Uint8Array;
  let edited = false;
  try {
    fragment = positive(input.fragment, "The fragment size");
    chunk = positive(input.chunk, "The segment size");
    stream = encodeRecord(record, fragment);
    if (input.hex !== undefined) {
      const typed = fromHex(input.hex);
      edited = !sameBytes(typed, stream);
      stream = typed;
    }
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    return { ...empty, inputError: error.message, edited: true };
  }

  const fields = streamFields(stream);
  const decoder = new RecordDecoder();
  const deliveries: Delivery[] = [];
  const received: Uint8Array[] = [];
  let receiverError: string | undefined;
  for (let from = 0; from < stream.length; from += chunk) {
    const to = Math.min(from + chunk, stream.length);
    try {
      const records = decoder.push(stream.subarray(from, to));
      received.push(...records);
      deliveries.push({
        from,
        to,
        buffered: decoder.bufferedBytes,
        records: records.length,
      });
    } catch (error) {
      if (!(error instanceof RecordMarkingError)) throw error;
      receiverError = error.message;
      break;
    }
  }
  return {
    input,
    record,
    stream: { bytes: stream, fields },
    fragments: fields.length,
    deliveries,
    received,
    intact: received.length === 1 && sameBytes(received[0]!, record),
    leftover: receiverError ? 0 : decoder.bufferedBytes,
    receiverError,
    edited,
  };
}

const ok = (detail: string) => ({ done: true, detail });
const notYet = (detail: string) => ({ done: false, detail });

const RFC5531 = 5531;
const MARKING = {
  rfc: RFC5531,
  section: "11",
  title: "Record Marking Standard",
};

export const RECORD_STEPS: readonly Step<RecordInput, RecordRun>[] = [
  {
    id: "marker",
    title: "One record, one marker",
    text: [
      "TCP delivers a stream of bytes, not messages. To find where one RPC message ends, each one is sent as a record. A record is one or more fragments, and each fragment starts with a four-byte marker.",
      "The marker's top bit says whether this is the last fragment. The other 31 bits are the fragment's length.",
      "The record itself is an RPC message from chapter 2, unchanged.",
    ],
    cite: [MARKING],
    start: { source: "null-call", fragment: "65536", chunk: "1460" },
    task: {
      goal: "Choose the READ reply as the message to send, and read its marker: the first four bytes.",
      check: (run) =>
        run.input.source === "read-reply" && run.intact && run.fragments === 1
          ? ok(
              `One fragment: marker ${toHex(run.stream!.bytes.subarray(0, 4))}, last bit set, ${run.record.length} bytes.`,
            )
          : notYet("Choose the READ reply, in one fragment."),
    },
  },
  {
    id: "fragments",
    title: "Many fragments, one record",
    text: [
      "A sender may split a record into several fragments. Only the final one has the last-fragment bit set. The receiver joins the fragments' data in order.",
      "Fragment sizes are the sender's choice and carry no meaning. Split points need not fall on XDR boundaries.",
    ],
    cite: [MARKING],
    start: { source: "getattr-reply", fragment: "65536", chunk: "1460" },
    task: {
      goal: "Lower the largest fragment, to 40 say, so the GETATTR reply goes out in 3 or more fragments.",
      check: (run) =>
        run.fragments >= 3 && run.intact
          ? ok(
              `${run.fragments} fragments, ${run.fragments * RECORD_MARKER_BYTES} bytes of markers, one record of ${run.record.length} bytes.`,
            )
          : notYet(
              `${run.fragments} fragment${run.fragments === 1 ? "" : "s"}, ${run.intact ? "received whole" : "not received whole"}.`,
            ),
    },
  },
  {
    id: "segments",
    title: "TCP cuts anywhere",
    text: [
      "TCP segments do not line up with fragments. A segment may hold half a marker, or the end of one fragment and the start of the next.",
      "The receiver buffers bytes until it has a whole marker, then a whole fragment. The buffer below shows what it holds after each segment.",
    ],
    cite: [MARKING],
    start: { source: "null-call", fragment: "16", chunk: "1460" },
    task: {
      goal: "Set the TCP segment size below 4 bytes, the size of a marker, such as 1.",
      check: (run) => {
        const chunk = Number(run.input.chunk);
        return chunk < RECORD_MARKER_BYTES && run.intact
          ? ok(
              `${run.deliveries.length} segments of ${chunk} byte${chunk === 1 ? "" : "s"}; the record completed on the last one.`,
            )
          : notYet(
              chunk < RECORD_MARKER_BYTES
                ? "The record did not arrive whole."
                : `Segments are ${chunk} bytes.`,
            );
      },
    },
  },
  {
    id: "last-bit",
    title: "A record that never ends",
    text: [
      "The receiver hands a record to RPC only after a fragment with the last bit set. Without that bit it waits for more fragments, however long that takes.",
      "Edit the stream's bytes so that no fragment is marked last.",
    ],
    cite: [MARKING],
    start: { source: "null-call", fragment: "65536", chunk: "1460" },
    task: {
      goal: "In the stream's bytes, change the first two digits from 80 to 00 to clear the last-fragment bit.",
      check: (run) =>
        run.edited &&
        run.received.length === 0 &&
        run.leftover > 0 &&
        !run.receiverError
          ? ok(
              `No record out; ${run.leftover} bytes wait in the buffer for a last fragment.`,
            )
          : notYet(
              run.received.length > 0
                ? "The receiver still completes a record."
                : "The stream does not decode as waiting fragments.",
            ),
    },
  },
];
