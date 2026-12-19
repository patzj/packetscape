import { describe, expect, it } from "vitest";
import {
  AcceptStat,
  AUTH_NONE,
  AuthStat,
  decodeCallHeader,
  decodeFragmentHeader,
  decodeReplyHeader,
  encodeCall,
  encodeRecord,
  encodeReply,
  RecordDecoder,
  RecordMarkingError,
  RejectStat,
  RpcDecodeError,
  type CallHeader,
  type ReplyHeader,
} from "$lib/protocols/rpc";
import { fromHex, toHex, XdrReader, XdrWriter } from "$lib/protocols/xdr";

const AUTH_SYS_BOX = {
  kind: "sys",
  params: { stamp: 0, machineName: "box", uid: 1000, gid: 1000, gids: [] },
} as const;

const getportCall: CallHeader = {
  xid: 1,
  program: 100000,
  version: 2,
  procedure: 3,
  credential: AUTH_NONE,
  verifier: AUTH_NONE,
};

// rpc_msg CALL header: xid, mtype, rpcvers, prog, vers, proc, then cred and verf.
const GETPORT_HEADER_HEX =
  "00000001" +
  "00000000" +
  "00000002" +
  "000186a0" +
  "00000002" +
  "00000003" +
  "0000000000000000" +
  "0000000000000000";
// authsys_parms: stamp 0, "box" + 1 pad byte, uid 1000, gid 1000, no gids (24 bytes).
const AUTH_SYS_BOX_HEX =
  "00000001" +
  "00000018" +
  "00000000" +
  "00000003626f7800" +
  "000003e8" +
  "000003e8" +
  "00000000";

function encodeCallBytes(
  call: CallHeader,
  args: (w: XdrWriter) => void = () => {},
) {
  const w = new XdrWriter();
  encodeCall(w, call, "args", () => args(w));
  return w.finish();
}

function encodeReplyBytes(
  reply: ReplyHeader,
  results?: (w: XdrWriter) => void,
) {
  const w = new XdrWriter();
  encodeReply(
    w,
    reply,
    results && { type: "results", encode: () => results(w) },
  );
  return w.finish();
}

describe("RPC call messages (RFC 5531 §9)", () => {
  it("encodes a call header with AUTH_NONE credentials", () => {
    const { bytes } = encodeCallBytes(getportCall, (w) =>
      w.uint32("prog", 100005),
    );
    expect(toHex(bytes)).toBe(GETPORT_HEADER_HEX + "000186a5");
  });

  it("encodes AUTH_SYS credentials as nested XDR in the opaque body (RFC 5531 Appendix A)", () => {
    const { bytes, fields } = encodeCallBytes({
      ...getportCall,
      credential: AUTH_SYS_BOX,
    });
    expect(toHex(bytes)).toBe(
      "00000001" +
        "00000000" +
        "00000002" +
        "000186a0" +
        "00000002" +
        "00000003" +
        AUTH_SYS_BOX_HEX +
        "0000000000000000",
    );
    const cbody = fields.find((f) => f.name === "cbody");
    const cred = cbody?.children.find((f) => f.name === "cred");
    const body = cred?.children.find((f) => f.name === "body");
    const parms = body?.children.find((f) => f.name === "body");
    expect(parms?.children.map((f) => f.name)).toEqual([
      "stamp",
      "machinename",
      "uid",
      "gid",
      "gids",
    ]);
  });

  it("round-trips the call header and leaves the reader at the arguments", () => {
    const call = { ...getportCall, xid: 0xdeadbeef, credential: AUTH_SYS_BOX };
    const { bytes, fields } = encodeCallBytes(call, (w) => w.uint32("prog", 7));
    const r = new XdrReader(bytes);
    expect(decodeCallHeader(r)).toEqual({ kind: "call", header: call });
    expect(r.uint32("prog")).toBe(7);
    expect(r.remaining).toBe(0);
    expect(fields.length).toBe(4);
  });

  it("reports an RPC version mismatch instead of decoding the rest", () => {
    const bytes = fromHex("0000002a" + "00000000" + "00000003" + "ffff");
    expect(decodeCallHeader(new XdrReader(bytes))).toEqual({
      kind: "rpc-mismatch",
      xid: 42,
      rpcVersion: 3,
    });
  });

  it("reports a malformed AUTH_SYS body as a bad credential, keeping the xid", () => {
    // The credential declares 8 bytes, too short for authsys_parms.
    const bytes = fromHex(
      "00000009" +
        "00000000" +
        "00000002" +
        "000186a3" +
        "00000003" +
        "00000001" +
        "00000001" +
        "00000008" +
        "0000000000000000",
    );
    const decoded = decodeCallHeader(new XdrReader(bytes));
    expect(decoded).toMatchObject({ kind: "bad-credential", xid: 9 });
  });

  it("rejects a reply where a call is expected, and short headers", () => {
    expect(() =>
      decodeCallHeader(new XdrReader(fromHex("00000001" + "00000001"))),
    ).toThrow(RpcDecodeError);
    expect(() =>
      decodeCallHeader(new XdrReader(fromHex("00000001" + "000000"))),
    ).toThrow(/short|needs/);
    expect(() =>
      decodeCallHeader(new XdrReader(fromHex("00000001" + "00000002"))),
    ).toThrow(/not a declared/);
  });
});

