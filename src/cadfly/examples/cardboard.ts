import { BUILD } from "blockspression/src/language/types";
import { tagScript } from "./clearanceTag";
import type { ExampleSpec } from "./types";

/**
 * Clips that hold sheets of cardboard together, so that a box can be made from
 * cut pieces. Each clip is a small block with slots in it: a sheet's edge is
 * pushed into a slot and held there. Cardboard is soft and its thickness
 * varies, so each example prints a row of four clips whose slots are a little
 * wider each time, and the one that holds the cardboard you have is the one to
 * keep. The clips are written as scripts that take every size as an input, so
 * they can be used in other projects, and `card_t`, the thickness of the
 * cardboard, is the first thing to change.
 */

/**
 * The "Cardboard corner clip" example: a post for the corner of a box. Two
 * sheets meet at a right angle, and each has its edge pushed into its own
 * slot, in two neighbouring sides of the post. The bed holds four posts with
 * slots `gap_min`, then `gap_step` wider each time, than `card_t`, with one to
 * four pits in their tops to say which is which. Print it, try your cardboard
 * in each, and keep the clip that holds it firmly but goes on by hand. The
 * clips stand upright when printed, so the slots are open channels with
 * nothing to bridge. `corner_clip` makes one clip with a corner at the origin,
 * and `tag` makes the pits.
 */
export const cardboardCornerClip: ExampleSpec = {
  id: "cardboard-corner-clip",
  name: "Cardboard corner clip",
  description: "A corner post with two slots for cardboard, in four widths: print it, try your cardboard in each, and keep the one that fits.",
  explain: [
    { say: "Cardboard is a cheap way to build a box, but it is hard to join. This clip is a small post for the corner. Push the edge of one sheet into each of its two slots, and the sheets meet at a right angle." },
    { say: "card_t is how thick your cardboard is. This is the first thing to change, to fit your cardboard.", point: "field:card_t.value" },
    { say: "Cardboard is soft and its thickness changes a bit. So the example makes four clips in a row, each with a slot a little wider than the one before. You keep the one that fits your cardboard best.", point: "field:gap_step.value" },
    { say: "gap_min is the extra room in the first clip's slots, and gap_step is how much more each next clip has.", point: "field:gap_min.value" },
    { say: "depth is how far a sheet goes into its slot. wall is how thick the plastic is around the slots.", point: "field:depth.value" },
    { say: "build makes the row of four. Counter i goes from 0 to 3, and moves each clip along by pitch.", point: "field:repeat#1.counter" },
    { say: "Each time round, build calls the corner_clip script. It hands over the sizes, and a bigger gap for each next clip.", point: "block:use#1" },
    { say: "corner_clip makes one post. It is a square block with two slots cut in two neighbouring sides, one for each sheet.", point: "script:corner_clip" },
    { say: "The pits on top say which clip is which. One pit means the tightest slot and four pits the loosest.", point: "block:use#2" },
  ],
  scripts: [
    {
      text: `
        # how thick your cardboard is (3 mm is single wall corrugated), and the
        # room in the slots, from the first clip's to how much more each next one has
        set name=card_t value=3
        set name=gap_min value=0.1
        set name=gap_step value=0.1
        # how far a sheet goes into its slot, the wall around the slots, and how tall
        # the clip is (how much of a sheet's edge it holds)
        set name=depth value=12
        set name=wall value=2
        set name=length value=15
        # how far apart the clips are: wide enough for the widest
        set name=pitch value="2 * wall + card_t + gap_min + 3 * gap_step + depth + 6"
      `,
    },
    {
      name: BUILD,
      text: `
        repeat times=4 counter=i
          transform x="pitch * i"
            use name=corner_clip values="card_t, gap_min + gap_step * i, depth, wall, length, i + 1"
      `,
    },
    {
      name: "corner_clip",
      inputs: "card_t, gap, depth, wall, length, n",
      text: `
        # A clip for the corner of a box, for cardboard card_t thick. It is a square post,
        # length tall, with its corner at the origin and its sides along +x and +y. A slot
        # in the +x side takes the edge of a sheet that runs along +x, and a slot in the +y
        # side takes one that runs along +y. Each slot is card_t + gap wide and depth deep,
        # with a wall of plastic on the side of it that is not open and between the two
        # slots. The top has n round pits (none if n is 0) that say which clip of a row
        # this is.
        set name=slot value="card_t + gap"
        set name=side value="2 * wall + slot + depth"
        subtract name=corner_clip
          box name=post w=side d=side h=length x="side / 2" y="side / 2"
          box name="slot x" w="depth + 1" d=slot h="length + 2" x="side - depth / 2 + 0.5" y="wall + slot / 2" z=-1
          box name="slot y" w=slot d="depth + 1" h="length + 2" x="wall + slot / 2" y="side - depth / 2 + 0.5" z=-1
          transform x="side - depth / 2" y="side - depth / 2" z=length
            use name=tag values=n
      `,
    },
    tagScript,
  ],
};

