import { enumLabel, type XdrReader, type XdrWriter } from "../xdr";

// Port Mapper program, version 2 (RFC 1833 §3).

export const PMAP_PROGRAM = 100000;
export const PMAP_VERSION = 2;
/** The port mapper listens on port 111 (RFC 1833 §3). */
export const PMAP_PORT = 111;

export const PmapProc = {
  NULL: 0,
  SET: 1,
  UNSET: 2,
  GETPORT: 3,
  DUMP: 4,
  CALLIT: 5,
} as const;

export const IPPROTO_TCP = 6;
export const IPPROTO_UDP = 17;
export const PROTOCOL_NAMES: Readonly<Record<number, string>> = {
  6: "IPPROTO_TCP",
  17: "IPPROTO_UDP",
};

/** struct mapping (RFC 1833 §3.1). GETPORT ignores the port field. */
export interface Mapping {
  readonly program: number;
  readonly version: number;
  readonly protocol: number;
  readonly port: number;
}

/** GETPORT returns port 0 when the program is not registered (RFC 1833 §3.2). */
export const PORT_NOT_REGISTERED = 0;

export function encodeMapping(
  w: XdrWriter,
  name: string,
  mapping: Mapping,
): void {
  w.struct(name, "mapping", () => {
    w.uint32("prog", mapping.program);
    w.uint32("vers", mapping.version);
    w.uint32(
      "prot",
      mapping.protocol,
      "unsigned int",
      enumLabel(PROTOCOL_NAMES, mapping.protocol),
    );
    w.uint32("port", mapping.port);
  });
}

export function decodeMapping(r: XdrReader, name: string): Mapping {
  return r.struct(name, "mapping", () => ({
    program: r.uint32("prog"),
    version: r.uint32("vers"),
    protocol: r.uint32("prot", "unsigned int", (v) =>
      enumLabel(PROTOCOL_NAMES, v),
    ),
    port: r.uint32("port"),
  }));
}

export function encodeGetportResult(w: XdrWriter, port: number): void {
  w.uint32(
    "port",
    port,
    "unsigned int",
    port === PORT_NOT_REGISTERED ? "0 (not registered)" : String(port),
  );
}

export function decodeGetportResult(r: XdrReader): number {
  return r.uint32("port", "unsigned int", (v) =>
    v === PORT_NOT_REGISTERED ? "0 (not registered)" : String(v),
  );
}
