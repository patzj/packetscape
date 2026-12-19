// The simulated server's in-memory file system. Functions here mutate the
// FileSystem they are given; the engine clones state before each change so
// that every recorded snapshot stays untouched.

export interface SimTime {
  readonly seconds: number;
  readonly nseconds: number;
}

interface NodeBase {
  readonly fileid: number;
  readonly generation: number;
  name: string;
  /** Parent directory's fileid; null only for the root. */
  parent: number | null;
  mode: number;
  uid: number;
  gid: number;
  atime: SimTime;
  mtime: SimTime;
  ctime: SimTime;
}

export interface FileNode extends NodeBase {
  readonly type: "file";
  data: Uint8Array;
}

export interface DirNode extends NodeBase {
  readonly type: "dir";
  readonly children: Map<string, number>;
}

export type FsNode = FileNode | DirNode;

export interface FileSystem {
  readonly fsid: number;
  readonly rootId: number;
  readonly nodes: Map<number, FsNode>;
  /**
   * Last generation used for each fileid, kept after deletion. Reusing a
   * fileid bumps its generation so handles to the old object can be told
   * apart from handles to the new one (server policy, like inode generations).
   */
  readonly generations: Map<number, number>;
  /** Freed fileids, reused lowest first. */
  readonly freeIds: number[];
  nextId: number;
}

export class FsError extends Error {
  override readonly name = "FsError";

  constructor(
    readonly code: "noent" | "notdir" | "exist" | "invalid",
    message: string,
  ) {
    super(message);
  }
}

/** Longest file name this server accepts (server policy). */
export const MAX_NAME_BYTES = 255;
/** Size reported for directories (server policy). */
export const DIRECTORY_SIZE = 4096;
/** Allocation unit used to report `used` bytes (server policy). */
export const BLOCK_SIZE = 4096;

export function createFileSystem(fsid: number, time: SimTime): FileSystem {
  const fs: FileSystem = {
    fsid,
    rootId: 1,
    nodes: new Map(),
    generations: new Map(),
    freeIds: [],
    nextId: 1,
  };
  const id = allocateFileId(fs);
  fs.nodes.set(id.fileid, {
    ...id,
    type: "dir",
    name: "",
    parent: null,
    mode: 0o755,
    uid: 0,
    gid: 0,
    atime: time,
    mtime: time,
    ctime: time,
    children: new Map(),
  });
  return fs;
}

/** Splits an absolute path into components, ignoring empty ones from repeated or trailing slashes. */
export function splitPath(path: string): string[] {
  if (!path.startsWith("/"))
    throw new FsError("invalid", `Path "${path}" is not absolute`);
  return path.split("/").filter((part) => part.length > 0);
}

export function normalizePath(path: string): string {
  return `/${splitPath(path).join("/")}`;
}

export function getNode(fs: FileSystem, fileid: number): FsNode | undefined {
  return fs.nodes.get(fileid);
}

export function root(fs: FileSystem): DirNode {
  const node = fs.nodes.get(fs.rootId);
  if (node?.type !== "dir")
    throw new Error("File system has no root directory");
  return node;
}

export function resolvePath(fs: FileSystem, path: string): FsNode {
  let node: FsNode = root(fs);
  for (const part of splitPath(path)) {
    if (node.type !== "dir")
      throw new FsError("notdir", `${pathOf(fs, node)} is not a directory`);
    const childId: number | undefined = node.children.get(part);
    const child: FsNode | undefined =
      childId === undefined ? undefined : fs.nodes.get(childId);
    if (!child)
      throw new FsError(
        "noent",
        `${joinPath(pathOf(fs, node), part)} does not exist`,
      );
    node = child;
  }
  return node;
}

export function pathOf(fs: FileSystem, node: FsNode): string {
  const parts: string[] = [];
  let current: FsNode | undefined = node;
  while (current && current.parent !== null) {
    parts.unshift(current.name);
    current = fs.nodes.get(current.parent);
  }
  return `/${parts.join("/")}`;
}

export function joinPath(dir: string, name: string): string {
  return dir === "/" ? `/${name}` : `${dir}/${name}`;
}

/** Whether `node` is `ancestor` or lies beneath it. */
export function isWithin(
  fs: FileSystem,
  node: FsNode,
  ancestor: FsNode,
): boolean {
  let current: FsNode | undefined = node;
  while (current) {
    if (current.fileid === ancestor.fileid) return true;
    current =
      current.parent === null ? undefined : fs.nodes.get(current.parent);
  }
  return false;
}

export function validateName(name: string): void {
  if (
    name.length === 0 ||
    name === "." ||
    name === ".." ||
    name.includes("/")
  ) {
    throw new FsError("invalid", `"${name}" is not a valid file name`);
  }
  if (new TextEncoder().encode(name).length > MAX_NAME_BYTES) {
    throw new FsError(
      "invalid",
      `File names are limited to ${MAX_NAME_BYTES} bytes`,
    );
  }
}

