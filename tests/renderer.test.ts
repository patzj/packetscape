import { rpcExchangeAt } from "$lib/renderer/rpc-exchange";
import { readFileSync } from "node:fs";
import { byteWindow } from "$lib/renderer/byte-window";
import { describe, expect, it } from "vitest";
import {
  createDefaultServer,
  DEFAULT_CLIENT_SETTINGS,
  INITIAL_PLAYBACK,
  PRESETS,
  runSimulation,
} from "$lib/engine";
import {
  callRider,
  resultRider,
  HANDBACK_SHARE,
  HANDOFF_MS,
  HANDOFF_START_MS,
  sceneView,
  serviceLayout,
  type SceneView,
} from "$lib/renderer/scene";
import { eventDuration, type SimEvent } from "$lib/engine";
import { DOT_PACKET_SIZE, DOT_SIZE } from "$lib/renderer/dotted";
import {
  clipFrames,
  DOTTED_PARTS,
  frameAt,
  getSprite,
  PIPE_PARTS,
  settledFrame,
} from "$lib/renderer/sprites";

const SPRITE_FOR: Record<string, string> = {
  client: "Client",
  server: "Server",
  portmapper: "Portmapper",
  nfs: "NFS service",
  mount: "MOUNT",
  handle: "File handle",
  error: "Error",
};

function views(): SceneView[] {
  const out: SceneView[] = [];
  for (const preset of PRESETS) {
    const { events } = runSimulation({
      server: createDefaultServer(),
      client: DEFAULT_CLIENT_SETTINGS,
      script: preset.script,
    });
    for (let position = 0; position <= events.length; position++) {
      out.push(sceneView(events, { ...INITIAL_PLAYBACK, position }, false));
      out.push(
        sceneView(
          events,
          { ...INITIAL_PLAYBACK, position, progress: 0.5, playing: true },
          false,
        ),
      );
    }
  }
  return out;
}

describe("scene mapping", () => {
  it("only asks for sprites, animations and phases the manifest has", () => {
    for (const view of views()) {
      for (const [key, sprite] of Object.entries(SPRITE_FOR)) {
        const clip = view[key as keyof SceneView] as Parameters<
          typeof frameAt
        >[1];
        if (!clip) continue;
        expect(
          () => clipFrames(getSprite(sprite), clip),
          `${sprite} ${clip.animation}`,
        ).not.toThrow();
      }
      if (view.wire)
        expect(() =>
          clipFrames(getSprite("Straight"), {
            animation: view.wire!,
            phases: ["transit"],
          }),
        ).not.toThrow();
    }
  });

  it("moves messages across the wire as the event progresses, and settles at the receiver", () => {
    const { events } = runSimulation({
      server: createDefaultServer(),
      client: DEFAULT_CLIENT_SETTINGS,
      script: PRESETS[0]!.script,
    });
    const call = events.findIndex((e) => e.kind === "call");
    const midway = sceneView(
      events,
      { ...INITIAL_PLAYBACK, position: call, progress: 0.25, playing: true },
      false,
    );
    expect(midway.message).toMatchObject({
      direction: "right",
      position: 0.25,
    });
    const settled = sceneView(
      events,
      { ...INITIAL_PLAYBACK, position: call + 1 },
      false,
    );
    expect(settled).toMatchObject({
      settled: true,
      progress: 1,
      message: { position: 1 },
    });
    const reduced = sceneView(
      events,
      { ...INITIAL_PLAYBACK, position: call, progress: 0.25, playing: true },
      true,
    );
    expect(reduced.settled).toBe(true);
  });

  it("lights the Portmapper trail of the service a GETPORT found, and plays MNT on the MOUNT folder", () => {
    const { events } = runSimulation({
      server: createDefaultServer(),
      client: DEFAULT_CLIENT_SETTINGS,
      script: PRESETS[0]!.script,
    });
    const settledAfter = (index: number) =>
      sceneView(events, { ...INITIAL_PLAYBACK, position: index + 1 }, false);
    const getports = events.flatMap((event, index) =>
      event.kind === "process" && event.procedure === "GETPORT" ? [index] : [],
    );
    expect(
      getports.map((index) => settledAfter(index).portmapper?.animation),
    ).toEqual(["select-gold", "select-blue"]);
    const mnt = events.findIndex(
      (event) => event.kind === "process" && event.procedure === "MNT",
    );
    expect(settledAfter(mnt).mount).toMatchObject({
      animation: "mnt",
      phases: ["receive", "resolve-export", "return-handle"],
    });
  });

  it("stops MNT at the export lookup when the server refuses the path", () => {
    const { events } = runSimulation({
      server: createDefaultServer(),
      client: DEFAULT_CLIENT_SETTINGS,
      script: PRESETS.find((preset) => preset.id === "error-paths")!.script,
    });
    const mnt = events.findIndex(
      (event) =>
        event.kind === "process" && event.procedure === "MNT" && !event.ok,
    );
    expect(mnt).toBeGreaterThanOrEqual(0);
    expect(
      sceneView(events, { ...INITIAL_PLAYBACK, position: mnt + 1 }, false).mount
        ?.phases,
    ).toEqual(["receive", "resolve-export"]);
  });

  it("shows nothing in focus before the first event", () => {
    expect(sceneView([], INITIAL_PLAYBACK, false)).toEqual({
      progress: 0,
      timeMs: 0,
      settled: true,
      serviceTimeMs: 0,
    });
  });
});

