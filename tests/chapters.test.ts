import { describe, expect, it } from "vitest";
import { cached, type ScriptStep } from "$lib/engine";
import {
  FS_STEPS,
  handleStatus,
  runFs,
  type FsInput,
} from "$lib/chapters/filesystem";
import {
  chapterBySlug,
  NFS_CHAPTERS,
  SERIES,
  seriesBySlug,
} from "$lib/chapters";
import {
  RECORD_STEPS,
  runRecord,
  type RecordInput,
} from "$lib/chapters/record-marking";
import {
  buildCall,
  decodeReply,
  previewCall,
  DEFAULT_RPC_INPUT,
  rootHandleArgs,
  RPC_STEPS,
  runRpc,
  type RpcInput,
} from "$lib/chapters/rpc";
import {
  NFS_STEPS,
  PORTMAP_MOUNT_STEPS,
  runSession,
  type SessionInput,
} from "$lib/chapters/sessions";
import { citationLabel, rfcUrl, type Step } from "$lib/chapters/types";
import { isErrorByte, type ByteError } from "$lib/renderer/byte-error";
import { decodeXdr, runXdr, XDR_STEPS, type XdrInput } from "$lib/chapters/xdr";
import { fromHex, toHex } from "$lib/protocols/xdr";

function step<I, R>(steps: readonly Step<I, R>[], id: string): Step<I, R> {
  const found = steps.find((entry) => entry.id === id);
  if (!found) throw new Error(`No step ${id}`);
  return found;
}

/** Asserts the task is open at the step's start and done after `solve`. */
function solves<I, R>(
  steps: readonly Step<I, R>[],
  id: string,
  run: (input: I) => R,
  solve: (start: I) => I,
) {
  const s = step(steps, id);
  expect(s.task!.check(run(s.start)).done, `${id} starts open`).toBe(false);
  const result = s.task!.check(run(solve(s.start)));
  expect(result.done, `${id}: ${result.detail}`).toBe(true);
  return result;
}

/** Replaces the 4-byte word at `index` of a hex string. */
const withWord = (hex: string, index: number, word: string) =>
  hex.slice(0, index * 8) + word + hex.slice(index * 8 + 8);

