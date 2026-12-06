/** Hash some bytes or text into hex. */
export function hashOf(data: string | Uint8Array): string;

/** The version of a set of files, by path from the built folder: twelve hex digits. */
export function versionOf(files: Record<string, string | Uint8Array>): string;
