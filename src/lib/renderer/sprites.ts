import manifestJson from "../../../static/sprites/manifest.json";

// Reads the sprite manifest synced from the sprite project. Frames are drawn
// from their sheet at logical size times an integer scale, so a sprite keeps
// its canvas size and anchor in every frame.

export interface SpriteFrame {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly durationMs: number | null;
  readonly sheet: string;
  readonly phase?: string;
}

export interface SpriteAsset {
  readonly name: string;
  readonly logical: readonly [number, number];
  readonly anchor: readonly [number, number];
  /** Standalone image of the idle frame. */
  readonly file: string;
  readonly animations: Readonly<Record<string, readonly SpriteFrame[]>>;
}

interface SpriteManifest {
  readonly assets: readonly SpriteAsset[];
  readonly messageParts: {
    readonly left: string;
    readonly repeat: string;
    readonly right: string;
    readonly widths: readonly [number, number, number];
  };
  readonly pipeParts: {
    readonly size: number;
    /** Tile file for each opening mask, 1 to 15 (north 1, east 2, south 4, west 8). */
    readonly tiles: Readonly<Record<string, string>>;
  };
}

// The JSON's inferred type has plain arrays where the manifest promises
// pairs; tests check that every sprite the scene uses is present and shaped.
const manifest = manifestJson as unknown as SpriteManifest;

export const SPRITE_ROOT = "/sprites/";
/**
 * Screen pixels per sprite pixel. One size keeps sprites, interface lines and
 * the pixel font on the same grid (docs/design.md, rule 1).
 */
export const PIXEL_SCALE = 2;

/**
 * The sprite set's named sizes, as whole multiples of a sprite's logical
 * size. Standard is PIXEL_SCALE and the default everywhere. Small (1×) is
 * kept for the server's service icons, which sit in compact slots beside
 * their name plates (docs/design.md, rule 1).
 */
export const SPRITE_SIZES = { small: 1, standard: PIXEL_SCALE } as const;
export type SpriteSize = keyof typeof SPRITE_SIZES;
export const MESSAGE_PARTS = manifest.messageParts;
export const PIPE_PARTS = manifest.pipeParts;
/**
 * The dotted path inside a host and its packet. Workaround: the sprite project delivered these without a
 * manifest entry, so their synced paths are listed here until the manifest
 * gains one.
 */
export const DOTTED_PARTS = {
  dots: {
    idle: "dotted/idle.png",
    active: "dotted/active.png",
    fade: "dotted/fade.png",
  },
  packet: "dotted/packet.png",
} as const;
export const MESSAGE_HEIGHT = 16;

/** Narrowest and widest packets, in sprite pixels. */
const PACKET_MIN = 16;
const PACKET_MAX = 64;

/**
 * Width of a packet sprite in sprite pixels. It grows with the logarithm of
 * the encoded size, so a 24-byte reply and a 1 KiB READ reply both read at a
 * glance, and no packet is longer than four pipe tiles (128 px on screen).
 */
export function packetWidth(bytes: number): number {
  const width = Math.round(12 + 10 * Math.log2(1 + Math.max(0, bytes) / 16));
  return Math.min(PACKET_MAX, Math.max(PACKET_MIN, width));
}

/** An animation clip: frames of the named animation, limited to some phases. */
export interface Clip {
  readonly animation: string;
  readonly phases?: readonly string[];
  readonly loop?: boolean;
}

/** One frame ready to draw: a region of a sheet. */
export interface FrameView {
  readonly sheet: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly sheetWidth: number;
  readonly sheetHeight: number;
}

/** Whether the synced sprite set has a sprite of this name. */
export function hasSprite(name: string): boolean {
  return manifest.assets.some((entry) => entry.name === name);
}

export function getSprite(name: string): SpriteAsset {
  const asset = manifest.assets.find((entry) => entry.name === name);
  if (!asset) throw new Error(`Sprite "${name}" is not in the manifest`);
  return asset;
}

export function clipFrames(
  asset: SpriteAsset,
  clip: Clip,
): readonly SpriteFrame[] {
  const frames = asset.animations[clip.animation];
  if (!frames)
    throw new Error(
      `Sprite "${asset.name}" has no "${clip.animation}" animation`,
    );
  if (!clip.phases) return frames;
  const selected = frames.filter(
    (frame) => frame.phase !== undefined && clip.phases!.includes(frame.phase),
  );
  if (selected.length === 0) {
    throw new Error(
      `Sprite "${asset.name}" has no ${clip.phases.join("/")} frames in "${clip.animation}"`,
    );
  }
  return selected;
}

/**
 * Picks the frame shown `timeMs` into a clip. Without a clip, or for the
 * idle animation, the standalone idle image is used. A clip that does not
 * loop holds its last frame.
 */
export function frameAt(
  asset: SpriteAsset,
  clip: Clip | undefined,
  timeMs: number,
): FrameView {
  const [width, height] = asset.logical;
  if (!clip || clip.animation === "idle") {
    return {
      sheet: asset.file,
      x: 0,
      y: 0,
      width,
      height,
      sheetWidth: width,
      sheetHeight: height,
    };
  }
  const frames = clipFrames(asset, clip);
  const total = frames.reduce((sum, frame) => sum + (frame.durationMs ?? 0), 0);
  let t =
    clip.loop && total > 0
      ? timeMs % total
      : Math.min(Math.max(timeMs, 0), Math.max(total - 1, 0));
  let chosen = frames.at(-1)!;
  for (const frame of frames) {
    const duration = frame.durationMs ?? 0;
    if (t < duration) {
      chosen = frame;
      break;
    }
    t -= duration;
  }
  const sheetFrames = asset.animations[clip.animation]!.filter(
    (frame) => frame.sheet === chosen.sheet,
  );
  return {
    sheet: chosen.sheet,
    x: chosen.x,
    y: chosen.y,
    width: chosen.width,
    height: chosen.height,
    sheetWidth: Math.max(...sheetFrames.map((frame) => frame.x + frame.width)),
    sheetHeight: Math.max(
      ...sheetFrames.map((frame) => frame.y + frame.height),
    ),
  };
}

/** The settled frame of a clip: its last frame, used when motion is reduced. */
export function settledFrame(
  asset: SpriteAsset,
  clip: Clip | undefined,
): FrameView {
  if (!clip || clip.animation === "idle") return frameAt(asset, undefined, 0);
  const frames = clipFrames(asset, clip);
  const total = frames.reduce((sum, frame) => sum + (frame.durationMs ?? 0), 0);
  return frameAt(asset, { ...clip, loop: false }, total);
}
