// File handle layout used by the simulated server. RFC 1813 §2.5 leaves the
// handle opaque to clients, so this format is server policy: 16 bytes holding
// the file system id, the fileid and the fileid's generation.

export const HANDLE_BYTES = 16;

export interface HandleContents {
  readonly fsid: number;
  readonly fileid: number;
  readonly generation: number;
}

export function encodeHandle(contents: HandleContents): Uint8Array {
  const bytes = new Uint8Array(HANDLE_BYTES);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, contents.fsid);
  view.setBigUint64(4, BigInt(contents.fileid));
  view.setUint32(12, contents.generation);
  return bytes;
}

/** Returns undefined for bytes that cannot be one of this server's handles. */
export function decodeHandle(bytes: Uint8Array): HandleContents | undefined {
  if (bytes.length !== HANDLE_BYTES) return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fileid = view.getBigUint64(4);
  if (fileid > BigInt(Number.MAX_SAFE_INTEGER)) return undefined;
  return {
    fsid: view.getUint32(0),
    fileid: Number(fileid),
    generation: view.getUint32(12),
  };
}
