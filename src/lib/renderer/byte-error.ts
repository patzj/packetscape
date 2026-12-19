import { XDR_UNIT, type XdrErrorCode } from "$lib/protocols/xdr";

export interface ByteError {
  readonly errorOffset?: number;
  readonly errorLength?: number;
}

// The decoder reports the start of the word for these field-level errors.
export function errorLength(code: XdrErrorCode): number {
  switch (code) {
    case "invalid-enum":
    case "invalid-bool":
    case "length-limit":
      return XDR_UNIT;
    default:
      return 1;
  }
}

export function isErrorByte(
  offset: number,
  { errorOffset, errorLength = 1 }: ByteError,
): boolean {
  return (
    errorOffset !== undefined &&
    offset >= errorOffset &&
    offset < errorOffset + errorLength
  );
}
