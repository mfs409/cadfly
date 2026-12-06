import { beforeEach, describe, expect, test } from "vitest";
import { FileMenu } from "../src/cadfly/app/fileMenu";
import { type StlFiles, addStlFile } from "../src/cadfly/language/files";

/*
 * The menu of the project's STL files as plain data, with real STL files:
 * what it lists, what choosing, removing and importing do, and what it says
 * about a file that is no good.
 */

/** A binary STL of a tetrahedron this big: four triangles. */
function tetra(size: number): ArrayBuffer {
  const triangles = [
    [[0, 0, 0], [0, size, 0], [size, 0, 0]],
    [[0, 0, 0], [size, 0, 0], [0, 0, size]],
    [[0, 0, 0], [0, 0, size], [0, size, 0]],
    [[size, 0, 0], [0, size, 0], [0, 0, size]],
  ];
  const buffer = new ArrayBuffer(84 + 50 * triangles.length);
  const view = new DataView(buffer);
  view.setUint32(80, triangles.length, true);
  triangles.forEach((t, i) => t.flat().forEach((v, n) => view.setFloat32(84 + 50 * i + 12 + 4 * n, v, true)));
  return buffer;
}

/** A file as the file chooser gives it. */
const file = (name: string, bytes: ArrayBuffer | string) => new File([bytes], name);

/** The project's STL files, as the menu changes them. */
let files: StlFiles;
/** The names of the files that a block uses. */
let used: Set<string>;
/** The messages the menu asked to have shown. */
let notices: string[];
/** The names of the files that were chosen. */
let picked: string[];
/** How often the menu asked to be drawn again. */
let changes: number;
/** The menu being checked. */
let menu: FileMenu;

beforeEach(() => {
  files = addStlFile(addStlFile({}, "small.stl", tetra(5)).files, "big.stl", tetra(20)).files;
  used = new Set(["big.stl"]);
  notices = [];
  picked = [];
  changes = 0;
  menu = new FileMenu({ files: () => files, setFiles: (next) => void (files = next), inUse: () => used, notify: (m) => void notices.push(m), changed: () => void changes++ });
});

describe("the file menu as data", () => {
  test("is closed until it is shown, and says what the field names", () => {
    expect(menu.view()).toBeUndefined();
    menu.show("small.stl", (n) => void picked.push(n));
    expect(menu.view()?.current).toBe("small.stl");
    expect(changes).toBe(1);
  });

  test("lists the files with their sizes, and which a block uses", () => {
    menu.show("", () => {});
    expect(menu.view()!.files).toEqual([
      { name: "small.stl", triangles: "4", size: "5 x 5 x 5", used: false },
      { name: "big.stl", triangles: "4", size: "20 x 20 x 20", used: true },
    ]);
  });

  test("choosing a file hands it on and closes the menu", () => {
    menu.show("", (n) => void picked.push(n));
    menu.pick("big.stl");
    expect(picked).toEqual(["big.stl"]);
    expect(menu.view()).toBeUndefined();
  });

  test("removes a file nothing uses, and never one that a block uses", () => {
    menu.show("", () => {});
    menu.remove("big.stl");
    expect(Object.keys(files)).toEqual(["small.stl", "big.stl"]);
    menu.remove("small.stl");
    expect(Object.keys(files)).toEqual(["big.stl"]);
    expect(menu.view()!.files.map((f) => f.name)).toEqual(["big.stl"]);
  });

  test("an imported file is added and chosen", async () => {
    menu.show("", (n) => void picked.push(n));
    await menu.importFile(file("new.stl", tetra(8)));
    expect(Object.keys(files)).toContain("new.stl");
    expect(picked).toEqual(["new.stl"]);
    expect(notices).toEqual([]);
    expect(menu.view()).toBeUndefined();
  });

  test("a file with the name of one the project has replaces it, and the person is told", async () => {
    menu.show("", (n) => void picked.push(n));
    await menu.importFile(file("small.stl", tetra(9)));
    expect(picked).toEqual(["small.stl"]);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toContain("small.stl");
  });

  test("a file that is no good is said to be wrong, the menu stays, and the next thing done clears it", async () => {
    menu.show("", (n) => void picked.push(n));
    await menu.importFile(file("bad.stl", "nope"));
    expect(menu.view()!.problem).toMatch(/bad\.stl/);
    expect(picked).toEqual([]);
    menu.remove("small.stl");
    expect(menu.view()!.problem).toBe("");
  });

  test("importing into a menu that is closed does nothing", async () => {
    await menu.importFile(file("new.stl", tetra(8)));
    expect(Object.keys(files)).not.toContain("new.stl");
  });
});