describe("hand-off inside the server host", () => {
  const { events } = runSimulation({
    server: createDefaultServer(),
    client: DEFAULT_CLIENT_SETTINGS,
    script: PRESETS[0]!.script,
  });
  const process = events.findIndex(
    (event) => event.kind === "process" && event.dispatched,
  );
  const reply = events.findIndex(
    (event, index) => index > process && event.kind === "reply",
  );
  const at = (list: readonly SimEvent[], position: number, timeMs: number) =>
    sceneView(
      list,
      {
        ...INITIAL_PLAYBACK,
        position,
        progress: timeMs / eventDuration(list[position]!),
        playing: true,
      },
      false,
    );
  const atShare = (
    list: readonly SimEvent[],
    position: number,
    progress: number,
  ) =>
    sceneView(
      list,
      { ...INITIAL_PLAYBACK, position, progress, playing: true },
      false,
    );

  it("carries the call to its service during the server's dispatch phase", () => {
    const service = (events[process] as Extract<SimEvent, { kind: "process" }>)
      .service;
    expect(at(events, process, HANDOFF_START_MS / 2).handoff).toBeUndefined();
    expect(
      at(events, process, HANDOFF_START_MS + HANDOFF_MS / 2).handoff,
    ).toMatchObject({ service, direction: "in", position: 0.5 });
    const settled = sceneView(
      events,
      { ...INITIAL_PLAYBACK, position: process + 1 },
      false,
    );
    expect(settled.handoff).toMatchObject({
      service,
      direction: "in",
      position: 1,
    });
  });

  it("starts the service's animation when the hand-off reaches it", () => {
    expect(at(events, process, HANDOFF_START_MS).serviceTimeMs).toBe(0);
    expect(
      at(events, process, HANDOFF_START_MS + HANDOFF_MS + 100).serviceTimeMs,
    ).toBeCloseTo(100);
  });

  it("hands the results back before the reply crosses the network", () => {
    const back = atShare(events, reply, HANDBACK_SHARE / 2);
    expect(back.handoff).toMatchObject({ direction: "out", position: 0.5 });
    expect(back.message).toBeUndefined();
    const leaving = atShare(events, reply, HANDBACK_SHARE);
    expect(leaving.handoff).toBeUndefined();
    expect(leaving.message).toMatchObject({ direction: "left", position: 0 });
    const settled = sceneView(
      events,
      { ...INITIAL_PLAYBACK, position: reply + 1 },
      false,
    );
    expect(settled.handoff).toBeUndefined();
    expect(settled.message).toMatchObject({ position: 1 });
  });

  it("hands nothing to a service for a call the RPC layer refused", () => {
    const refused = events.map((event, index) =>
      index === process && event.kind === "process"
        ? { ...event, dispatched: false }
        : event,
    );
    for (const progress of [0.5, 0.9]) {
      const view = atShare(refused, process, progress);
      expect(view.handoff).toBeUndefined();
      expect([view.portmapper, view.mount, view.nfs]).toEqual([
        undefined,
        undefined,
        undefined,
      ]);
    }
    const reply0 = atShare(refused, reply, HANDBACK_SHARE / 2);
    expect(reply0.handoff).toBeUndefined();
    expect(reply0.message).toMatchObject({ position: HANDBACK_SHARE / 2 });
  });
});

