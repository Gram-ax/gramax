const SNIFF_BYTES = 8000;

export const isBinaryBuffer = (bytes: Uint8Array): boolean => bytes.subarray(0, SNIFF_BYTES).includes(0);
