import { AUTH_FLAVOR_NAMES } from "../rpc";
import { enumLabel, type XdrReader, type XdrWriter } from "../xdr";

// MOUNT protocol, version 3 (RFC 1813 Appendix I).

export const MOUNT_PROGRAM = 100005;
export const MOUNT_V3 = 3;

export const MountProc3 = {
  NULL: 0,
  MNT: 1,
  DUMP: 2,
  UMNT: 3,
  UMNTALL: 4,
  EXPORT: 5,
} as const;

/** Maximum bytes in a dirpath. */
export const MNTPATHLEN = 1024;
/** Maximum bytes in a fhandle3. */
export const FHSIZE3 = 64;
/** `int auth_flavors<>` has no declared bound; XDR's implicit one is 2^32 - 1. */
const UNBOUNDED = 0xffff_ffff;

export const MountStat3 = {
  MNT3_OK: 0,
  MNT3ERR_PERM: 1,
  MNT3ERR_NOENT: 2,
  MNT3ERR_IO: 5,
  MNT3ERR_ACCES: 13,
  MNT3ERR_NOTDIR: 20,
  MNT3ERR_INVAL: 22,
  MNT3ERR_NAMETOOLONG: 63,
  MNT3ERR_NOTSUPP: 10004,
  MNT3ERR_SERVERFAULT: 10006,
} as const;
export type MountStat3 = (typeof MountStat3)[keyof typeof MountStat3];
export const MOUNT_STAT_NAMES: Readonly<Record<number, string>> =
  Object.fromEntries(
    Object.entries(MountStat3).map(([name, value]) => [value, name]),
  );

export type MntResult =
  | {
      readonly status: typeof MountStat3.MNT3_OK;
      readonly fhandle: Uint8Array;
      readonly authFlavors: readonly number[];
    }
  | { readonly status: Exclude<MountStat3, typeof MountStat3.MNT3_OK> };

/** MNT's argument is a dirpath, `string dirpath<MNTPATHLEN>`. */
export function encodeMntArgs(w: XdrWriter, dirpath: string): void {
  w.string("dirpath", "dirpath", dirpath, MNTPATHLEN);
}

export function decodeMntArgs(r: XdrReader): string {
  return r.string("dirpath", "dirpath", MNTPATHLEN);
}

/** mountres3: a status, and on MNT3_OK a file handle and accepted auth flavors. */
export function encodeMntResult(w: XdrWriter, result: MntResult): void {
  w.enumeration(
    "fhs_status",
    "mountstat3",
    result.status,
    enumLabel(MOUNT_STAT_NAMES, result.status),
  );
  if (result.status !== MountStat3.MNT3_OK) return;
  w.struct("mountinfo", "mountres3_ok", () => {
    w.opaque("fhandle", "fhandle3", result.fhandle, FHSIZE3);
    w.array("auth_flavors", "int<>", result.authFlavors, UNBOUNDED, (flavor) =>
      w.int32("flavor", flavor, "int", enumLabel(AUTH_FLAVOR_NAMES, flavor)),
    );
  });
}

export function decodeMntResult(r: XdrReader): MntResult {
  const status = r.enumeration(
    "fhs_status",
    "mountstat3",
    MOUNT_STAT_NAMES,
  ) as MountStat3;
  if (status !== MountStat3.MNT3_OK) return { status };
  return r.struct("mountinfo", "mountres3_ok", () => ({
    status,
    fhandle: r.opaque("fhandle", "fhandle3", FHSIZE3),
    authFlavors: r.array("auth_flavors", "int<>", UNBOUNDED, () =>
      r.int32("flavor", "int", (v) => enumLabel(AUTH_FLAVOR_NAMES, v)),
    ),
  }));
}
