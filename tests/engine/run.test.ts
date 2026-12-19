import { describe, expect, it } from "vitest";
import {
  advance,
  cached,
  createDefaultServer,
  DEFAULT_CLIENT_SETTINGS,
  INITIAL_PLAYBACK,
  PRESETS,
  play,
  runSimulation,
  snapshotAt,
  stepBack,
  stepForward,
  type ClientSettings,
  type ScriptStep,
  type SimEvent,
} from "$lib/engine";
import {
  applyServerEdit,
  resolvePath,
  type ServerState,
} from "$lib/engine/server";

const preset = (id: string) => PRESETS.find((p) => p.id === id)!.script;

function run(
  script: readonly ScriptStep[],
  options: { server?: ServerState; client?: Partial<ClientSettings> } = {},
) {
  return runSimulation({
    server: options.server ?? createDefaultServer(),
    client: { ...DEFAULT_CLIENT_SETTINGS, ...options.client },
    script,
  });
}

/** Compact trace of calls and replies: "MNT call", "MNT MNT3_OK", ... */
function trace(events: readonly SimEvent[]): string[] {
  return events.flatMap((event) => {
    if (event.kind === "call") return [`${event.procedure} call`];
    if (event.kind === "reply") return [`${event.procedure} ${event.status}`];
    if (event.kind === "client-note") return ["note"];
    if (event.kind === "server-edit")
      return [`edit ${event.ok ? "ok" : "failed"}`];
    return [];
  });
}

function withMaxRead(maxRead: number): ServerState {
  const server = createDefaultServer();
  return { ...server, settings: { ...server.settings, maxRead } };
}

describe("runSimulation", () => {
  it("runs the default scenario end to end over real bytes", () => {
    const { events } = run(preset("mount-and-read"));
    expect(trace(events)).toEqual([
      "GETPORT call",
      "GETPORT port 20048",
      "MNT call",
      "MNT MNT3_OK",
      "GETPORT call",
      "GETPORT port 2049",
      "LOOKUP call",
      "LOOKUP NFS3_OK",
      "LOOKUP call",
      "LOOKUP NFS3_OK",
      "GETATTR call",
      "GETATTR NFS3_OK",
      "READ call",
      "READ NFS3_OK",
    ]);
    expect(
      events
        .filter((e) => e.kind === "connect")
        .map((e) => e.kind === "connect" && e.port),
    ).toEqual([111, 20048, 2049]);
    const last = events.at(-1)!;
    const readme = createDefaultServer().fs;
    const node = resolvePath(readme, "/export/docs/readme.txt");
    expect(last.after.client.reads[0]).toMatchObject({
      key: "/export/docs/readme.txt",
      eof: true,
    });
    expect(
      node.type === "file" && Array.from(last.after.client.reads[0]!.data),
    ).toEqual(node.type === "file" && Array.from(node.data));
  });

  it("frames each message with a record marker and keeps the receiver's field tree", () => {
    const { events } = run(preset("mount-and-read"));
    for (const event of events) {
      if (event.kind !== "call" && event.kind !== "reply") continue;
      const { bytes, fields } = event.message;
      const marker = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0);
      expect(marker).toBe((0x8000_0000 | (bytes.length - 4)) >>> 0);
      expect(fields.map((f) => f.name)).toEqual(["record marker", "rpc_msg"]);
      const rpc = fields[1]!;
      expect(rpc.offset + rpc.length).toBe(bytes.length);
      expect(rpc.children[0]).toMatchObject({
        name: "xid",
        offset: 4,
        length: 4,
      });
      expect(rpc.children.at(-1)?.name).toBe(
        event.kind === "call" ? "arguments" : "results",
      );
    }
  });

  it("issues short reads when the server's maximum is below the request", () => {
    const { events } = run(preset("mount-and-read"), {
      server: withMaxRead(512),
    });
    const reads = events.filter(
      (e) => e.kind === "reply" && e.procedure === "READ",
    );
    const node = resolvePath(
      createDefaultServer().fs,
      "/export/docs/readme.txt",
    );
    const size = node.type === "file" ? node.data.length : 0;
    expect(reads.length).toBe(Math.ceil(size / 512));
    const processed = events.filter(
      (e) => e.kind === "process" && e.procedure === "READ",
    );
    expect(
      processed[0]?.kind === "process" && processed[0].notes.join(" "),
    ).toMatch(/server caps READ at 512/);
    expect(events.at(-1)!.after.client.reads[0]?.data.length).toBe(size);
  });

  it("changes the outcome when the starting file system changes", () => {
    const server = createDefaultServer();
    applyServerEdit(server, {
      kind: "delete",
      path: "/export/docs/readme.txt",
    });
    const { events } = run(preset("mount-and-read"), { server });
    expect(trace(events).slice(-4)).toEqual([
      "LOOKUP call",
      "LOOKUP NFS3ERR_NOENT",
      "note",
      "note",
    ]);
  });

  it("detects a stale handle after the server recreates a file", () => {
    const { events } = run(preset("stale-handle"));
    expect(trace(events).slice(-8)).toEqual([
      "edit ok",
      "edit ok",
      "GETATTR call",
      "GETATTR NFS3ERR_STALE",
      "LOOKUP call",
      "LOOKUP NFS3_OK",
      "READ call",
      "READ NFS3_OK",
    ]);
    const staleReply = events.find(
      (e) => e.kind === "reply" && e.status === "NFS3ERR_STALE",
    )!;
    expect(staleReply.after.client.handles.map((h) => h.key)).not.toContain(
      "/export/docs/readme.txt",
    );
    const text = new TextDecoder().decode(
      events.at(-1)!.after.client.reads[0]!.data,
    );
    expect(text).toBe("Recreated by the server.\n");
  });

  it("produces the error statuses from state", () => {
    const statuses = trace(run(preset("error-paths")).events).filter(
      (line) => !line.endsWith("call"),
    );
    expect(statuses).toEqual([
      "GETPORT port 20048",
      "MNT MNT3ERR_ACCES",
      "MNT MNT3ERR_NOENT",
      "MNT MNT3_OK",
      "GETPORT port 0",
      "GETPORT port 2049",
      "LOOKUP NFS3ERR_NOENT",
      "LOOKUP NFS3_OK",
      "LOOKUP NFS3ERR_NOTDIR",
      "READ NFS3ERR_ACCES",
    ]);
  });

  it("reflects client settings: identity and credential flavor", () => {
    const asRoot = run(preset("error-paths"), { client: { uid: 0, gid: 0 } });
    expect(trace(asRoot.events).at(-1)).toBe("READ NFS3_OK");
    const anonymous = run(preset("mount-and-read"), {
      client: { flavor: "AUTH_NONE" },
    });
    expect(trace(anonymous.events)).toContain(
      "MNT MSG_DENIED AUTH_ERROR AUTH_TOOWEAK",
    );
  });

  it("explains steps the client cannot send", () => {
    const { events } = run([
      { op: "lookup", dir: cached("/export"), name: "docs" },
      { op: "mount", path: "/export" },
    ]);
    expect(events.map((e) => e.kind)).toEqual(["client-note", "client-note"]);
    expect(events[1]?.kind === "client-note" && events[1].text).toMatch(
      /GETPORT/,
    );
  });

  it("sends literal handles, including ones the server rejects", () => {
    const { events } = run([
      ...preset("mount-and-read").slice(0, 3),
      { op: "getattr", object: { kind: "hex", hex: "00010203" } },
      { op: "getattr", object: { kind: "hex", hex: "zz" } },
    ]);
    expect(trace(events).slice(-3)).toEqual([
      "GETATTR call",
      "GETATTR NFS3ERR_BADHANDLE",
      "note",
    ]);
  });

  it("applies script edits and reports ones that fail", () => {
    const { events } = run([
      { op: "server", edit: { kind: "delete", path: "/nope" } },
    ]);
    expect(events[0]).toMatchObject({
      kind: "server-edit",
      ok: false,
      error: "/nope does not exist",
    });
  });
});

