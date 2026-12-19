import { describe, expect, it } from "vitest";
import {
  createDefaultServer,
  DEFAULT_CLIENT_SETTINGS,
  INITIAL_PLAYBACK,
  PRESETS,
  runSimulation,
} from "$lib/engine";
import { sceneView, type SceneView } from "$lib/renderer/scene";
import {
  clipFrames,
  frameAt,
  getSprite,
  settledFrame,
} from "$lib/renderer/sprites";

const SPRITE_FOR: Record<string, string> = {
  client: "Client",
  server: "Server",
  portmapper: "RPC processor",
  nfs: "NFS service",
  mount: "File handle",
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

  it("shows nothing in focus before the first event", () => {
    expect(sceneView([], INITIAL_PLAYBACK, false)).toEqual({
      progress: 0,
      timeMs: 0,
      settled: true,
    });
  });
});

describe("sprite frames", () => {
  it("keeps a fixed canvas size across every frame of every animation", () => {
    for (const name of [
      "Client",
      "Server",
      "RPC processor",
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