describe("hand-off riders", () => {
  const processes = PRESETS.flatMap((preset) =>
    runSimulation({
      server: createDefaultServer(),
      client: DEFAULT_CLIENT_SETTINGS,
      script: preset.script,
    }).events.filter(
      (event): event is Extract<SimEvent, { kind: "process" }> =>
        event.kind === "process" && event.dispatched,
    ),
  );
  const first = (procedure: string, ok: boolean) =>
    processes.find(
      (event) => event.procedure === procedure && event.ok === ok,
    )!;

  it("carries the procedure's icon in, or the packet labelled with it", () => {
    expect(callRider(first("LOOKUP", true))).toEqual({
      sprite: "LOOKUP",
      size: "standard",
    });
    expect(callRider(first("GETPORT", true))).toEqual({
      size: "standard",
      label: "GETPORT call",
    });
    // MOUNT is a 40 x 40 service sprite, not a procedure icon.
    expect(callRider(first("MNT", true)).sprite).toBeUndefined();
  });

  it("brings back the kind of result, or an error", () => {
    expect(resultRider(first("MNT", true))).toEqual({
      sprite: "File handle",
      size: "small",
    });
    expect(resultRider(first("READ", true)).sprite).toBe("File");
    expect(resultRider(first("LOOKUP", false)).sprite).toBe("Error");
    const getport = first("GETPORT", true);
    expect(resultRider(getport)).toEqual({
      size: "standard",
      label: `port ${getport.mappedPort}`,
    });
  });

  it("only names sprites the manifest has, filling the packet's 32 px box", () => {
    for (const event of processes) {
      for (const rider of [callRider(event), resultRider(event)]) {
        if (!rider.sprite) {
          expect(rider.label).toBeTruthy();
          continue;
        }
        const [width] = getSprite(rider.sprite).logical;
        expect(width * (rider.size === "small" ? 1 : 2)).toBe(32);
      }
    }
  });
});

describe("sprite frames", () => {
  it("keeps a fixed canvas size across every frame of every animation", () => {
    for (const name of [
      "Client",
      "Server",
      "RPC processor",
      "Portmapper",
      "MOUNT",
      "NFS service",
      "File handle",
      "Error",
      "Straight",
    ]) {
      const sprite = getSprite(name);
      for (const frames of Object.values(sprite.animations)) {
        for (const frame of frames)
          expect([frame.width, frame.height]).toEqual([...sprite.logical]);
      }
    }
  });

  it("selects frames by phase and time, holding the last frame unless looping", () => {
    const client = getSprite("Client");
    const request = clipFrames(client, {
      animation: "exchange",
      phases: ["request"],
    });
    expect(request.every((frame) => frame.phase === "request")).toBe(true);
    const first = frameAt(
      client,
      { animation: "exchange", phases: ["request"] },
      0,
    );
    expect(first.x).toBe(request[0]!.x);
    const held = frameAt(
      client,
      { animation: "exchange", phases: ["request"] },
      1e6,
    );
    expect(held.x).toBe(request.at(-1)!.x);
    const total = request.reduce(
      (sum, frame) => sum + (frame.durationMs ?? 0),
      0,
    );
    const looped = frameAt(
      client,
      { animation: "exchange", phases: ["request"], loop: true },
      total,
    );
    expect(looped.x).toBe(request[0]!.x);
    expect(
      settledFrame(client, { animation: "exchange", phases: ["request"] }).x,
    ).toBe(request.at(-1)!.x);
  });

  it("uses the standalone idle image when no clip plays", () => {
    expect(frameAt(getSprite("Server"), undefined, 0)).toMatchObject({
      sheet: "server/idle.png",
      x: 0,
      y: 0,
      width: 64,
    });
  });

  it("rejects unknown sprites and phases", () => {
    expect(() => getSprite("Dragon")).toThrow(/not in the manifest/);
    expect(() =>
      clipFrames(getSprite("Client"), {
        animation: "exchange",
        phases: ["dance"],
      }),
    ).toThrow(/no dance frames/);
  });
});