describe("determinism and stepping back", () => {
  it("produces identical events for identical input", () => {
    const first = run(preset("stale-handle"), { server: withMaxRead(300) });
    const second = run(preset("stale-handle"), { server: withMaxRead(300) });
    expect(second).toEqual(first);
  });

  it("does not let later events change earlier snapshots", () => {
    const result = run(preset("mount-and-read"));
    const afterMount =
      result.events.findIndex(
        (e) => e.kind === "reply" && e.procedure === "MNT",
      ) + 1;
    const copy = structuredClone(snapshotAt(result, afterMount));
    expect(copy.server.issued.map((h) => h.path)).toEqual(["/export"]);
    expect(snapshotAt(result, result.events.length).server.issued.length).toBe(
      3,
    );
    expect(snapshotAt(result, afterMount)).toEqual(copy);
    expect(snapshotAt(result, 0).server.issued).toEqual([]);
  });

  it("restores the exact earlier state when stepping back", () => {
    const result = run(preset("stale-handle"));
    const length = result.events.length;
    let playback = INITIAL_PLAYBACK;
    const seen = [];
    for (let i = 0; i <= length; i++) {
      seen.push(structuredClone(snapshotAt(result, playback.position)));
      playback = stepForward(playback, length);
    }
    expect(playback.position).toBe(length);
    for (let i = length; i >= 0; i--) {
      expect(snapshotAt(result, playback.position)).toEqual(seen[i]);
      playback = stepBack(playback);
    }
  });
});

describe("playback", () => {
  const { events } = run(preset("mount-and-read"));

  it("advances by elapsed time and speed without skipping events", () => {
    let playback = play(INITIAL_PLAYBACK, events.length);
    playback = advance(playback, events, 300);
    expect(playback).toMatchObject({ position: 0, playing: true });
    expect(playback.progress).toBeCloseTo(0.5);
    playback = advance({ ...playback, speed: 2 }, events, 150);
    expect(playback).toMatchObject({ position: 1, progress: 0 });
  });

  it("stops at the end and replays from the start", () => {
    const ended = advance(play(INITIAL_PLAYBACK, events.length), events, 1e9);
    expect(ended).toMatchObject({ position: events.length, playing: false });
    expect(play(ended, events.length)).toMatchObject({
      position: 0,
      playing: true,
    });
  });

  it("steps back to the start of an event in progress before leaving it", () => {
    const midway = { ...INITIAL_PLAYBACK, position: 3, progress: 0.4 };
    expect(stepBack(midway)).toMatchObject({ position: 3, progress: 0 });
    expect(stepBack(stepBack(midway))).toMatchObject({
      position: 2,
      progress: 0,
    });
  });

  it("ignores elapsed time while paused", () => {
    const paused = { ...INITIAL_PLAYBACK, position: 2 };
    expect(advance(paused, events, 5000)).toBe(paused);
  });
});
