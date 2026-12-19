import {
  createFileSystem,
  createNode,
  type SimTime,
} from "./server/filesystem";
import type { ServerState } from "./server/state";

/** 2026-01-01T00:00:00Z: a fixed start so simulated timestamps are reproducible. */
export const SIMULATION_EPOCH: SimTime = {
  seconds: 1_767_225_600,
  nseconds: 0,
};
export const DEFAULT_FSID = 1;

const README = `PacketScape test export
=======================

This file lives on the simulated server at /export/docs/readme.txt.
The server keeps it in memory together with its fileid, generation,
owner, mode and timestamps.

Every byte you read from it crossed the simulated wire inside an
NFSv3 READ reply: an ONC RPC message, XDR encoded and framed with a
TCP record marker. The client asked for a byte count, and the server
decided how many bytes to return. When the server's maximum read size
is smaller than the request, the reply carries fewer bytes than asked
and eof stays FALSE until the last byte has been sent. The client then
asks again from the new offset.

Things to try:
- Lower the server's maximum read size and run the scenario again.
- Delete this file in the scenario after looking it up, recreate it,
  and use the old handle: the server answers NFS3ERR_STALE because the
  reused fileid has a new generation.
- Look up a name that does not exist, or look up a name inside a file.
- Change the client's uid and read private.txt.
`;

const encode = (text: string) => new TextEncoder().encode(text);

export function createDefaultServer(): ServerState {
  const time = SIMULATION_EPOCH;
  const fs = createFileSystem(DEFAULT_FSID, time);
  const root = { mode: 0o755, uid: 0, gid: 0 };
  const user = { uid: 1000, gid: 1000 };
  createNode(fs, "/export", { type: "dir", ...root }, time);
  createNode(fs, "/export/docs", { type: "dir", mode: 0o755, ...user }, time);
  createNode(
    fs,
    "/export/docs/readme.txt",
    { type: "file", mode: 0o644, ...user, data: encode(README) },
    time,
  );
  createNode(
    fs,
    "/export/docs/notes.txt",
    {
      type: "file",
      mode: 0o644,
      ...user,
      data: encode("Short notes fit in a single READ.\n"),
    },
    time,
  );
  createNode(
    fs,
    "/export/private.txt",
    {
      type: "file",
      mode: 0o600,
      uid: 0,
      gid: 0,
      data: encode("Only uid 0 may read this file.\n"),
    },
    time,
  );
  createNode(fs, "/srv", { type: "dir", ...root }, time);
  createNode(
    fs,
    "/srv/backup.txt",
    {
      type: "file",
      mode: 0o644,
      uid: 0,
      gid: 0,
      data: encode("This directory is not exported.\n"),
    },
    time,
  );
  return {
    fs,
    settings: { exports: ["/export"], maxRead: 4096 },
    clock: time,
    issued: [],
  };
}
