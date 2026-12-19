// ONC RPC version 2 constants (RFC 5531 §9 and Appendix A).

export const RPC_VERSION = 2;

export const MsgType = { CALL: 0, REPLY: 1 } as const;
export const MSG_TYPE_NAMES = { 0: "CALL", 1: "REPLY" } as const;

export const ReplyStat = { MSG_ACCEPTED: 0, MSG_DENIED: 1 } as const;
export const REPLY_STAT_NAMES = { 0: "MSG_ACCEPTED", 1: "MSG_DENIED" } as const;

export const AcceptStat = {
  SUCCESS: 0,
  PROG_UNAVAIL: 1,
  PROG_MISMATCH: 2,
  PROC_UNAVAIL: 3,
  GARBAGE_ARGS: 4,
  SYSTEM_ERR: 5,
} as const;
export type AcceptStat = (typeof AcceptStat)[keyof typeof AcceptStat];
export const ACCEPT_STAT_NAMES: Readonly<Record<number, string>> = {
  0: "SUCCESS",
  1: "PROG_UNAVAIL",
  2: "PROG_MISMATCH",
  3: "PROC_UNAVAIL",
  4: "GARBAGE_ARGS",
  5: "SYSTEM_ERR",
};

export const RejectStat = { RPC_MISMATCH: 0, AUTH_ERROR: 1 } as const;
export const REJECT_STAT_NAMES = {
  0: "RPC_MISMATCH",
  1: "AUTH_ERROR",
} as const;

export const AuthStat = {
  AUTH_OK: 0,
  AUTH_BADCRED: 1,
  AUTH_REJECTEDCRED: 2,
  AUTH_BADVERF: 3,
  AUTH_REJECTEDVERF: 4,
  AUTH_TOOWEAK: 5,
  AUTH_INVALIDRESP: 6,
  AUTH_FAILED: 7,
  AUTH_KERB_GENERIC: 8,
  AUTH_TIMEEXPIRE: 9,
  AUTH_TKT_FILE: 10,
  AUTH_DECODE: 11,
  AUTH_NET_ADDR: 12,
  RPCSEC_GSS_CREDPROBLEM: 13,
  RPCSEC_GSS_CTXPROBLEM: 14,
} as const;
export type AuthStat = (typeof AuthStat)[keyof typeof AuthStat];
export const AUTH_STAT_NAMES: Readonly<Record<number, string>> =
  Object.fromEntries(
    Object.entries(AuthStat).map(([name, value]) => [value, name]),
  );

/**
 * Authentication flavors are assigned by IANA (RFC 5531 Appendix C), so a
 * decoder must accept flavors it does not know; these are the ones named here.
 */
export const AuthFlavor = {
  AUTH_NONE: 0,
  AUTH_SYS: 1,
  AUTH_SHORT: 2,
  AUTH_DH: 3,
  RPCSEC_GSS: 6,
} as const;
export const AUTH_FLAVOR_NAMES: Readonly<Record<number, string>> = {
  0: "AUTH_NONE",
  1: "AUTH_SYS",
  2: "AUTH_SHORT",
  3: "AUTH_DH",
  6: "RPCSEC_GSS",
};

/** `opaque body<400>` in opaque_auth (RFC 5531 §8.2). */
export const MAX_AUTH_BYTES = 400;
/** `string machinename<255>` in authsys_parms (RFC 5531 Appendix A). */
export const AUTH_SYS_MAX_MACHINE_NAME = 255;
/** `unsigned int gids<16>` in authsys_parms (RFC 5531 Appendix A). */
export const AUTH_SYS_MAX_GIDS = 16;