export interface NewNode {
  readonly type: "file" | "dir";
  readonly mode: number;
  readonly uid: number;
  readonly gid: number;
  readonly data?: Uint8Array;
}

export function createNode(
  fs: FileSystem,
  path: string,
  spec: NewNode,
  time: SimTime,
): FsNode {
  const parts = splitPath(path);
  const name = parts.pop();
  if (name === undefined)
    throw new FsError("exist", "The root directory already exists");
  validateName(name);
  const parent = resolvePath(fs, `/${parts.join("/")}`);
  if (parent.type !== "dir")
    throw new FsError("notdir", `${pathOf(fs, parent)} is not a directory`);
  if (parent.children.has(name))
    throw new FsError("exist", `${path} already exists`);
  const id = allocateFileId(fs);
  const base = {
    ...id,
    name,
    parent: parent.fileid,
    mode: spec.mode,
    uid: spec.uid,
    gid: spec.gid,
  };
  const times = { atime: time, mtime: time, ctime: time };
  const node: FsNode =
    spec.type === "dir"
      ? { ...base, ...times, type: "dir", children: new Map() }
      : {
          ...base,
          ...times,
          type: "file",
          data: spec.data ?? new Uint8Array(0),
        };
  fs.nodes.set(node.fileid, node);
  parent.children.set(name, node.fileid);
  touchModified(parent, time);
  return node;
}

/** Removes `path` and everything beneath it, freeing their fileids for reuse. */
export function removeNode(fs: FileSystem, path: string, time: SimTime): void {
  const node = resolvePath(fs, path);
  if (node.parent === null)
    throw new FsError("invalid", "The root directory cannot be removed");
  const parent = fs.nodes.get(node.parent);
  if (parent?.type !== "dir") throw new Error(`Parent of ${path} is missing`);
  parent.children.delete(node.name);
  touchModified(parent, time);
  freeSubtree(fs, node);
}

export function renameNode(
  fs: FileSystem,
  from: string,
  to: string,
  time: SimTime,
): void {
  const node = resolvePath(fs, from);
  if (node.parent === null)
    throw new FsError("invalid", "The root directory cannot be renamed");
  const parts = splitPath(to);
  const name = parts.pop();
  if (name === undefined)
    throw new FsError("invalid", "Cannot rename to the root directory");
  validateName(name);
  const target = resolvePath(fs, `/${parts.join("/")}`);
  if (target.type !== "dir")
    throw new FsError("notdir", `${pathOf(fs, target)} is not a directory`);
  if (target.children.has(name))
    throw new FsError("exist", `${to} already exists`);
  if (isWithin(fs, target, node))
    throw new FsError("invalid", `${from} cannot move inside itself`);
  const oldParent = fs.nodes.get(node.parent);
  if (oldParent?.type !== "dir")
    throw new Error(`Parent of ${from} is missing`);
  oldParent.children.delete(node.name);
  target.children.set(name, node.fileid);
  node.name = name;
  node.parent = target.fileid;
  node.ctime = time;
  touchModified(oldParent, time);
  touchModified(target, time);
}

export function writeFile(
  fs: FileSystem,
  path: string,
  data: Uint8Array,
  time: SimTime,
): void {
  const node = resolvePath(fs, path);
  if (node.type !== "file")
    throw new FsError("invalid", `${path} is a directory`);
  node.data = data;
  touchModified(node, time);
}

export function setOwnership(
  fs: FileSystem,
  path: string,
  change: { mode: number; uid: number; gid: number },
  time: SimTime,
): void {
  const node = resolvePath(fs, path);
  node.mode = change.mode & 0o7777;
  node.uid = change.uid;
  node.gid = change.gid;
  node.ctime = time;
}

export function listChildren(fs: FileSystem, dir: DirNode): FsNode[] {
  return [...dir.children.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([, id]) => fs.nodes.get(id) ?? []);
}

function touchModified(node: FsNode, time: SimTime): void {
  node.mtime = time;
  node.ctime = time;
}

function allocateFileId(fs: FileSystem): {
  fileid: number;
  generation: number;
} {
  const fileid = fs.freeIds.shift() ?? fs.nextId++;
  const generation = (fs.generations.get(fileid) ?? 0) + 1;
  fs.generations.set(fileid, generation);
  return { fileid, generation };
}

function freeSubtree(fs: FileSystem, node: FsNode): void {
  if (node.type === "dir") {
    for (const childId of node.children.values()) {
      const child = fs.nodes.get(childId);
      if (child) freeSubtree(fs, child);
    }
  }
  fs.nodes.delete(node.fileid);
  fs.freeIds.push(node.fileid);
  fs.freeIds.sort((a, b) => a - b);
}