describe("chapter list", () => {
  it("numbers chapters in order with unique slugs", () => {
    expect(NFS_CHAPTERS.map((c) => c.number)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(new Set(NFS_CHAPTERS.map((c) => c.slug)).size).toBe(
      NFS_CHAPTERS.length,
    );
    const nfs = seriesBySlug("nfs")!;
    expect(nfs.chapters).toBe(NFS_CHAPTERS);
    expect(NFS_CHAPTERS.every((c) => c.series === "nfs")).toBe(true);
    expect(chapterBySlug(nfs, "rpc")?.title).toBe("ONC RPC");
    expect(chapterBySlug(nfs, "nope")).toBeUndefined();
    expect(seriesBySlug("nope")).toBeUndefined();
    expect(new Set(SERIES.map((s) => s.slug)).size).toBe(SERIES.length);
  });

  it("links citations to rfc-editor.org anchors", () => {
    const section = { rfc: 4506, section: "4.11", title: "String" };
    expect(rfcUrl(section)).toBe(
      "https://www.rfc-editor.org/rfc/rfc4506#section-4.11",
    );
    expect(citationLabel(section)).toBe("RFC 4506 §4.11");
    const appendix = { rfc: 5531, section: "Appendix A", title: "System" };
    expect(rfcUrl(appendix)).toBe(
      "https://www.rfc-editor.org/rfc/rfc5531#appendix-A",
    );
    expect(citationLabel(appendix)).toBe("RFC 5531 Appendix A");
  });

  it("gives every step a unique id and at least one citation", () => {
    for (const steps of [
      XDR_STEPS,
      RPC_STEPS,
      RECORD_STEPS,
      FS_STEPS,
      PORTMAP_MOUNT_STEPS,
      NFS_STEPS,
    ] as readonly (readonly Step<unknown, unknown>[])[]) {
      expect(new Set(steps.map((s) => s.id)).size).toBe(steps.length);
      for (const s of steps) expect(s.cite.length).toBeGreaterThan(0);
    }
  });
});

describe("decoder error highlights", () => {
  function highlighted(message: ByteError & { bytes: Uint8Array }) {
    return Array.from(message.bytes.keys()).filter((offset) =>
      isErrorByte(offset, message),
    );
  }

  it("marks the whole invalid word regardless of the changed byte", () => {
    for (const hex of ["00000009", "01000002"]) {
      expect(highlighted(decodeXdr("enum", fromHex(hex)))).toEqual([
        0, 1, 2, 3,
      ]);
    }
    expect(highlighted(decodeXdr("enum", fromHex("00000002")))).toEqual([]);
    expect(
      highlighted(decodeXdr("optional", fromHex("0000000200000001"))),
    ).toEqual([0, 1, 2, 3]);
    expect(
      highlighted(decodeXdr("array", fromHex("0000001100000001"))),
    ).toEqual([0, 1, 2, 3]);
  });

  it("marks only the nonzero padding byte", () => {
    expect(
      highlighted(decodeXdr("opaque", fromHex("00000001aa00ff00"))),
    ).toEqual([6]);
  });

  it("marks the RPC reply status after the xid and message type", () => {
    const reply = decodeReply(fromHex("123456780000000100000009"), 0, 0);
    expect(highlighted(reply)).toEqual([8, 9, 10, 11]);
  });
});

describe("chapter 1: XDR bench", () => {
  const edit = (start: XdrInput, change: (hex: string) => string) => ({
    ...start,
    hex: change(toHex(runXdr(start).encoded!.bytes)),
  });

  it("encodes with the real writer and decodes the same bytes back", () => {
    const run = runXdr({ kind: "int", value: "-1" });
    expect(toHex(run.encoded!.bytes)).toBe("ffffffff");
    expect(run.decoded?.value).toBe("-1");
    expect(run.edited).toBe(false);
  });

  it("reports values the writer refuses as input errors", () => {
    expect(runXdr({ kind: "int", value: "2147483648" }).inputError).toMatch(
      /signed 32-bit/,
    );
    expect(runXdr({ kind: "enum", value: "9" }).inputError).toMatch(
      /not a declared ftype3/,
    );
    expect(runXdr({ kind: "opaque", value: "abc" }).inputError).toMatch(
      /even number/,
    );
  });

  it("decodes edited bytes and points at the failing byte", () => {
    const run = runXdr({ kind: "string", value: "a", hex: "00000001610001" });
    expect(run.edited).toBe(true);
    expect(run.errorCode).toBe("short-buffer");
  });

  it("checks each task against the model's output", () => {
    solves(XDR_STEPS, "int", runXdr, (s) => ({ ...s, value: "-5" }));
    solves(XDR_STEPS, "hyper", runXdr, (s) => ({
      ...s,
      value: "4294967296",
    }));
    solves(XDR_STEPS, "enum", runXdr, (s) =>
      edit(s, (hex) => withWord(hex, 0, "00000009")),
    );
    const string = solves(XDR_STEPS, "string", runXdr, (s) => ({
      ...s,
      value: "notes",
    }));
    expect(string.detail).toMatch(/5 bytes of data, plus 3 zeros/);
    solves(XDR_STEPS, "utf8", runXdr, (s) => ({ ...s, value: "café" }));
    solves(XDR_STEPS, "padding", runXdr, (s) =>
      edit(s, (hex) => hex.slice(0, -2) + "01"),
    );
    solves(XDR_STEPS, "array", runXdr, (s) =>
      edit(s, (hex) => withWord(hex, 0, "00000009")),
    );
    solves(XDR_STEPS, "optional", runXdr, (s) => ({ ...s, value: "" }));
    solves(XDR_STEPS, "struct", runXdr, (s) => ({
      ...s,
      value: "100003, 3, 6, 2049",
    }));
  });

  it("explains an array count over the limit instead of calling it matched", () => {
    const s = step(XDR_STEPS, "array");
    const result = s.task!.check(
      runXdr(edit(s.start, (hex) => withWord(hex, 0, "ffffffff"))),
    );
    expect(result.done).toBe(false);
    expect(result.detail).toMatch(/limit of 16/);
  });

  it("does not count an edited encoding toward encode-only tasks", () => {
    const s = step(XDR_STEPS, "int");
    expect(
      s.task!.check(runXdr({ kind: "int", value: "1", hex: "ffffffff" })).done,
    ).toBe(false);
  });
});

describe("chapter 2: RPC bench", () => {
  it("previews the encoded header and preserves untyped argument bytes", () => {
    const input = { ...DEFAULT_RPC_INPUT, args: "010203" };
    const preview = previewCall(input);
    expect(preview.bytes.slice(-3)).toEqual(Uint8Array.of(1, 2, 3));
    expect(preview.fields[0]).toMatchObject({
      name: "xid",
      offset: 0,
      length: 4,
    });
    expect(preview.bytes).toEqual(runRpc(input).call?.bytes);
  });
  it("sends the call through the real dispatcher and decodes the reply", () => {
    const run = runRpc(DEFAULT_RPC_INPUT);
    expect(run.dispatch?.procedure).toBe("NULL");
    expect(run.replyStatus).toBe("MSG_ACCEPTED SUCCESS");
    expect(run.reply?.error).toBeUndefined();
    expect(run.replyHeader?.xid).toBe(0x5743_0001);
  });

  it("reports malformed form values", () => {
    expect(runRpc({ ...DEFAULT_RPC_INPUT, xid: "xyz" }).inputError).toMatch(
      /XID/,
    );
    expect(runRpc({ ...DEFAULT_RPC_INPUT, gids: "1,a" }).inputError).toMatch(
      /gid/,
    );
  });

  it("checks each task against the server's reply", () => {
    const solved = (id: string, solve: (s: RpcInput) => RpcInput) =>
      solves(RPC_STEPS, id, runRpc, solve);
    // The first step's task is done by sending the starting call as it is.
    expect(
      step(RPC_STEPS, "call").task!.check(runRpc(DEFAULT_RPC_INPUT)).done,
    ).toBe(true);
    solved("xid", (s) => ({ ...s, xid: "00000042" }));
    solved("version", (s) => ({ ...s, version: "2" }));
    solved("procedure", (s) => ({ ...s, procedure: "16" }));
    solved("arguments", (s) => ({ ...s, args: rootHandleArgs() }));
    solved("garbage", (s) => ({ ...s, args: s.args + "00" }));
    // The routes the objectives suggest work too.
    solved("procedure", (s) => ({ ...s, procedure: "2" }));
    solved("garbage", (s) => ({ ...s, args: s.args.slice(0, -2) }));
    solved("credentials", (s) => ({ ...s, flavor: "none" }));
    solved("rpc-mismatch", (s) => ({
      ...s,
      hex: withWord(toHex(buildCall(s)), 2, "00000003"),
    }));
  });

  it("drops a call whose header does not decode", () => {
    const run = runRpc({ ...DEFAULT_RPC_INPUT, hex: "0000" });
    expect(run.dispatch?.status).toBe("dropped");
    expect(run.reply).toBeUndefined();
  });
});

describe("chapter 3: record marking bench", () => {
  it("frames, segments and reassembles with the real codec", () => {
    const run = runRecord({
      source: "null-call",
      fragment: "10",
      chunk: "3",
    });
    expect(run.fragments).toBe(Math.ceil(run.record.length / 10));
    expect(run.intact).toBe(true);
    expect(run.deliveries.at(-1)?.records).toBe(1);
    expect(run.leftover).toBe(0);
  });

  it("rejects sizes that are not positive whole numbers", () => {
    expect(
      runRecord({ source: "null-call", fragment: "0", chunk: "4" }).inputError,
    ).toMatch(/fragment size/);
  });

  it("checks each task against the receiver's output", () => {
    const solved = (id: string, solve: (s: RecordInput) => RecordInput) =>
      solves(RECORD_STEPS, id, runRecord, solve);
    const marker = solved("marker", (s) => ({ ...s, source: "read-reply" }));
    expect(marker.detail).toMatch(/^One fragment: marker 80/);
    solved("fragments", (s) => ({ ...s, fragment: "32" }));
    solved("segments", (s) => ({ ...s, chunk: "3" }));
    // The values the objectives suggest work too.
    solved("fragments", (s) => ({ ...s, fragment: "40" }));
    solved("segments", (s) => ({ ...s, chunk: "1" }));
    solved("last-bit", (s) => {
      const stream = toHex(runRecord(s).stream!.bytes);
      return { ...s, hex: "0" + stream.slice(1) };
    });
  });
});

describe("chapter 4: file system bench", () => {
  it("takes the server's handle apart and encodes attributes", () => {
    const run = runFs(step(FS_STEPS, "handles").start);
    expect(run.handle?.fields[0]?.children.map((f) => f.name)).toEqual([
      "fsid",
      "fileid",
      "generation",
    ]);
    expect(run.attributes?.bytes.length).toBe(84);
    expect(handleStatus(run.server, run.handle!.bytes)).toBe("valid");
    expect(handleStatus(run.server, fromHex("00"))).toBe("unknown");
  });

  it("reports actions the file system refuses", () => {
    const run = runFs({
      actions: [{ kind: "handle", path: "/missing" }],
      inspect: "/nowhere",
      handle: "",
    });
    expect(run.results[0]?.ok).toBe(false);
    expect(run.attributesError).toBeDefined();
  });

  it("checks each task against the server's state", () => {
    const solved = (id: string, solve: (s: FsInput) => FsInput) =>
      solves(FS_STEPS, id, runFs, solve);
    solved("handles", (s) => ({
      ...s,
      actions: [
        ...s.actions,
        { kind: "handle", path: "/export/docs/notes.txt" },
      ],
    }));
    solved("attributes", (s) => ({
      ...s,
      actions: [
        {
          kind: "edit",
          edit: { kind: "write", path: s.inspect, contents: "changed" },
        },
      ],
    }));
    const deleted: FsInput = {
      ...step(FS_STEPS, "stale").start,
      actions: [
        ...step(FS_STEPS, "stale").start.actions,
        {
          kind: "edit",
          edit: { kind: "delete", path: "/export/docs/notes.txt" },
        },
      ],
    };
    // Deleted alone is stale, but the task wants the fileid reused too.
    expect(step(FS_STEPS, "stale").task!.check(runFs(deleted)).done).toBe(
      false,
    );
    solved("stale", () => ({
      ...deleted,
      actions: [
        ...deleted.actions,
        {
          kind: "edit",
          edit: { kind: "create", path: "/export/new.txt", type: "file" },
        },
      ],
    }));
  });
});

describe("chapters 5 and 6: sessions", () => {
  const add =
    (...steps: ScriptStep[]) =>
    (s: SessionInput): SessionInput => ({
      ...s,
      script: [...s.script, ...steps],
    });

  it("checks Portmapper and MOUNT tasks against the engine's events", () => {
    const solved = (id: string, solve: (s: SessionInput) => SessionInput) =>
      solves(PORTMAP_MOUNT_STEPS, id, runSession, solve);
    solved(
      "getport",
      add({ op: "getport", program: 100003, version: 3, protocol: 6 }),
    );
    solved(
      "unregistered",
      add({ op: "getport", program: 100003, version: 3, protocol: 17 }),
    );
    solved("mnt", add({ op: "mount", path: "/export" }));
    solved("refused", add({ op: "mount", path: "/srv" }));
    solved("refused", add({ op: "mount", path: "/home" }));
  });

  it("checks NFSv3 tasks against the engine's events", () => {
    const solved = (id: string, solve: (s: SessionInput) => SessionInput) =>
      solves(NFS_STEPS, id, runSession, solve);
    const root = cached("/export");
    const readme = cached("/export/docs/readme.txt");
    solved("getattr", add({ op: "getattr", object: root }));
    solved(
      "lookup",
      add(
        { op: "lookup", dir: root, name: "docs" },
        { op: "lookup", dir: cached("/export/docs"), name: "readme.txt" },
      ),
    );
    solved(
      "lookup-errors",
      add(
        { op: "lookup", dir: root, name: "missing" },
        { op: "lookup", dir: readme, name: "x" },
      ),
    );
    solved("read", add({ op: "read-to-eof", file: readme }));
    solved("short-read", (s) => ({
      ...add({ op: "read", file: readme, offset: 0, count: 1024 })(s),
      server: { ...s.server, settings: { ...s.server.settings, maxRead: 512 } },
    }));
    solved(
      "access",
      add({
        op: "read",
        file: cached("/export/private.txt"),
        offset: 0,
        count: 64,
      }),
    );
    solved(
      "stale",
      add(
        {
          op: "server",
          edit: { kind: "delete", path: "/export/docs/readme.txt" },
        },
        {
          op: "server",
          edit: {
            kind: "create",
            path: "/export/docs/readme.txt",
            type: "file",
          },
        },
        { op: "getattr", object: readme },
      ),
    );
  });

  it("accepts the routes the NFSv3 objectives describe", () => {
    const solved = (id: string, solve: (s: SessionInput) => SessionInput) =>
      solves(NFS_STEPS, id, runSession, solve);
    const readme = cached("/export/docs/readme.txt");
    solved("short-read", (s) => ({
      ...add({ op: "read-to-eof", file: readme })(s),
      server: { ...s.server, settings: { ...s.server.settings, maxRead: 100 } },
    }));
    solved(
      "stale",
      add(
        {
          op: "server",
          edit: { kind: "delete", path: "/export/docs/readme.txt" },
        },
        { op: "getattr", object: readme },
      ),
    );
  });

  it("does not count a read that ends at eof as a short read", () => {
    const s = step(NFS_STEPS, "short-read");
    const run = runSession({
      ...s.start,
      script: [
        ...s.start.script,
        {
          op: "read",
          file: cached("/export/docs/readme.txt"),
          offset: 1000,
          count: 1024,
        },
      ],
    });
    expect(s.task!.check(run).done).toBe(false);
  });
});