/**
 * The "Cardboard T clip" example: a block that joins three sheets in a T, two
 * end to end in a line (a wall made of two pieces) and a third, at right
 * angles to them, for a divider. Each sheet has its edge pushed into its own
 * slot. The bed holds four clips with slots `gap_min`, then `gap_step` wider
 * each time, than `card_t`, with one to four pits in their tops to say which is
 * which. Like the corner clip, they stand upright when printed. `t_clip` makes
 * one clip with the line of the two end to end sheets along x, starting at the
 * origin, and `tag` makes the pits.
 */
export const cardboardTClip: ExampleSpec = {
  id: "cardboard-t-clip",
  name: "Cardboard T clip",
  description: "A T block with three slots for cardboard, four slot widths in a row: print it, try your cardboard in each, keep the one that fits.",
  explain: [
    { say: "This clip joins three sheets of cardboard in a T shape. Two sheets go end to end to make a wall, and the third stands out from the middle of the wall as a divider." },
    { say: "card_t is how thick your cardboard is. Change it to fit the cardboard you have.", point: "field:card_t.value" },
    { say: "Cardboard is soft and varies, so four clips are made in a row. Each has slots a little wider than the last, by gap_step. You keep the one that fits.", point: "field:gap_step.value" },
    { say: "depth is how far a sheet goes in, and wall is the thickness of the plastic between the slots.", point: "field:depth.value" },
    { say: "build makes the four clips with a repeat. Counter i moves each clip along by pitch, and picks its gap.", point: "field:repeat#1.counter" },
    { say: "It calls the t_clip script once each time round.", point: "block:use#1" },
    { say: "t_clip makes one clip. It is a block with three slots cut into it.", point: "script:t_clip" },
    { say: "Two slots, one in each end, hold the two sheets of the wall.", point: "group:slot left" },
    { say: "The third slot, in the middle of the side, holds the divider.", point: "group:slot up" },
    { say: "Pits on top, made by the tag script, tell the clips apart. Count them to know which slot size you like best.", point: "block:use#2" },
  ],
  scripts: [
    {
      text: `
        # how thick your cardboard is (3 mm is single wall corrugated), and the
        # room in the slots, from the first clip's to how much more each next one has
        set name=card_t value=3
        set name=gap_min value=0.1
        set name=gap_step value=0.1
        # how far a sheet goes into its slot, the wall around the slots, and how tall
        # the clip is (how much of a sheet's edge it holds)
        set name=depth value=12
        set name=wall value=2
        set name=length value=15
        # how far apart the clips are: wide enough for one, and some room
        set name=pitch value="2 * depth + 2 * wall + 6"
      `,
    },
    {
      name: BUILD,
      text: `
        repeat times=4 counter=i
          transform x="pitch * i"
            use name=t_clip values="card_t, gap_min + gap_step * i, depth, wall, length, i + 1"
      `,
    },
    {
      name: "t_clip",
      inputs: "card_t, gap, depth, wall, length, n",
      text: `
        # A clip that joins three sheets of cardboard card_t thick in a T. It is a block,
        # length tall, with its corner at the origin. Two slots in its sides, one on each
        # end, take the edges of two sheets that run along x, end to end. A third slot in
        # the +y side takes the edge of a sheet that runs along +y, in the middle. Each slot
        # is card_t + gap wide and depth deep, and there is a wall of plastic between the
        # slots. The top has n round pits (none if n is 0) that say which clip of a row
        # this is.
        set name=slot value="card_t + gap"
        set name=wide value="2 * depth + 2 * wall"
        set name=tall value="2 * wall + slot + depth"
        subtract name=t_clip
          box name=block w=wide d=tall h=length x="wide / 2" y="tall / 2"
          box name="slot left" w="depth + 1" d=slot h="length + 2" x="depth / 2 - 0.5" y="wall + slot / 2" z=-1
          box name="slot right" w="depth + 1" d=slot h="length + 2" x="wide - depth / 2 + 0.5" y="wall + slot / 2" z=-1
          box name="slot up" w=slot d="depth + 1" h="length + 2" x="wide / 2" y="tall - depth / 2 + 0.5" z=-1
          # the pits go in the solid corner above the left slot
          transform x="(wide - slot) / 4" y="tall - depth / 2" z=length
            use name=tag values=n
      `,
    },
    tagScript,
  ],
};