describe("XDR byte preview", () => {
  it("shows only available bytes, including partial words", () => {
    for (const end of [0, 3, 4, 12, 24])
      expect(byteWindow(end)).toEqual({ start: 0, end });
  });
  it("keeps the last row visible for failures and follows field selection on word boundaries", () => {
    expect(byteWindow(53, undefined, 52)).toEqual({ start: 32, end: 53 });
    expect(byteWindow(53, { offset: 27, length: 4 }, 52)).toEqual({
      start: 24,
      end: 48,
    });
    expect(byteWindow(53)).toEqual({ start: 0, end: 24 });
  });
});

describe("grid and path sprites", () => {
  /** Width and height from a PNG's IHDR chunk. */
  const pngSize = (file: string) => {
    const bytes = readFileSync(`static/sprites/${file}`);
    return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  };

  it("has a square pipe tile of the grid size for every opening", () => {
    for (let mask = 1; mask <= 15; mask++) {
      const file = PIPE_PARTS.tiles[String(mask)];
      expect(file, `tile ${mask}`).toBeDefined();
      expect(pngSize(file!)).toEqual([PIPE_PARTS.size, PIPE_PARTS.size]);
    }
  });

  it("has the dotted path's dots and packet at their sizes", () => {
    for (const file of Object.values(DOTTED_PARTS.dots))
      expect(pngSize(file)).toEqual([DOT_SIZE, DOT_SIZE]);
    expect(pngSize(DOTTED_PARTS.packet)).toEqual([
      DOT_PACKET_SIZE,
      DOT_PACKET_SIZE,
    ]);
  });
});

it.each([
  [0, 5, 3, 1],
  [738, 5, 3, 1],
  [775, 5, 3, 1],
  [776, 6, 3, 1],
  [853, 6, 3, 1],
  [871, 6, 3, 1],
  [872, 8, 4, 1],
  [903, 8, 4, 1],
  [904, 8, 5, 2],
  [1232, 8, 5, 2],
])(
  "shares a %i px floor between the network and service branches",
  (width, cols, pathCols, spine) => {
    expect(serviceLayout(width)).toEqual({ cols, pathCols, spine });
  },
);

it("passes the RPC call through the host before sending a reply", () => {
  const at = (ms: number) => rpcExchangeAt(ms, true);
  expect(at(450).network).toEqual({ kind: "call", at: 0.5 });
  expect(at(900).server.clip?.phases).toEqual(["receive"]);
  expect(at(1365)).toMatchObject({
    handoff: 0.5,
    returning: false,
    network: undefined,
  });
  expect(at(1365).processor.clip).toBeUndefined();
  expect(at(1590).processor.clip).toBeDefined();
  expect(at(2295)).toMatchObject({
    handoff: 0.5,
    returning: true,
    network: undefined,
  });
  expect(at(2970).network).toEqual({ kind: "reply", at: 0.5 });
  expect(at(Infinity)).toMatchObject({
    done: true,
    network: { kind: "reply", at: 0 },
  });
  expect(rpcExchangeAt(Infinity, false)).toMatchObject({
    done: true,
    network: undefined,
    handoff: undefined,
    returning: false,
  });
});
