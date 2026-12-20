import { describe, expect, it } from "vitest";
import {
  applyServerEdit,
  decodeHandle,
  dispatchCall,
  FsError,
  handleFor,
  resolvePath,
  type ServerState,
} from "$lib/engine/server";
import { createDefaultServer } from "$lib/engine/setup";
import {
  decodeMntResult,
  encodeMntArgs,
  MOUNT_PROGRAM,
  MountStat3,
} from "$lib/protocols/mount";
import {
  decodeGetattrResult,
  decodeLookupResult,
  decodeReadResult,
  encodeGetattrArgs,
  encodeLookupArgs,
  encodeReadArgs,
  NFS_PROGRAM,
  Nfs3Proc,
  Nfsstat3,
} from "$lib/protocols/nfs3";
import {
  decodeGetportResult,
  encodeMapping,
  IPPROTO_TCP,
  IPPROTO_UDP,
  PMAP_PROGRAM,
} from "$lib/protocols/portmap";
import {
  AcceptStat,
  AUTH_NONE,
  AuthStat,
  decodeReplyHeader,
  encodeCall,
  RejectStat,
  type OpaqueAuth,
  type ReplyHeader,
} from "$lib/protocols/rpc";
import { fromHex, XdrReader, XdrWriter } from "$lib/protocols/xdr";

const MOUNT_PORT = 20048;
const NFS_PORT = 2049;

function authSys(uid = 1000, gid = 1000): OpaqueAuth {
  return {
    kind: "sys",
    params: { stamp: 0, machineName: "client", uid, gid, gids: [] },
  };
}

interface CallOptions {
  program: number;
  version: number;
  procedure: number;
  credential?: OpaqueAuth;
  args?: (w: XdrWriter) => void;
}

let nextXid = 1;

function call(state: ServerState, port: number, options: CallOptions) {
  const w = new XdrWriter();
  encodeCall(
    w,
    {
      xid: nextXid++,
      program: options.program,
      version: options.version,
      procedure: options.procedure,
      credential: options.credential ?? authSys(),
      verifier: AUTH_NONE,
    },
    "args",
    () => options.args?.(w),
  );
  const result = dispatchCall(state, port, w.finish().bytes);
  if (!result.reply) return { result, header: undefined, reader: undefined };
  const reader = new XdrReader(result.reply);
  const header: ReplyHeader = decodeReplyHeader(reader);
  return { result, header, reader };
}

function nfs(
  state: ServerState,
  procedure: number,
  args: (w: XdrWriter) => void,
  credential?: OpaqueAuth,
) {
  return call(state, NFS_PORT, {
    program: NFS_PROGRAM,
    version: 3,
    procedure,
    args,
    credential,
  });
}

function handleOf(state: ServerState, path: string): Uint8Array {
  return handleFor(state, resolvePath(state.fs, path));
}

function lookup(
  state: ServerState,
  dir: Uint8Array,
  name: string,
  credential?: OpaqueAuth,
) {
  const { reader } = nfs(
    state,
    Nfs3Proc.LOOKUP,
    (w) => encodeLookupArgs(w, { dir, name }),
    credential,
  );
  return decodeLookupResult(reader!);
}

function read(
  state: ServerState,
  file: Uint8Array,
  offset: bigint,
  count: number,
  credential?: OpaqueAuth,
) {
  const { reader } = nfs(
    state,
    Nfs3Proc.READ,
    (w) => encodeReadArgs(w, { file, offset, count }),
    credential,
  );
  return decodeReadResult(reader!);
}

describe("server file system", () => {
  it("reuses the lowest freed fileid with a new generation", () => {
    const state = createDefaultServer();
    const before = resolvePath(state.fs, "/export/docs/readme.txt");
    applyServerEdit(state, { kind: "delete", path: "/export/docs/readme.txt" });
    applyServerEdit(state, {
      kind: "create",
      path: "/export/docs/readme.txt",
      type: "file",
      contents: "new",
    });
    const after = resolvePath(state.fs, "/export/docs/readme.txt");
    expect(after.fileid).toBe(before.fileid);
    expect(after.generation).toBe(before.generation + 1);
  });

  it("keeps the fileid across a rename and frees whole subtrees on delete", () => {
    const state = createDefaultServer();
    const docs = resolvePath(state.fs, "/export/docs");
    applyServerEdit(state, {
      kind: "rename",
      from: "/export/docs",
      to: "/export/papers",
    });
    expect(resolvePath(state.fs, "/export/papers").fileid).toBe(docs.fileid);
    const count = state.fs.nodes.size;
    applyServerEdit(state, { kind: "delete", path: "/export/papers" });
    expect(state.fs.nodes.size).toBe(count - 3);
  });

  it("refuses impossible edits with a file system error", () => {
    const state = createDefaultServer();
    expect(() =>
      applyServerEdit(state, { kind: "delete", path: "/missing" }),
    ).toThrow(FsError);
    expect(() =>
      applyServerEdit(state, {
        kind: "create",
        path: "/export/docs",
        type: "dir",
      }),
    ).toThrow(/already exists/);
    expect(() =>
      applyServerEdit(state, {
        kind: "rename",
        from: "/export",
        to: "/export/docs/inner",
      }),
    ).toThrow(/inside itself/);
    expect(() =>
      applyServerEdit(state, {
        kind: "create",
        path: "/export/private.txt/x",
        type: "file",
      }),
    ).toThrow(/not a directory/);
  });
});

