// PacketScape is organised in series, one per protocol family. Each series
// teaches its stack bottom-up: each layer is learned on its own before the
// next one wraps it, and the last chapter runs them all together.

export interface ChapterInfo {
  /** Slug of the series the chapter belongs to. */
  readonly series: string;
  readonly slug: string;
  readonly number: number;
  readonly title: string;
  /** One line on what the chapter is about. */
  readonly summary: string;
  /** Title short enough for the chapter tabs in the header. */
  readonly short: string;
}

export interface SeriesInfo {
  readonly slug: string;
  readonly title: string;
  /** A few sentences on what the series covers. */
  readonly summary: string;
  readonly chapters: readonly ChapterInfo[];
}

/** The NFS series: how a client reads a file from an NFSv3 server. */
export const NFS_CHAPTERS: readonly ChapterInfo[] = [
  {
    series: "nfs",
    slug: "xdr",
    number: 1,
    title: "XDR",
    summary:
      "How values become bytes: integers, enums, padding, strings, arrays, optional data and structs.",
    short: "XDR",
  },
  {
    series: "nfs",
    slug: "rpc",
    number: 2,
    title: "ONC RPC",
    summary:
      "Calls and replies: the XID, program, version and procedure, credentials, and how servers refuse.",
    short: "ONC RPC",
  },
  {
    series: "nfs",
    slug: "record-marking",
    number: 3,
    title: "Record marking",
    summary:
      "How RPC messages share a TCP byte stream: fragment headers, the last-fragment bit, reassembly.",
    short: "Record marking",
  },
  {
    series: "nfs",
    slug: "filesystem",
    number: 4,
    title: "The file system model",
    summary:
      "What the server keeps: file IDs, attributes, opaque handles, and generations that make handles stale.",
    short: "File system",
  },
  {
    series: "nfs",
    slug: "portmap-mount",
    number: 5,
    title: "Portmapper and MOUNT",
    summary:
      "Finding the services' ports with GETPORT, then turning an export path into a root handle with MNT.",
    short: "Portmap, MOUNT",
  },
  {
    series: "nfs",
    slug: "nfs",
    number: 6,
    title: "NFSv3 procedures",
    summary:
      "GETATTR, LOOKUP and READ on handles: attributes, name lookups, short reads, EOF and errors.",
    short: "NFSv3",
  },
  {
    series: "nfs",
    slug: "together",
    number: 7,
    title: "All together",
    summary:
      "The full simulator: write your own scenario, edit the server's files and settings, and replay it.",
    short: "Together",
  },
];

export const SERIES: readonly SeriesInfo[] = [
  {
    slug: "nfs",
    title: "NFS",
    summary:
      "How a client reads a file from an NFSv3 server, one layer at a time: XDR encoding, ONC RPC calls, record marking on TCP, the server's file model, Portmapper and MOUNT, and finally NFSv3 itself.",
    chapters: NFS_CHAPTERS,
  },
];

export function seriesBySlug(slug: string): SeriesInfo | undefined {
  return SERIES.find((series) => series.slug === slug);
}

export function chapterBySlug(
  series: SeriesInfo,
  slug: string,
): ChapterInfo | undefined {
  return series.chapters.find((chapter) => chapter.slug === slug);
}
