/**
 * The names of the files that the page loads when it starts or needs them. A
 * built page carries a list that says which file each plain name (`lib.js`)
 * has become, so that a file that changes has a new name, and a page and the
 * files it loads always agree. Where there is no list (the working server,
 * tests, Node) a plain name stands for itself.
 */

/** The id of the element in the page that holds the list, as JSON. */
export const FILES_ELEMENT_ID = "cadfly-files";

/** Which file each plain name has become, by plain name. */
export type FileList = Readonly<Record<string, string>>;

/**
 * Read a file list. Text that is not a list (nothing, bad JSON, anything but
 * an object of text) gives an empty one, so that a page without a list works
 * with plain names.
 *
 * @param text The content of the element that holds the list, if there is one.
 */
export function parseFileList(text: string | null | undefined): FileList {
  if (!text) return {};
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return {};
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  const list: Record<string, string> = {};
  for (const [name, file] of Object.entries(value)) if (typeof file === "string") list[name] = file;
  return list;
}

/**
 * The address of a file, for a page at `base`. The file is next to the page,
 * under the name the list gives, or under the plain name if the list does not
 * have it. The address works at any depth on a server, because it is built
 * from where the page is.
 *
 * @param name The plain name, such as `engine.bundle.js`.
 * @param list The page's file list.
 * @param base The address the page was loaded from, such as
 *             `document.baseURI`. Without one the address stays relative.
 */
export function fileAddress(name: string, list: FileList, base?: string): string {
  const file = Object.hasOwn(list, name) ? list[name] : name;
  return base ? new URL(file, base).href : `./${file}`;
}

/**
 * The address of a file, from the list that the page carries. Outside a page
 * the plain name is used, relative.
 *
 * @param name The plain name, such as `webllm.bundle.js`.
 */
export function pageFileAddress(name: string): string {
  if (typeof document === "undefined") return fileAddress(name, {});
  const list = parseFileList(document.getElementById(FILES_ELEMENT_ID)?.textContent);
  return fileAddress(name, list, document.baseURI);
}
