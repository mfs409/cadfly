import type { ScriptText } from "./types";

/**
 * The script that labels a part in a row of clearance copies. A joint example
 * can print a row of the same joint at several clearances; the copies look alike
 * once printed, so each part that depends on the clearance gets pits (one for
 * the first copy, two for the second, and so on) cut into a flat face.
 */

/**
 * `tag`: `n` round pits in a row along x, centered on the origin, to be cut out
 * of a part. Put the origin on the flat face the pits go into: they reach
 * 0.6 mm either side of it, so they are 0.6 mm deep in the part. With `n` of 0
 * (what the examples give when they are not a row), the one pit it must make is
 * put far away, so it cuts nothing.
 */
export const tagScript: ScriptText = {
  name: "tag",
  inputs: "n",
  text: `
        # n round pits in a row along x, centered on the origin, reaching 0.6 mm
        # either side of the origin's level, so a face there gets pits 0.6 mm deep.
        # They show which copy of a row a printed part is: one pit for the first,
        # two for the second, and so on. If n is 0 the one pit this has to make is
        # put 1000 mm below, so it cuts nothing.
        set name=count value="max(n, 1)"
        union name=pits
          repeat times=count counter=i
            cylinder name=pit r=0.8 h=1.2 x="(i - (count - 1) / 2) * 2.6" z="-0.6 - 1000 * (1 - min(n, 1))"
      `,
};