describe("Portmapper GETPORT", () => {
  const getport = (
    state: ServerState,
    program: number,
    version: number,
    protocol = IPPROTO_TCP,
  ) => {
    const { reader } = call(state, 111, {
      program: PMAP_PROGRAM,
      version: 2,
      procedure: 3,
      credential: AUTH_NONE,
      args: (w) =>
        encodeMapping(w, "map", { program, version, protocol, port: 0 }),
    });
    return decodeGetportResult(reader!);
  };

  it("returns registered ports and 0 for anything unregistered", () => {
    const state = createDefaultServer();
    expect(getport(state, MOUNT_PROGRAM, 3)).toBe(MOUNT_PORT);
    expect(getport(state, NFS_PROGRAM, 3)).toBe(NFS_PORT);
    expect(getport(state, NFS_PROGRAM, 4)).toBe(0);
    expect(getport(state, NFS_PROGRAM, 3, IPPROTO_UDP)).toBe(0);
  });
});

describe("MOUNT MNT", () => {
  const mount = (state: ServerState, path: string, credential?: OpaqueAuth) => {
    const { reader, header, result } = call(state, MOUNT_PORT, {
      program: MOUNT_PROGRAM,
      version: 3,
      procedure: 1,
      credential,
      args: (w) => encodeMntArgs(w, path),
    });
    return {
      mnt:
        reader && header?.body.status === "accepted"
          ? decodeMntResult(reader)
          : undefined,
      header,
      result,
    };
  };

  it("issues the export's root handle and records it", () => {
    const state = createDefaultServer();
    const { mnt } = mount(state, "/export");
    expect(mnt?.status).toBe(MountStat3.MNT3_OK);
    if (mnt?.status !== MountStat3.MNT3_OK) return;
    const exportDir = resolvePath(state.fs, "/export");
    expect(decodeHandle(mnt.fhandle)).toEqual({
      fsid: 1,
      fileid: exportDir.fileid,
      generation: exportDir.generation,
    });
    expect(mnt.authFlavors).toEqual([1]);
    expect(state.issued.map((h) => h.path)).toEqual(["/export"]);
  });

  it("marks a call the RPC layer accepted as dispatched to the service", () => {
    expect(mount(createDefaultServer(), "/export").result.dispatched).toBe(
      true,
    );
    // A refusal by the procedure itself still reached the service.
    expect(mount(createDefaultServer(), "/missing").result.dispatched).toBe(
      true,
    );
  });

  it("refuses paths that are missing, unexported, or files", () => {
    const state = createDefaultServer();
    expect(mount(state, "/nope").mnt?.status).toBe(MountStat3.MNT3ERR_NOENT);
    expect(mount(state, "/srv").mnt?.status).toBe(MountStat3.MNT3ERR_ACCES);
    expect(mount(state, "/export/private.txt").mnt?.status).toBe(
      MountStat3.MNT3ERR_NOTDIR,
    );
    expect(mount(state, "export").mnt?.status).toBe(MountStat3.MNT3ERR_INVAL);
    expect(state.issued).toEqual([]);
  });

  it("follows the export list in the server settings", () => {
    const state = {
      ...createDefaultServer(),
      settings: { exports: ["/srv"], maxRead: 4096 },
    };
    expect(mount(state, "/srv").mnt?.status).toBe(MountStat3.MNT3_OK);
    expect(mount(state, "/export").mnt?.status).toBe(MountStat3.MNT3ERR_ACCES);
  });

  it("denies AUTH_NONE with AUTH_TOOWEAK (server policy)", () => {
    const { header, result } = mount(
      createDefaultServer(),
      "/export",
      AUTH_NONE,
    );
    expect(header?.body).toEqual({
      status: "denied",
      data: { stat: RejectStat.AUTH_ERROR, authStat: AuthStat.AUTH_TOOWEAK },
    });
    expect(result.status).toBe("AUTH_TOOWEAK");
    expect(result.dispatched).toBe(false);
  });
});