describe("RPC reply messages (RFC 5531 §9)", () => {
  it("encodes an accepted SUCCESS reply followed by results", () => {
    const reply: ReplyHeader = {
      xid: 1,
      body: {
        status: "accepted",
        verifier: AUTH_NONE,
        data: { stat: AcceptStat.SUCCESS },
      },
    };
    const { bytes } = encodeReplyBytes(reply, (w) => w.uint32("port", 20048));
    expect(toHex(bytes)).toBe(
      "00000001" +
        "00000001" +
        "00000000" +
        "0000000000000000" +
        "00000000" +
        "00004e50",
    );
    const r = new XdrReader(bytes);
    expect(decodeReplyHeader(r)).toEqual(reply);
    expect(r.uint32("port")).toBe(20048);
  });

  it("encodes PROG_MISMATCH with the supported version range", () => {
    const reply: ReplyHeader = {
      xid: 2,
      body: {
        status: "accepted",
        verifier: AUTH_NONE,
        data: { stat: AcceptStat.PROG_MISMATCH, mismatch: { low: 3, high: 3 } },
      },
    };
    const { bytes } = encodeReplyBytes(reply);
    expect(toHex(bytes)).toBe(
      "00000002" +
        "00000001" +
        "00000000" +
        "0000000000000000" +
        "00000002" +
        "0000000300000003",
    );
    expect(decodeReplyHeader(new XdrReader(bytes))).toEqual(reply);
  });

  it("encodes denied replies for RPC_MISMATCH and AUTH_ERROR", () => {
    const tooWeak: ReplyHeader = {
      xid: 3,
      body: {
        status: "denied",
        data: { stat: RejectStat.AUTH_ERROR, authStat: AuthStat.AUTH_TOOWEAK },
      },
    };
    const { bytes } = encodeReplyBytes(tooWeak);
    expect(toHex(bytes)).toBe(
      "00000003" + "00000001" + "00000001" + "00000001" + "00000005",
    );
    expect(decodeReplyHeader(new XdrReader(bytes))).toEqual(tooWeak);

    const mismatch: ReplyHeader = {
      xid: 4,
      body: {
        status: "denied",
        data: { stat: RejectStat.RPC_MISMATCH, mismatch: { low: 2, high: 2 } },
      },
    };
    expect(
      decodeReplyHeader(new XdrReader(encodeReplyBytes(mismatch).bytes)),
    ).toEqual(mismatch);
  });

  it("refuses results on anything but an accepted SUCCESS", () => {
    const reply: ReplyHeader = {
      xid: 5,
      body: {
        status: "accepted",
        verifier: AUTH_NONE,
        data: { stat: AcceptStat.GARBAGE_ARGS },
      },
    };
    expect(() => encodeReplyBytes(reply, (w) => w.uint32("x", 1))).toThrow(
      TypeError,
    );
  });

  it("rejects undeclared reply_stat and accept_stat values", () => {
    expect(() =>
      decodeReplyHeader(
        new XdrReader(fromHex("00000001" + "00000001" + "00000002")),
      ),
    ).toThrow(/reply_stat/);
    expect(() =>
      decodeReplyHeader(
        new XdrReader(
          fromHex(
            "00000001" +
              "00000001" +
              "00000000" +
              "0000000000000000" +
              "00000009",
          ),
        ),
      ),
    ).toThrow(/accept_stat/);
  });
});

describe("record marking (RFC 5531 §11)", () => {
  it("prefixes a single fragment with the last-fragment bit and its length", () => {
    expect(toHex(encodeRecord(fromHex("0102030405")))).toBe(
      "80000005" + "0102030405",
    );
    expect(toHex(encodeRecord(new Uint8Array(0)))).toBe("80000000");
  });

  it("splits records into fragments and only marks the final one as last", () => {
    expect(toHex(encodeRecord(fromHex("0102030405"), 2))).toBe(
      "00000002" + "0102" + "00000002" + "0304" + "80000001" + "05",
    );
    expect(decodeFragmentHeader(0x80000010)).toEqual({
      last: true,
      length: 16,
    });
    expect(decodeFragmentHeader(0x00000010)).toEqual({
      last: false,
      length: 16,
    });
  });

  it("reassembles records from fragments that arrive in arbitrary chunks", () => {
    const first = fromHex("0a0b0c0d0e");
    const second = fromHex("ff");
    const stream = new Uint8Array([
      ...encodeRecord(first, 2),
      ...encodeRecord(second),
    ]);
    for (let chunkSize = 1; chunkSize <= stream.length; chunkSize++) {
      const decoder = new RecordDecoder();
      const records: Uint8Array[] = [];
      for (let i = 0; i < stream.length; i += chunkSize) {
        records.push(...decoder.push(stream.subarray(i, i + chunkSize)));
      }
      expect(records.map(toHex)).toEqual(["0a0b0c0d0e", "ff"]);
      expect(decoder.bufferedBytes).toBe(0);
    }
  });

  it("keeps an incomplete record buffered", () => {
    const decoder = new RecordDecoder();
    expect(decoder.push(fromHex("80000008" + "0102"))).toEqual([]);
    expect(decoder.bufferedBytes).toBe(6);
  });

  it("rejects records over the receiver's limit before buffering them", () => {
    const decoder = new RecordDecoder(16);
    expect(() => decoder.push(fromHex("80000011"))).toThrow(RecordMarkingError);
    expect(() => encodeRecord(new Uint8Array(1), 0)).toThrow(
      RecordMarkingError,
    );
  });
});
