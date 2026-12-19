import { enumLabel, XdrError, type XdrReader, type XdrWriter } from "../xdr";
import {
  AUTH_FLAVOR_NAMES,
  AUTH_SYS_MAX_GIDS,
  AUTH_SYS_MAX_MACHINE_NAME,
  AuthFlavor,
  MAX_AUTH_BYTES,
} from "./constants";

/** authsys_parms (RFC 5531 Appendix A). */
export interface AuthSysParams {
  readonly stamp: number;
  readonly machineName: string;
  readonly uid: number;
  readonly gid: number;
  readonly gids: readonly number[];
}

export type OpaqueAuth =
  | { readonly kind: "none" }
  | { readonly kind: "sys"; readonly params: AuthSysParams }
  | {
      readonly kind: "other";
      readonly flavor: number;
      readonly body: Uint8Array;
    };

export const AUTH_NONE: OpaqueAuth = { kind: "none" };

/** The credential body did not decode as its flavor requires. */
export class CredentialError extends Error {
  override readonly name = "CredentialError";

  constructor(readonly xdrError: XdrError) {
    super(`Malformed credential: ${xdrError.message}`);
  }
}

export function flavorOf(auth: OpaqueAuth): number {
  switch (auth.kind) {
    case "none":
      return AuthFlavor.AUTH_NONE;
    case "sys":
      return AuthFlavor.AUTH_SYS;
    case "other":
      return auth.flavor;
  }
}

/** opaque_auth: a flavor and an opaque body of up to 400 bytes (RFC 5531 §8.2). */
export function encodeOpaqueAuth(
  w: XdrWriter,
  name: string,
  auth: OpaqueAuth,
): void {
  w.struct(name, "opaque_auth", () => {
    const flavor = flavorOf(auth);
    w.enumeration(
      "flavor",
      "auth_flavor",
      flavor,
      enumLabel(AUTH_FLAVOR_NAMES, flavor),
    );
    switch (auth.kind) {
      case "none":
        // RFC 5531 §10.1 recommends a zero-length body for AUTH_NONE.
        w.opaque("body", "opaque<400>", new Uint8Array(0), MAX_AUTH_BYTES);
        break;
      case "sys":
        w.opaqueWith("body", "authsys_parms", MAX_AUTH_BYTES, () =>
          encodeAuthSys(w, auth.params),
        );
        break;
      case "other":
        w.opaque("body", "opaque<400>", auth.body, MAX_AUTH_BYTES);
        break;
    }
  });
}

/**
 * Decodes opaque_auth. A malformed AUTH_SYS body raises CredentialError so a
 * server can answer AUTH_BADCRED instead of treating the whole call as garbage.
 */
export function decodeOpaqueAuth(r: XdrReader, name: string): OpaqueAuth {
  return r.struct(
    name,
    "opaque_auth",
    () => {
      // auth_flavor is open-ended (RFC 5531 Appendix C), so unknown values are kept, not rejected.
      const flavor = r.int32("flavor", "auth_flavor", (v) =>
        enumLabel(AUTH_FLAVOR_NAMES, v),
      );
      if (flavor === AuthFlavor.AUTH_SYS) {
        try {
          return {
            kind: "sys",
            params: r.opaqueWith("body", "authsys_parms", MAX_AUTH_BYTES, () =>
              decodeAuthSys(r),
            ),
          };
        } catch (error) {
          if (error instanceof XdrError) throw new CredentialError(error);
          throw error;
        }
      }
      const body = r.opaque("body", "opaque<400>", MAX_AUTH_BYTES);
      return flavor === AuthFlavor.AUTH_NONE
        ? AUTH_NONE
        : { kind: "other", flavor, body };
    },
    (auth) => enumLabel(AUTH_FLAVOR_NAMES, flavorOf(auth)),
  );
}

function encodeAuthSys(w: XdrWriter, params: AuthSysParams): void {
  w.uint32("stamp", params.stamp);
  w.string(
    "machinename",
    "string<255>",
    params.machineName,
    AUTH_SYS_MAX_MACHINE_NAME,
  );
  w.uint32("uid", params.uid);
  w.uint32("gid", params.gid);
  w.array("gids", "unsigned int<16>", params.gids, AUTH_SYS_MAX_GIDS, (gid) =>
    w.uint32("gid", gid),
  );
}

function decodeAuthSys(r: XdrReader): AuthSysParams {
  const stamp = r.uint32("stamp");
  const machineName = r.string(
    "machinename",
    "string<255>",
    AUTH_SYS_MAX_MACHINE_NAME,
  );
  const uid = r.uint32("uid");
  const gid = r.uint32("gid");
  const gids = r.array("gids", "unsigned int<16>", AUTH_SYS_MAX_GIDS, () =>
    r.uint32("gid"),
  );
  return { stamp, machineName, uid, gid, gids };
}
