export type XdrErrorCode =
  | "short-buffer"
  | "nonzero-padding"
  | "length-limit"
  | "invalid-bool"
  | "invalid-enum"
  | "invalid-string"
  | "length-mismatch"
  | "trailing-bytes"
  | "value-range";

/** A failure to encode or decode XDR, with the byte offset where it occurred. */
export class XdrError extends Error {
  override readonly name = "XdrError";

  constructor(
    readonly code: XdrErrorCode,
    readonly offset: number,
    message: string,
  ) {
    super(`${message} at offset ${offset}`);
  }
}
