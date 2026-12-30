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
  /** Page title for search results, where the chapter list isn't there to
      give a short title context. The site's name is added to it. */
  readonly pageTitle: string;
  /** What the page teaches, for search results: about 150 characters. */
  readonly description: string;
}

export interface SeriesInfo {
  readonly slug: string;
  readonly title: string;
  /** A few sentences on what the series covers. */
  readonly summary: string;
  /** Page title for search results, where a bare protocol name says
      too little. The site's name is added to it. */
  readonly pageTitle: string;
  /** What the page teaches, for search results: about 150 characters. */
  readonly description: string;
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
    pageTitle: "XDR encoding explained, byte by byte",
    description:
      "Learn XDR (RFC 4506) by encoding values yourself: big-endian integers, hypers, enums, strings, zero padding, arrays, optional data and structs.",
  },
  {
    series: "nfs",
    slug: "rpc",
    number: 2,
    title: "ONC RPC",
    summary:
      "Calls and replies: the XID, program, version and procedure, credentials, and how servers refuse.",
    short: "ONC RPC",
    pageTitle: "ONC RPC calls and replies explained",
    description:
      "Build ONC RPC (RFC 5531) messages and read the replies: XIDs, program, version and procedure numbers, AUTH_SYS credentials and rejected calls.",
  },
  {
    series: "nfs",
    slug: "record-marking",
    number: 3,
    title: "Record marking",
    summary:
      "How RPC messages share a TCP byte stream: fragment headers, the last-fragment bit, reassembly.",
    short: "Record marking",
    pageTitle: "RPC record marking over TCP",
    description:
      "See how ONC RPC messages are framed on a TCP stream: fragment headers, the last-fragment bit, and reassembly from segments cut at any byte.",
  },
  {
    series: "nfs",
    slug: "filesystem",
    number: 4,
    title: "The file system model",
    summary:
      "What the server keeps: file IDs, attributes, opaque handles, and generations that make handles stale.",
    short: "File system",
    pageTitle: "NFS file handles and attributes",
    description:
      "Learn what an NFSv3 server keeps for each file: file IDs, fattr3 attributes, opaque file handles, and the generations behind stale handles.",
  },
  {
    series: "nfs",
    slug: "portmap-mount",
    number: 5,
    title: "Portmapper and MOUNT",
    summary:
      "Finding the services' ports with GETPORT, then turning an export path into a root handle with MNT.",
    short: "Portmap, MOUNT",
    pageTitle: "Portmapper and the NFS MOUNT protocol",
    description:
      "Follow an NFS client as it finds service ports with Portmapper GETPORT, then turns an export path into a root file handle with MOUNT's MNT.",
  },
  {
    series: "nfs",
    slug: "nfs",
    number: 6,
    title: "NFSv3 procedures",
    summary:
      "GETATTR, LOOKUP and READ on handles: attributes, name lookups, short reads, EOF and errors.",
    short: "NFSv3",
    pageTitle: "NFSv3 GETATTR, LOOKUP and READ",
    description:
      "Send NFSv3 (RFC 1813) GETATTR, LOOKUP and READ calls to a simulated server, and see short reads, EOF, permission errors and stale handles.",
  },
  {
    series: "nfs",
    slug: "together",
    number: 7,
    title: "All together",
    summary:
      "The full simulator: write your own scenario, edit the server's files and settings, and replay it.",
    short: "Together",
    pageTitle: "NFSv3 simulator in your browser",
    description:
      "Run a full NFSv3 session in the browser: write a scenario, change the server's files and settings, then replay and inspect every byte sent.",
  },
];

export const SERIES: readonly SeriesInfo[] = [
  {
    slug: "nfs",
    title: "NFS",
    summary:
      "How a client reads a file from an NFSv3 server, one layer at a time, from XDR encoding up to the NFSv3 procedures.",
    pageTitle: "Learn the NFS protocol, layer by layer",
    description:
      "Interactive NFS lessons that build NFSv3 from the bottom up: XDR, ONC RPC, record marking, file handles, Portmapper, MOUNT, then file reads.",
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