describe("NFS LOOKUP, GETATTR and READ", () => {
  it("looks names up and returns object and directory attributes", () => {
    const state = createDefaultServer();
    const docs = lookup(state, handleOf(state, "/export"), "docs");
    expect(docs.status).toBe(Nfsstat3.NFS3_OK);
    if (docs.status !== Nfsstat3.NFS3_OK) return;
    expect(docs.objectAttributes?.fileid).toBe(
      BigInt(resolvePath(state.fs, "/export/docs").fileid),
    );
    expect(docs.dirAttributes?.fileid).toBe(
      BigInt(resolvePath(state.fs, "/export").fileid),
    );
    const readme = lookup(state, docs.object, "readme.txt");
    expect(readme.status).toBe(Nfsstat3.NFS3_OK);
  });

  it("answers NOENT for a missing name and NOTDIR inside a file, with directory attributes", () => {
    const state = createDefaultServer();
    const missing = lookup(state, handleOf(state, "/export"), "nothing");
    expect(missing).toMatchObject({ status: Nfsstat3.NFS3ERR_NOENT });
    expect(missing.dirAttributes).toBeDefined();
    expect(
      lookup(state, handleOf(state, "/export/docs/readme.txt"), "x").status,
    ).toBe(Nfsstat3.NFS3ERR_NOTDIR);
  });

  it("does not let '..' climb out of the export (server policy)", () => {
    const state = createDefaultServer();
    const exportHandle = handleOf(state, "/export");
    const up = lookup(state, exportHandle, "..");
    expect(up.status === Nfsstat3.NFS3_OK && Array.from(up.object)).toEqual(
      Array.from(exportHandle),
    );
    const fromDocs = lookup(state, handleOf(state, "/export/docs"), "..");
    expect(
      fromDocs.status === Nfsstat3.NFS3_OK && Array.from(fromDocs.object),
    ).toEqual(Array.from(exportHandle));
  });

  it("checks search permission with the AUTH_SYS identity", () => {
    const state = createDefaultServer();
    applyServerEdit(state, {
      kind: "chmod",
      path: "/export/docs",
      mode: 0o700,
      uid: 1000,
      gid: 1000,
    });
    expect(
      lookup(
        state,
        handleOf(state, "/export/docs"),
        "readme.txt",
        authSys(2000, 2000),
      ).status,
    ).toBe(Nfsstat3.NFS3ERR_ACCES);
    expect(
      lookup(
        state,
        handleOf(state, "/export/docs"),
        "readme.txt",
        authSys(1000, 1000),
      ).status,
    ).toBe(Nfsstat3.NFS3_OK);
  });

  it("returns attributes with GETATTR", () => {
    const state = createDefaultServer();
    const { reader } = nfs(state, Nfs3Proc.GETATTR, (w) =>
      encodeGetattrArgs(w, {
        object: handleOf(state, "/export/docs/notes.txt"),
      }),
    );
    const result = decodeGetattrResult(reader!);
    expect(
      result.status === Nfsstat3.NFS3_OK && result.attributes,
    ).toMatchObject({ size: 34n, mode: 0o644, nlink: 1 });
  });

  it("caps READ at the server's maximum and reports eof only at the end", () => {
    const state = {
      ...createDefaultServer(),
      settings: { exports: ["/export"], maxRead: 512 },
    };
    const file = handleOf(state, "/export/docs/readme.txt");
    const size = resolvePath(state.fs, "/export/docs/readme.txt");
    const total = size.type === "file" ? size.data.length : 0;
    const first = read(state, file, 0n, 4096);
    expect(first).toMatchObject({
      status: Nfsstat3.NFS3_OK,
      count: 512,
      eof: false,
    });
    const last = read(state, file, BigInt(total - 10), 4096);
    expect(last).toMatchObject({
      status: Nfsstat3.NFS3_OK,
      count: 10,
      eof: true,
    });
    const beyond = read(state, file, BigInt(total + 100), 16);
    expect(beyond).toMatchObject({
      status: Nfsstat3.NFS3_OK,
      count: 0,
      eof: true,
    });
  });

  it("enforces read permission and refuses to READ a directory", () => {
    const state = createDefaultServer();
    expect(
      read(state, handleOf(state, "/export/private.txt"), 0n, 64).status,
    ).toBe(Nfsstat3.NFS3ERR_ACCES);
    expect(
      read(state, handleOf(state, "/export/private.txt"), 0n, 64, authSys(0, 0))
        .status,
    ).toBe(Nfsstat3.NFS3_OK);
    expect(read(state, handleOf(state, "/export/docs"), 0n, 64).status).toBe(
      Nfsstat3.NFS3ERR_INVAL,
    );
  });

  it("answers STALE for deleted or reused objects and BADHANDLE for foreign handles", () => {
    const state = createDefaultServer();
    const old = handleOf(state, "/export/docs/readme.txt");
    applyServerEdit(state, { kind: "delete", path: "/export/docs/readme.txt" });
    expect(read(state, old, 0n, 16)).toMatchObject({
      status: Nfsstat3.NFS3ERR_STALE,
    });
    applyServerEdit(state, {
      kind: "create",
      path: "/export/docs/readme.txt",
      type: "file",
      contents: "v2",
    });
    expect(read(state, old, 0n, 16)).toMatchObject({
      status: Nfsstat3.NFS3ERR_STALE,
    });
    expect(
      read(state, handleOf(state, "/export/docs/readme.txt"), 0n, 16),
    ).toMatchObject({ status: Nfsstat3.NFS3_OK });
    expect(read(state, fromHex("0102"), 0n, 16).status).toBe(
      Nfsstat3.NFS3ERR_BADHANDLE,
    );
  });

  it("refuses handles outside every export (server policy)", () => {
    const state = createDefaultServer();
    expect(read(state, handleOf(state, "/srv/backup.txt"), 0n, 16).status).toBe(
      Nfsstat3.NFS3ERR_ACCES,
    );
  });

  it("updates atime on READ", () => {
    const state = createDefaultServer();
    const node = resolvePath(state.fs, "/export/docs/notes.txt");
    const before = node.atime;
    read(state, handleOf(state, "/export/docs/notes.txt"), 0n, 16);
    expect(resolvePath(state.fs, "/export/docs/notes.txt").atime).not.toEqual(
      before,
    );
  });
});

