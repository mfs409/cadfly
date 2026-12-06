/**
 * The version of a built folder: a short name that is the same for the same
 * files and different if any file differs, which the service worker uses to
 * tell one deployment's files from another's.
 */
import crypto from "node:crypto";

/**
 * Hash some bytes or text into hex.
 *
 * @param data What to hash.
 */
export const hashOf = (data) => crypto.createHash("sha256").update(data).digest("hex");

/**
 * The version of a set of files: it depends on every path and on every file's
 * content, and not on the order the files are given in.
 *
 * @param files The files: their paths from the built folder, and their
 *              contents.
 * @returns Twelve hex digits.
 */
export function versionOf(files) {
  return hashOf(
    Object.keys(files)
      .sort()
      .map((path) => `${path}\n${hashOf(files[path])}\n`)
      .join(""),
  ).slice(0, 12);
}