describe("RPC-level errors", () => {
  it("answers unknown programs, versions and procedures", () => {
    const state = createDefaultServer();
    const wrongProgram = call(state, MOUNT_PORT, {
      program: NFS_PROGRAM,
      version: 3,
      procedure: 1,
    });
    expect(wrongProgram.header?.body).toMatchObject({
      status: "accepted",
      data: { stat: AcceptStat.PROG_UNAVAIL },
    });
    const wrongVersion = call(state, NFS_PORT, {
      program: NFS_PROGRAM,
      version: 2,
      procedure: 1,
    });
    expect(wrongVersion.header?.body).toMatchObject({
      data: { stat: AcceptStat.PROG_MISMATCH, mismatch: { low: 3, high: 3 } },
    });
    const readdir = call(state, NFS_PORT, {
      program: NFS_PROGRAM,
      version: 3,
      procedure: Nfs3Proc.READDIR,
    });
    expect(readdir.header?.body).toMatchObject({
      data: { stat: AcceptStat.PROC_UNAVAIL },
    });
    for (const refused of [wrongProgram, wrongVersion, readdir])
      expect(refused.result.dispatched).toBe(false);
  });

  it("answers GARBAGE_ARGS for truncated or overlong arguments", () => {
    const state = createDefaultServer();
    const truncated = nfs(state, Nfs3Proc.GETATTR, (w) =>
      w.uint32("length", 16),
    );
    expect(truncated.header?.body).toMatchObject({
      data: { stat: AcceptStat.GARBAGE_ARGS },
    });
    const trailing = nfs(state, Nfs3Proc.GETATTR, (w) => {
      encodeGetattrArgs(w, { object: handleOf(state, "/export") });
      w.uint32("extra", 0);
    });
    expect(trailing.header?.body).toMatchObject({
      data: { stat: AcceptStat.GARBAGE_ARGS },
    });
  });

  it("denies other RPC versions and malformed credentials", () => {
    const state = createDefaultServer();
    const v3 = dispatchCall(
      state,
      NFS_PORT,
      fromHex("00000007" + "00000000" + "00000003"),
    );
    const header = decodeReplyHeader(new XdrReader(v3.reply!));
    expect(header).toEqual({
      xid: 7,
      body: {
        status: "denied",
        data: { stat: RejectStat.RPC_MISMATCH, mismatch: { low: 2, high: 2 } },
      },
    });
    const badCred = dispatchCall(
      state,
      NFS_PORT,
      fromHex(
        "00000008" +
          "00000000" +
          "00000002" +
          "000186a3" +
          "00000003" +
          "00000001" +
          "00000001" +
          "00000004" +
          "00000000",
      ),
    );
    expect(decodeReplyHeader(new XdrReader(badCred.reply!)).body).toEqual({
      status: "denied",
      data: { stat: RejectStat.AUTH_ERROR, authStat: AuthStat.AUTH_BADCRED },
    });
  });

  it("drops records that are not calls without replying", () => {
    const state = createDefaultServer();
    const result = dispatchCall(state, NFS_PORT, fromHex("0000"));
    expect(result.reply).toBeUndefined();
    expect(result.status).toBe("dropped");
    expect(result.dispatched).toBe(false);
  });
});
