import { BUILD } from "blockspression/src/language/types";
import { tagScript } from "./clearanceTag";
import type { ExampleSpec } from "./types";

/**
 * Examples of joints that print in one piece or fit together. Each joint is
 * written as scripts that take the joint's dimensions as inputs (a script that
 * makes the shape to cut away, and one that makes the matching part), so that
 * adding the example to a project gives pieces that can be used on its own
 * parts. `build` is a small demonstration that uses them on two example parts,
 * with dimensions to adjust for the printer.
 */

/**
 * The "Dowel joint" example: a hidden joint. Two blocks each have a hole, and
 * a dowel sits in both. The blocks are pulled apart by `explode` so that the
 * parts can be seen; with explode at 0 the dowel is inside, out of sight.
 * `dowel_hole` cuts a hole that is a little wider than the dowel, and
 * `dowel_pin` makes the dowel.
 */
export const dowelJoint: ExampleSpec = {
  id: "dowel-joint",
  name: "Dowel joint",
  description: "A hidden joint: a dowel sits in a hole in each block. Set explode to 0 and it disappears inside.",
  explain: [
    { say: "A dowel is a short round peg. Here it joins two blocks: a hole is cut in each block and the peg sits half in one and half in the other. Once the blocks are pushed together you cannot see the peg at all. Furniture makers use this trick to hold wood together." },
    { say: "The pieces are pulled apart by explode so you can see them. Set it to 0 and the top block drops down onto the bottom one, hiding the peg inside.", point: "field:explode.value" },
    { say: "dowel is how wide the peg is, measured from its middle to its edge.", point: "field:dowel.value" },
    { say: "slack is a little extra room. Each hole is wider than the peg by this much, because a printer is not perfect and a peg that fits exactly would get stuck.", point: "field:slack.value" },
    { say: "length is how long the peg is. depth is how deep each hole goes. It is set to a bit more than half of length, so the peg fits even though it sticks into both blocks.", point: "field:depth.value" },
    { say: "Each block is a box with a hole taken out of it. A subtract block starts with its first shape and cuts away every shape after it.", point: "group:lower block" },
    { say: "The hole shape is made by a script called dowel_hole. It is just a tall round cylinder that is a little wider than the peg. It goes one extra bit past the top face so the cut opens cleanly.", point: "script:dowel_hole" },
    { say: "The top block is the same box, lifted by explode, and it uses the same dowel_hole script. Its hole starts at its bottom face and goes up into it.", point: "group:upper block" },
    { say: "The peg is made by a script called dowel_pin. It is one cylinder, placed so that half of it is in the lower hole and half is in the upper hole.", point: "script:dowel_pin" },
  ],
  scripts: [
    {
      text: `
        set name=size value=30
        set name=tall value=15
        set name=dowel value=3
        set name=slack value=0.2
        set name=length value=16
        set name=explode value=10
        # each hole is a little deeper than half the dowel
        set name=depth value="length / 2 + 0.5"
      `,
    },
    {
      name: BUILD,
      text: `
        subtract name="lower block"
          box w=size d=size h=tall
          use name=dowel_hole values="dowel, slack, depth, tall - depth"
        subtract name="upper block"
          box w=size d=size h=tall z="tall + explode"
          use name=dowel_hole values="dowel, slack, depth, tall + explode - 1"
        use name=dowel_pin values="dowel, length, tall + explode / 2 - length / 2"
      `,
    },
    {
      name: "dowel_hole",
      inputs: "dowel, slack, depth, z",
      text: `
        # Cut this out of a part: a hole for a dowel of radius dowel, widened by
        # slack all round. It starts at height z and is depth deep, with 1 more
        # so that it opens cleanly through the face it starts in.
        cylinder name=hole r="dowel + slack" h="depth + 1" z=z
      `,
    },
    {
      name: "dowel_pin",
      inputs: "dowel, length, z",
      text: `
        # A dowel of radius dowel and the given length, whose bottom is at height z.
        cylinder name=pin r=dowel h=length z=z
      `,
    },
  ],
};

/**
 * The "Magnet pocket" example: another hidden joint. Two plates have pockets
 * that face each other, and a magnet sits in each; once the plates meet
 * (explode at 0) the magnets are inside and the joint cannot be seen.
 * `magnet_pocket` cuts a pocket that is a little wider than the magnet, and
 * `magnet_disc` makes the magnet.
 */
export const magnetPocket: ExampleSpec = {
  id: "magnet-pocket",
  name: "Magnet pocket",
  description: "A hidden joint: a magnet in a pocket in each plate, the pockets facing. Set explode to 0 and the plates close over them.",
  explain: [
    { say: "Small round magnets can hold two parts together so you can pull them apart again. This example hides a magnet inside each plate. The pockets face each other, so when the plates meet, the magnets are inside and you cannot see them. This is how many toy boxes and cases close." },
    { say: "explode pulls the plates apart so you can see the parts. Set it to 0 and the plates close over the magnets.", point: "field:explode.value" },
    { say: "magnet is how wide the magnet is across, and thick is how thick it is. Change these to match the magnets you have.", point: "field:magnet.value" },
    { say: "slack is extra room so the magnet drops in easily. The pocket is wider than the magnet by this much on every side.", point: "field:slack.value" },
    { say: "depth is how deep each pocket is. It is the thickness of the magnet plus slack, so the magnet fits all the way in.", point: "field:depth.value" },
    { say: "Each plate is a box with a pocket cut out of it. A subtract block starts with its first shape and cuts away every shape after it.", point: "group:lower plate" },
    { say: "The pocket shape comes from a script called magnet_pocket. It is a short round cylinder that is a little wider than the magnet.", point: "script:magnet_pocket" },
    { say: "The upper plate is the same, lifted by explode. Its pocket points down toward the lower plate, so the two pockets face each other.", point: "group:upper plate" },
    { say: "The magnets come from a script called magnet_disc, which makes a flat round disc. build uses it twice, once for each pocket.", point: "block:use#3" },
  ],
  scripts: [
    {
      text: `
        set name=magnet value=6
        set name=thick value=2
        set name=slack value=0.15
        set name=plate value=6
        set name=size value=25
        set name=explode value=6
        set name=depth value="thick + slack"
      `,
    },
    {
      name: BUILD,
      text: `
        subtract name="lower plate"
          box w=size d=size h=plate
          use name=magnet_pocket values="magnet, slack, depth, plate - depth"
        subtract name="upper plate"
          box w=size d=size h=plate z="plate + explode"
          use name=magnet_pocket values="magnet, slack, depth, plate + explode - 1"
        use name=magnet_disc values="magnet, thick, plate - depth"
        use name=magnet_disc values="magnet, thick, plate + explode + slack"
      `,
    },
    {
      name: "magnet_pocket",
      inputs: "magnet, slack, depth, z",
      text: `
        # Cut this out of a plate: a pocket for a round magnet of width magnet,
        # widened by slack all round. It starts at height z and is depth deep,
        # with 1 more so that it opens cleanly through the face it starts in.
        cylinder name=pocket r="magnet / 2 + slack" h="depth + 1" z=z
      `,
    },
    {
      name: "magnet_disc",
      inputs: "magnet, thick, z",
      text: `
        # A round magnet of width magnet and thickness thick, whose bottom is at height z.
        cylinder name=disc r="magnet / 2" h=thick z=z
      `,
    },
  ],
};

/**
 * The "Slot and tab" example: a board that stands in a slot in another. The
 * tab is a little smaller than the slot all round (`gap`). It is held up by
 * `lift` so the parts can be seen; at 0 it stands on the base. `slot_for_tab`
 * cuts the slot, and `tab` makes the tab.
 */
export const slotAndTab: ExampleSpec = {
  id: "slot-and-tab",
  name: "Slot and tab",
  description: "A board that stands in a slot in another, the tab smaller than the slot by gap. Set lift to 0 to stand it on the base.",
  explain: [
    { say: "This joint holds one board standing up in a slot cut in another board. It is used in cardboard models, shelves and laser-cut boxes. The tab on the upright board goes into the slot, and the base board keeps it from falling over." },
    { say: "tab_w is how wide the tab is, and tab_t is how thick it is.", point: "field:tab_w.value" },
    { say: "gap is the extra room around the tab. The slot is bigger than the tab by this much on every side, so the tab slides in without getting stuck.", point: "field:gap.value" },
    { say: "lift holds the upright board up in the air so you can see the tab and the slot. Set it to 0 and the board stands on the base.", point: "field:lift.value" },
    { say: "The base board is a flat box with the slot cut out of it. A subtract block starts with its first shape and cuts away every shape after it.", point: "group:base board" },
    { say: "The slot is made by a script called slot_for_tab. It is a box a little bigger than the tab, and it is taller than the board so the cut goes all the way through.", point: "script:slot_for_tab" },
    { say: "The upright board is a tall flat box with the tab joined to its bottom edge. A union block joins its shapes into one piece.", point: "group:upright board" },
    { say: "The tab is made by a script called tab. It is a box that sticks down from the upright board by the thickness of the base.", point: "script:tab" },
  ],
  scripts: [
    {
      text: `
        set name=tab_w value=12
        set name=tab_t value=4
        set name=gap value=0.3
        set name=base value=6
        set name=lift value=4
      `,
    },
    {
      name: BUILD,
      text: `
        subtract name="base board"
          box w=40 d=30 h=base
          use name=slot_for_tab values="tab_w, tab_t, gap, base"
        union name="upright board"
          box w=30 d=tab_t h=30 z="base + lift"
          use name=tab values="tab_w, tab_t, base, lift"
      `,
    },
    {
      name: "slot_for_tab",
      inputs: "tab_w, tab_t, gap, thick",
      text: `
        # Cut this out of a board thickness thick that is standing on the ground: a
        # slot for a tab that is tab_w wide and tab_t thick, with gap of room all
        # round, and 1 more above and below so that it opens cleanly.
        box name=slot w="tab_w + 2 * gap" d="tab_t + 2 * gap" h="thick + 2" z=-1
      `,
    },
    {
      name: "tab",
      inputs: "tab_w, tab_t, thick, z",
      text: `
        # A tab tab_w wide and tab_t thick that goes through a board of thickness
        # thick (1 more, so that it is part of the board it is joined to); its
        # bottom is at height z.
        box name=tab w=tab_w d=tab_t h="thick + 1" z=z
      `,
    },
  ],
};

/**
 * The "Finger joint" example: the corner of a box made from flat panels, as
 * for a laser cutter. Each panel has fingers where the other has notches, and
 * a repeat with an if cuts every other notch. `slack` makes the notches a
 * little wider than the fingers; `apart` moves the wall back so the parts can
 * be seen (0 to close the joint). `floor_notches` and `wall_notches` cut the
 * notches along the edge of a panel that lies flat and of one that stands up.
 */
export const fingerJoint: ExampleSpec = {
  id: "finger-joint",
  name: "Finger joint",
  description: "The corner of a box of flat panels, as for a laser cutter: a repeat with an if cuts every other notch. Set apart to 0 to close it.",
  explain: [
    { say: "A finger joint joins two flat panels at a corner, like the corner of a box. Each panel has fingers that fit into the gaps of the other, a bit like locking your own fingers together. Laser cutters make boxes this way. The glue holds well because there is lots of surface." },
    { say: "sheet is how thick the panels are, finger is how wide each finger is, and fingers is how many places there are along the edge.", point: "field:fingers.value" },
    { say: "slack makes each notch a little wider than the finger that goes in it. Without it, the parts would be too tight to push together.", point: "field:slack.value" },
    { say: "apart moves the wall away from the floor so you can see the notches. Set it to 0 to close the corner.", point: "field:apart.value" },
    { say: "The floor panel is a flat box with notches cut out of its back edge. A subtract block starts with its first shape and cuts away every shape after it.", point: "group:floor panel" },
    { say: "The notches come from a script called floor_notches. A repeat block runs the blocks inside it again and again. Here it goes once for each place along the edge, and the counter i says which place it is on.", point: "script:floor_notches" },
    { say: "Inside the repeat is an if block. It cuts a notch only when i % 2 == 1, which means i is an odd number. So the notches are in every other place.", point: "block:if#1" },
    { say: "The wall panel does the opposite. Its script wall_notches cuts a notch only at the even places, so the wall has fingers where the floor has notches and the two fit together.", point: "script:wall_notches" },
  ],
  scripts: [
    {
      text: `
        set name=sheet value=3
        set name=finger value=6
        set name=fingers value=7
        set name=slack value=0.1
        set name=depth value=30
        set name=tall value=30
        set name=apart value=10
        set name=width value="fingers * finger"
      `,
    },
    {
      name: BUILD,
      text: `
        # the floor panel has a notch in its back edge at every odd place...
        subtract name="floor panel"
          box w=width d=depth h=sheet
          use name=floor_notches values="width, finger, fingers, slack, sheet, depth / 2 - sheet / 2 + 0.5"
        # ...and the wall has one in its bottom edge at every even place
        subtract name="wall panel"
          box w=width d=sheet h=tall y="depth / 2 - sheet / 2 + apart"
          use name=wall_notches values="width, finger, fingers, slack, sheet, depth / 2 - sheet / 2 + apart"
      `,
    },
    {
      name: "floor_notches",
      inputs: "width, finger, fingers, slack, sheet, y",
      text: `
        # Cut this out of a panel that lies flat, width wide and sheet thick,
        # and whose edge is at y: a notch in that edge at every odd place of
        # fingers places along it, each finger wide and widened by slack.
        repeat times=fingers counter=i
          if condition="i % 2 == 1"
            box name=notch w="finger + 2 * slack" d="sheet + 1" h="sheet + 2" x="-width / 2 + finger * (i + 0.5)" y=y z=-1
      `,
    },
    {
      name: "wall_notches",
      inputs: "width, finger, fingers, slack, sheet, y",
      text: `
        # Cut this out of a panel that stands on the ground, width wide and sheet
        # thick, at y: a notch in its bottom edge at every even place of fingers
        # places along it, each finger wide and widened by slack.
        repeat times=fingers counter=i
          if condition="i % 2 == 0"
            box name=notch w="finger + 2 * slack" d="sheet + 2" h="sheet + 1" x="-width / 2 + finger * (i + 0.5)" y=y z=-1
      `,
    },
  ],
};

/**
 * The "Cross lap joint" example: two panels that slot together at right angles,
 * each with a slot half its height, one from the top and one from the bottom,
 * as in the dividers of a box. `slack` widens the slots a little; `lift` holds
 * the second panel above so the parts can be seen (0 to slot them together).
 * `lap_slot_top` and `lap_slot_bottom` cut the slots.
 */
export const crossLap: ExampleSpec = {
  id: "cross-lap-joint",
  name: "Cross lap joint",
  description: "Two panels that slot together at right angles, each with a slot half its height. Set lift to 0 to slot them together.",
  explain: [
    { say: "Two panels can cross each other if each one has a slot. This is how the dividers in a box of cardboard or a tray with compartments fit together. One panel has a slot from the top, and the other has a slot from the bottom, and each slot is half the panel's height." },
    { say: "sheet is how thick the panels are. Each slot is as wide as the other panel is thick.", point: "field:sheet.value" },
    { say: "slack makes the slots a little wider than the panel that goes in them, so the panels slide together without getting stuck.", point: "field:slack.value" },
    { say: "lift holds the second panel up in the air so you can see the parts. Set it to 0 and the panels slot together.", point: "field:lift.value" },
    { say: "The first panel runs along x. It is a box with a slot cut out of its top half. A subtract block starts with its first shape and cuts away every shape after it.", point: "group:panel one" },
    { say: "That slot comes from a script called lap_slot_top. It starts at the middle of the panel and goes up past the top edge.", point: "script:lap_slot_top" },
    { say: "The second panel runs the other way, along y. Its slot comes from lap_slot_bottom, and it is open at the bottom edge instead.", point: "script:lap_slot_bottom" },
    { say: "When the panels cross, the top slot of one slides over the bottom slot of the other. Each panel fills the other's slot, so the two end up with the same height and lock in a cross.", point: "group:panel two" },
  ],
  scripts: [
    {
      text: `
        set name=sheet value=3
        set name=slack value=0.15
        set name=long value=50
        set name=tall value=20
        set name=lift value=25
      `,
    },
    {
      name: BUILD,
      text: `
        subtract name="panel one"
          box w=long d=sheet h=tall
          use name=lap_slot_top values="sheet, slack, tall, 0"
        subtract name="panel two"
          box w=sheet d=long h=tall z=lift
          use name=lap_slot_bottom values="sheet, slack, tall, lift"
      `,
    },
    {
      name: "lap_slot_top",
      inputs: "sheet, slack, tall, z",
      text: `
        # Cut this out of a panel that runs along x, sheet thick and tall high,
        # with its bottom at height z: a slot open at the top and half its height,
        # for a panel sheet thick that runs along y, widened by slack.
        box name=slot w="sheet + 2 * slack" d="sheet + 2" h="tall / 2 + 1" z="z + tall / 2"
      `,
    },
    {
      name: "lap_slot_bottom",
      inputs: "sheet, slack, tall, z",
      text: `
        # Cut this out of a panel that runs along y, sheet thick and tall high,
        # with its bottom at height z: a slot open at the bottom and half its
        # height, for a panel sheet thick that runs along x, widened by slack.
        box name=slot w="sheet + 2" d="sheet + 2 * slack" h="tall / 2 + 1" z="z - 1"
      `,
    },
  ],
};

/**
 * The "Dovetail slide" example: a block that slides along a rail. The rail is
 * wider at the top than the bottom, so the block cannot lift off; the channel
 * in the block is bigger than the rail by `gap`. Change slide to move the block
 * along. `dovetail_rail` makes the rail, and `dovetail_channel` cuts the
 * channel for it.
 */
export const dovetailSlide: ExampleSpec = {
  id: "dovetail-slide",
  name: "Dovetail slide",
  description: "A block that slides along a rail wider at the top than the bottom, so it cannot lift off: change slide to move it along.",
  explain: [
    { say: "A dovetail is a shape that is wider at the top than at the bottom. A block with a matching channel can slide along it, but it cannot be lifted off, because the wide top catches. Drawer rails and camera mounts use this idea." },
    { say: "rail_bottom is how wide the rail is at its foot, and rail_top is how wide it is at its top. Because rail_top is bigger, the rail leans outward like the tail of a swallow, and that is what holds the block on.", point: "field:rail_top.value" },
    { say: "rail_h is how tall the rail is, and plate_t is the thickness of the base it stands on.", point: "field:rail_h.value" },
    { say: "gap is the extra room around the rail. The channel is bigger than the rail by this much on every side, so the block can slide.", point: "field:gap.value" },
    { say: "slide moves the block along the rail. Change it and watch the block move.", point: "field:slide.value" },
    { say: "The rail is made by a script called dovetail_rail. It draws the flat outline of the rail from the end, with four points, and then pushes that outline along the length of the base.", point: "script:dovetail_rail" },
    { say: "The block is a box with the channel cut out of it. A subtract block starts with its first shape and cuts away every shape after it.", point: "group:slider" },
    { say: "The channel comes from a script called dovetail_channel. It draws the same outline as the rail, but moved out by gap, so the rail fits inside with room to slide.", point: "script:dovetail_channel" },
  ],
  scripts: [
    {
      text: `
        set name=plate_t value=4
        set name=rail_bottom value=10
        set name=rail_top value=16
        set name=rail_h value=8
        set name=gap value=0.4
        set name=slide value=5
      `,
    },
    {
      name: BUILD,
      text: `
        union name="base and rail"
          box name=base w=40 d=50 h=plate_t
          use name=dovetail_rail values="rail_bottom, rail_top, rail_h, plate_t, -25, 50"
        subtract name=slider
          box w=34 d=20 h="rail_h + 4" y=slide z="plate_t + gap"
          use name=dovetail_channel values="rail_bottom, rail_top, rail_h, plate_t, gap, -(slide + 11), 22"
      `,
    },
    {
      name: "dovetail_rail",
      inputs: "rail_bottom, rail_top, rail_h, base_t, y0, length",
      text: `
        # A rail on top of a base that is base_t thick: rail_bottom wide at the bottom, rail_top wide at the
        # top and rail_h high. It runs along y from y0 for length. Drawn on the XZ
        # plane (u across, v up) and pushed along y; it starts a little inside the
        # base so that the two are one piece.
        extrude name=rail plane=XZ offset=y0 height=length
          polygon
            point u="-rail_bottom / 2" v="base_t - 0.5"
            point u="rail_bottom / 2" v="base_t - 0.5"
            point u="rail_top / 2" v="base_t + rail_h"
            point u="-rail_top / 2" v="base_t + rail_h"
      `,
    },
    {
      name: "dovetail_channel",
      inputs: "rail_bottom, rail_top, rail_h, base_t, gap, y0, length",
      text: `
        # Cut this out of a block that rides on that rail: the rail's outline moved
        # out by gap on every side. It runs along y from y0 for length.
        extrude name=channel plane=XZ offset=y0 height=length
          polygon
            point u="-(rail_bottom / 2 + gap)" v="base_t - 0.5"
            point u="rail_bottom / 2 + gap" v="base_t - 0.5"
            point u="rail_top / 2 + gap" v="base_t + rail_h"
            point u="rail_top / 2 + gap" v="base_t + rail_h + gap"
            point u="-(rail_top / 2 + gap)" v="base_t + rail_h + gap"
            point u="-(rail_top / 2 + gap)" v="base_t + rail_h"
      `,
    },
  ],
};

/**
 * The "Snap pin" example: a push pin that clicks into a hole. Its tip is a pair
 * of lugs, a cone cut to a strip, wider than the hole, and a slit down the
 * middle lets the two halves squeeze together as it goes through (the strip is
 * only as wide as the squeeze allows: a full round barb would stay as wide as
 * the hole across the slit); past the plate they spring out and hold it.
 * `lift` raises it so the parts can be seen; at 0 it is pushed home.
 * `snap_hole` cuts the hole, and `snap_pin` makes the pin.
 */
export const snapPin: ExampleSpec = {
  id: "snap-pin",
  name: "Snap pin",
  description: "A push pin that clicks into a hole: a slit lets its wider tip squeeze through. Set lift to 0 to push it home.",
  explain: [
    { say: "A snap pin pushes into a hole and clicks, and then it will not fall out. Toy blocks and plastic clips work this way. The trick is that the tip of the pin is wider than the hole, but it can squeeze smaller for a moment." },
    { say: "pin_r is how wide the pin is, and plate_t is how thick the plate is. gap is the extra room in the hole so the pin goes in.", point: "field:pin_r.value" },
    { say: "lift raises the pin so you can see the parts. Set it to 0 and the pin is pushed all the way in.", point: "field:lift.value" },
    { say: "The plate is a box with a round hole cut out of it. The hole comes from a script called snap_hole.", point: "script:snap_hole" },
    { say: "The pin is made by the script snap_pin. It has a long round shaft that goes through the plate and a wide flat head on top that stops it from going too far.", point: "script:snap_pin" },
    { say: "The tip is the clever part. It is a cone that is cut into a strip, and the strip is wider than the hole. That wide tip is what catches on the underside of the plate.", point: "group:lugs" },
    { say: "A thin slit is cut down the middle of the pin. The slit lets the two halves bend toward each other while the tip goes through the hole. After the tip is past the plate, the halves spring back out and the pin is held.", point: "block:slit" },
  ],
  scripts: [
    {
      name: BUILD,
      text: `
        set name=plate_t value=4
        set name=pin_r value=3
        set name=gap value=0.2
        set name=lift value=10
        subtract name=plate
          box w=30 d=20 h=plate_t
          use name=snap_hole values="pin_r, gap, plate_t"
        use name=snap_pin values="pin_r, plate_t, lift"
      `,
    },
    {
      name: "snap_hole",
      inputs: "pin_r, gap, plate_t",
      text: `
        # Cut this out of a plate plate_t thick that is standing on the ground: a
        # hole for a snap pin of radius pin_r, with gap of room all round, and 1
        # more above and below so that it opens cleanly.
        cylinder name=hole r="pin_r + gap" h="plate_t + 2" z=-1
      `,
    },
    {
      name: "snap_pin",
      inputs: "pin_r, plate_t, lift",
      text: `
        # A pin of radius pin_r for a plate plate_t thick, with its tip lift above
        # the ground. The barb is a cone from the tip, widening to wider than the
        # hole and cut to a strip 4 across, and the slit lets the two halves
        # squeeze together (each moves in by up to 1.1, which takes the strip's
        # corners inside the hole).
        subtract name=pin
          union
            intersect name=lugs
              cylinder name=barb r="pin_r - 0.5" top="pin_r + 1" h=3 z="lift - 4"
              box name=strip w="2 * pin_r + 4" d=4 h=5 z="lift - 5"
            cylinder name=shaft r=pin_r h="plate_t + 1" z="lift - 1"
            cylinder name=head r="pin_r + 3" h=2 z="lift + plate_t"
          box name=slit w=2.4 d="2 * pin_r + 4" h="plate_t + 3" z="lift - 5"
      `,
    },
  ],
};

/**
 * The "Snap swivel" example: a pin that clicks into a hole in a block and then
 * turns all the way round, like the neck of a toy. Under the hole the block has
 * a chamber that is wider than the hole, and the pin ends in a pair of lugs
 * that are wider than the hole but narrower than the chamber. A slit down the
 * pin lets the two halves squeeze together while the lugs pass the hole; in the
 * chamber they spring apart, and the roof of the chamber keeps them there.
 * The block is made with an `inlay`: a cup that has the hole and the chamber
 * inside it is set into the block in place of the block's own material, so the
 * cup brings its own shape and `gap` all round, and nothing else cuts the block.
 * `section` cuts the front half of the block away so the chamber can be seen
 * (0 for the whole block), `lift` raises the pin (0 is snapped in), and `spin`
 * turns it. `snap_swivel_cup` makes the cup, `snap_swivel_host` the block with
 * the cup set into it, and `snap_swivel_pin` the pin.
 */
export const snapSwivel: ExampleSpec = {
  id: "snap-swivel",
  name: "Snap swivel",
  description: "A slit pin snaps through a hole into a wider chamber and turns all the way round; the block is made with an inlay. Try lift, spin, section.",
  explain: [
    { say: "A snap swivel is a pin that clicks into a hole in a block and then spins all the way round, like the neck of a toy figure. It does not fall out, and it does not need glue. It prints in two pieces: the block and the pin." },
    { say: "Under the hole the block has a hollow room, called a chamber, that is wider than the hole. The pin has two lugs at its tip that are wider than the hole but smaller than the chamber.", point: "field:chamber_r.value" },
    { say: "gap is the room left around the pin all the way round, so it can turn freely without rubbing.", point: "field:gap.value" },
    { say: "roof is the thickness of the top of the chamber. It is also how long the hole is. The roof is what stops the lugs from coming back out.", point: "field:roof.value" },
    { say: "Three numbers let you change the pose. lift raises the pin, spin turns it, and section cuts the front half of the block away so you can see inside the chamber.", point: "field:spin.value" },
    { say: "build uses the script snap_swivel_host to make the block, and then it uses the script snap_swivel_pin to make the pin. The pin sits inside a transform block that lifts and turns it.", point: "block:use#1" },
    { say: "The block is made with an inlay. An inlay cuts out a space the exact shape of another piece and puts that piece in its place. Here the piece is a cup with the hole and the chamber inside it.", point: "block:block" },
    { say: "The cup is made by the script snap_swivel_cup. It is a plain round cylinder with a chamber and a narrow hole above it taken out.", point: "script:snap_swivel_cup" },
    { say: "The pin is made by snap_swivel_pin. A slit is cut down the pin so the two halves can squeeze together to get through the hole. Once the lugs are in the chamber, the halves spring apart and the pin is trapped.", point: "block:slit" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        set name=body_h value=12
        set name=neck_r value=3
        # the room all round: sideways, and above and below the lugs
        set name=gap value=0.4
        # how thick the roof is, which is how long the hole is
        set name=roof value=2
        set name=floor_t value=2
        set name=wall value=2.5
        set name=chamber_r value=7.5
        # the lugs: how thick, and how wide across the slit's length
        set name=foot_t value=3
        set name=lug_w value=3
        # the pose: lift raises the pin (0 is snapped in), spin turns it, and
        # section cuts the front half of the block away to show the chamber (0 keeps it whole)
        set name=lift value=0
        set name=spin value=0
        set name=section value=1
        set name=hole_r value="neck_r + gap"
        # the lugs reach 0.8 past the hole
        set name=foot_r value="hole_r + 0.8"
        set name=chamber_h value="foot_t + 2 * gap"
        set name=cup_h value="floor_t + chamber_h + roof"
        # the halves of the pin move in by 1 each to pass the hole, so the slit is a little wider than 2
        set name=slit value=2.2
        # the pin at rest: the lugs gap above the chamber's floor, and the head gap above the block
        set name=foot_z value="body_h - cup_h + floor_t + gap"
        set name=head_z value="body_h + gap"
      `,
    },
    {
      name: BUILD,
      text: `
        use name=snap_swivel_host values="body_h, hole_r, chamber_r, chamber_h, roof, floor_t, wall, section"
        transform rz=spin z=lift
          use name=snap_swivel_pin values="neck_r, foot_r, foot_t, lug_w, slit, foot_z, head_z"
      `,
    },
    {
      name: "snap_swivel_cup",
      inputs: "hole_r, chamber_r, chamber_h, roof, floor_t, wall",
      text: `
        # A round cup standing on the ground with its middle on the axis. Down from
        # the top there is a hole of radius hole_r through the roof, then a chamber of
        # radius chamber_r and height chamber_h, and under that a floor. The outside
        # is a plain cylinder, so the cup's whole outline is what it takes up in a
        # block, hollow too.
        subtract name=cup
          cylinder name=outside r="chamber_r + wall" h="floor_t + chamber_h + roof"
          union name=bore
            cylinder name=chamber r=chamber_r h=chamber_h z=floor_t
            cylinder name=hole r=hole_r h="roof + 2" z="floor_t + chamber_h - 1"
      `,
    },
    {
      name: "snap_swivel_host",
      inputs: "body_h, hole_r, chamber_r, chamber_h, roof, floor_t, wall, section",
      text: `
        # A block body_h high on the ground, with the cup set into its top. The
        # block gives up the cup's whole outline and takes the cup in its place, so
        # the hole and the chamber are the cup's. The front half is cut away by
        # section (it is moved out of the way at 0).
        subtract name=snap_swivel_host
          inlay name=block
            base
              box name=block w=40 d=40 h=body_h
            clear
            fill
              transform z="body_h - (floor_t + chamber_h + roof)"
                use name=snap_swivel_cup values="hole_r, chamber_r, chamber_h, roof, floor_t, wall"
          box name=cutaway w=60 d=30 h="body_h + 2" y="-15 - (1 - section) * 100" z=-1
      `,
    },
    {
      name: "snap_swivel_pin",
      inputs: "neck_r, foot_r, foot_t, lug_w, slit, foot_z, head_z",
      text: `
        # A pin on the axis with its lugs at foot_z and its head at head_z. The lugs
        # are a cone that widens up to a flat shoulder, cut to lug_w across, so that
        # when the slit's two halves are squeezed together they are narrower than the
        # hole. The slit runs from under the lugs to the head.
        subtract name=pin
          union
            intersect name=lugs
              union name=foot
                cylinder name=barb r="neck_r - 0.5" top=foot_r h="foot_t - 0.5" z=foot_z
                cylinder name=shoulder r=foot_r h=0.5 z="foot_z + foot_t - 0.5"
              box name=across w="2 * foot_r + 2" d=lug_w h="foot_t + 2" z="foot_z - 1"
            cylinder name=neck r=neck_r h="head_z - foot_z + 1" z=foot_z
            cylinder name=head r="neck_r + 4" h=2 z=head_z
          box name=slit w=slit d="2 * foot_r + 2" h="head_z - foot_z + 1" z="foot_z - 1"
      `,
    },
  ],
};

/**
 * The "Locking tab" example: a snap lock between two panels. A thin arm hangs
 * from the wall and goes through a slot in the floor; its barb is wider than
 * the slot, so the arm bends to pass and then springs back and catches the
 * underside. `lift` holds the wall up so the parts can be seen (0 to snap it
 * home). `locking_slot` cuts the slot, and `locking_arm` makes the arm.
 */
export const lockingTab: ExampleSpec = {
  id: "locking-tab",
  name: "Locking tab",
  description: "A snap lock: an arm from the wall goes through a slot in the floor, and its barb catches the underside. Set lift to 0 to lock it.",
  explain: [
    { say: "A locking tab is a snap lock for two panels. An arm on one panel goes through a slot in the other. At the end of the arm is a small bump called a barb. When the arm is pushed through, it bends, and then it springs back so that the barb catches on the underside of the other panel." },
    { say: "arm_w is how wide the arm is, and arm_t is how thick it is. The arm has to be thin, because it needs to bend.", point: "field:arm_t.value" },
    { say: "arm is how long the arm is, measured from the bottom edge of the wall. It is a little longer than the floor is thick, so the barb comes out below the floor.", point: "field:arm.value" },
    { say: "slack is a bit of extra room around the arm in the slot.", point: "field:slack.value" },
    { say: "lift holds the wall up so you can see the parts. Set it to 0 and the lock snaps shut.", point: "field:lift.value" },
    { say: "The floor is a flat box with a slot cut out of it. The slot is a script called locking_slot. It is narrower than the arm with its barb, so the arm has to bend to get through.", point: "script:locking_slot" },
    { say: "The wall is a tall box with the arm joined to it. A union block joins its shapes into one piece.", point: "group:wall panel" },
    { say: "The arm is made by locking_arm. It draws the side view of the arm, with a ramp on the barb, and pushes it sideways to make it wide. The ramp helps the barb slide through, and the flat top of the barb stops it from coming back.", point: "script:locking_arm" },
  ],
  scripts: [
    {
      text: `
        set name=sheet value=3
        set name=slack value=0.25
        # the arm: how wide, how thick, and how long from the wall's bottom edge
        # (the barb's top is sheet + slack below it, so it catches the floor)
        set name=arm_w value=8
        set name=arm_t value=1.5
        set name=arm value="sheet + 3 + slack"
        set name=lift value=8
      `,
    },
    {
      name: BUILD,
      text: `
        subtract name="floor panel"
          box w=40 d=30 h=sheet
          use name=locking_slot values="arm_w, arm_t, slack, sheet"
        union name="wall panel"
          box w=40 d=sheet h=30 z="sheet + lift"
          use name=locking_arm values="arm_w, arm_t, arm, sheet, lift"
      `,
    },
    {
      name: "locking_slot",
      inputs: "arm_w, arm_t, slack, sheet",
      text: `
        # Cut this out of a floor panel sheet thick that is standing on the ground: a
        # slot for an arm arm_w wide and arm_t thick, widened by slack all round.
        # It is narrower than the arm with its barb, so the arm has to bend.
        box name=slot w="arm_w + 2 * slack" d="arm_t + 2 * slack" h="sheet + 2" z=-1
      `,
    },
    {
      name: "locking_arm",
      inputs: "arm_w, arm_t, arm, sheet, lift",
      text: `
        # The arm and its barb, hanging from the bottom edge of a wall panel whose
        # bottom is at height sheet + lift: arm_w wide, arm_t thick and arm long.
        # Drawn from the side (y across, z up) and pushed along x; the barb sticks
        # out 1 mm, with a ramp below it to push through.
        extrude name=arm plane=YZ offset="-arm_w / 2" height=arm_w
          polygon
            point u="-arm_t / 2" v="sheet + lift + 2"
            point u="arm_t / 2" v="sheet + lift + 2"
            point u="arm_t / 2" v="sheet + lift - (arm - 3)"
            point u="arm_t / 2 + 1" v="sheet + lift - (arm - 3)"
            point u="arm_t / 2" v="sheet + lift - arm"
            point u="-arm_t / 2" v="sheet + lift - arm"
      `,
    },
  ],
};

/**
 * The "T-slot joint" example: the locking joint of laser-cut boxes. A tab on
 * the wall goes through a slot in the floor; a bolt, put in from the floor's
 * edge, goes through a hole in the tab and into a nut held in a pocket, which
 * pulls the two together. `lift` holds the wall up so the parts can be seen (0
 * to put it together). `tslot_cuts` cuts the slot, bolt channel and nut pocket
 * out of the floor, `tslot_tab` makes the tab with its bolt hole, and
 * `tslot_bolt` and `tslot_nut` make the bolt and the nut.
 */
export const tSlot: ExampleSpec = {
  id: "t-slot-joint",
  name: "T-slot joint",
  description: "The locking joint of laser-cut boxes: a bolt through a tab goes into a nut in a pocket. Set lift to 0 to put it together.",
  explain: [
    { say: "A T-slot joint is a strong joint used in laser-cut boxes. A tab on the wall goes into a slot in the floor, and a bolt pulls the two together. The bolt goes through a hole in the tab and screws into a nut that sits in a small pocket." },
    { say: "sheet is how thick the panels are. tab_w is how wide the tab is.", point: "field:tab_w.value" },
    { say: "bolt_r is how wide the bolt is. nut_w and nut_t are how wide and how thick the nut is. Change them to match the bolts and nuts you have.", point: "field:bolt_r.value" },
    { say: "slack is extra room around the slot and the nut pocket so everything fits.", point: "field:slack.value" },
    { say: "lift holds the wall up so you can see the parts. Set it to 0 and the joint is together.", point: "field:lift.value" },
    { say: "The floor has three cuts, all made by the script tslot_cuts: a slot for the tab, a long channel for the bolt coming in from the edge, and a pocket for the nut.", point: "script:tslot_cuts" },
    { say: "The nut pocket is a small box cut behind the slot. The nut sits there and cannot spin, so you can tighten the bolt with a screwdriver.", point: "block:nut pocket" },
    { say: "The wall has a tab, made by tslot_tab. The tab has a hole in it for the bolt to pass through.", point: "script:tslot_tab" },
    { say: "The bolt and the nut come from the scripts tslot_bolt and tslot_nut. When the bolt is tightened, it pulls the tab against the nut and holds the corner firmly.", point: "script:tslot_bolt" },
  ],
  scripts: [
    {
      text: `
        set name=sheet value=8
        set name=tab_w value=14
        set name=bolt_r value=1.5
        set name=nut_w value=5.5
        set name=nut_t value=2.4
        set name=slack value=0.15
        set name=lift value=12
      `,
    },
    {
      name: BUILD,
      text: `
        subtract name="floor panel"
          box w=50 d=40 h=sheet
          use name=tslot_cuts values="sheet, tab_w, bolt_r, nut_w, nut_t, slack"
        union name="wall panel"
          box w=40 d=sheet h=30 z="sheet + lift"
          use name=tslot_tab values="sheet, tab_w, bolt_r, lift"
        use name=tslot_bolt values="sheet, bolt_r, nut_t, slack"
        use name=tslot_nut values="sheet, bolt_r, nut_w, nut_t, slack"
      `,
    },
    {
      name: "tslot_cuts",
      inputs: "sheet, tab_w, bolt_r, nut_w, nut_t, slack",
      text: `
        # Cut these out of a floor panel sheet thick that is standing on the ground:
        # the slot for a tab tab_w wide, the channel for a bolt of radius bolt_r that
        # runs in from the edge across the slot, and the pocket for a nut nut_w wide
        # and nut_t thick behind the slot, with slack of room all round.
        # half the slot's width, from the middle, and where the nut sits behind it
        set name=hw value="sheet / 2 + slack"
        set name=nut_y value="hw + 1 + slack + nut_t / 2"
        set name=bolt_end value="nut_y + nut_t / 2 + 1"
        box name=slot w="tab_w + 2 * slack" d="2 * hw" h="sheet + 2" z=-1
        # the bolt, its channel, hole and thread are cylinders along y (the way the
        # bolt goes): rx=-90 lays a cylinder that stands up down along y
        transform y=-21 z="sheet / 2" rx=-90
          # the bolt's channel runs in from the edge, across the slot, to the nut
          cylinder name=channel r="bolt_r + 0.1" h="bolt_end + 21"
        box name="nut pocket" w="nut_w + 2 * slack" d="nut_t + 2 * slack" h="nut_w / 2 + slack + sheet / 2 + 1" y=nut_y z="sheet / 2 - nut_w / 2 - slack"
      `,
    },
    {
      name: "tslot_tab",
      inputs: "sheet, tab_w, bolt_r, lift",
      text: `
        # A tab tab_w wide and sheet thick on the bottom edge of a wall panel whose
        # bottom is at height sheet + lift, with a hole for a bolt of radius bolt_r.
        subtract name=tab
          box w=tab_w d=sheet h="sheet + 1" z=lift
          transform y="-sheet / 2 - 1" z="lift + sheet / 2" rx=-90
            cylinder name="bolt hole" r="bolt_r + 0.1" h="sheet + 2"
      `,
    },
    {
      name: "tslot_bolt",
      inputs: "sheet, bolt_r, nut_t, slack",
      text: `
        # A bolt of radius bolt_r with a head, put in from the edge of the floor and
        # long enough to reach through the slot to the nut pocket behind it.
        set name=hw value="sheet / 2 + slack"
        set name=nut_y value="hw + 1 + slack + nut_t / 2"
        set name=bolt_end value="nut_y + nut_t / 2 + 1"
        union name=bolt
          transform y=-22 z="sheet / 2" rx=-90
            cylinder name=head r=3 h=2
          transform y=-21 z="sheet / 2" rx=-90
            cylinder name=shaft r=bolt_r h="bolt_end - 0.5 + 21"
      `,
    },
    {
      name: "tslot_nut",
      inputs: "sheet, bolt_r, nut_w, nut_t, slack",
      text: `
        # A nut nut_w wide and nut_t thick, with a thread for a bolt of radius
        # bolt_r, sitting in its pocket behind the slot.
        set name=hw value="sheet / 2 + slack"
        set name=nut_y value="hw + 1 + slack + nut_t / 2"
        subtract name=nut
          box w=nut_w d=nut_t h=nut_w y=nut_y z="sheet / 2 - nut_w / 2"
          transform y="nut_y - nut_t / 2 - 1" z="sheet / 2" rx=-90
            cylinder name=thread r="bolt_r + 0.05" h="nut_t + 2"
      `,
    },
  ],
};

/**
 * The "Hinge" example: a hinge printed in place. One leaf carries the pin (and
 * the two outer knuckles), the other has the middle knuckle with a hole that
 * is bigger than the pin by `gap`, and every gap between the leaves is `gap`,
 * so the leaves swing freely. `pin_leaf` and `hole_leaf` make the two leaves.
 */
export const hinge: ExampleSpec = {
  id: "hinge",
  name: "Hinge",
  description: "A hinge printed in place: the pin sits in a hole bigger than it by gap, and every gap between the leaves is gap.",
  explain: [
    { say: "A hinge lets two flat pieces swing, like a door. This one is printed in place, which means it comes out of the printer already put together and ready to swing. Both leaves are printed at once, with a small gap between every part." },
    { say: "knuckle_r and knuckle_len are how wide and how long the rounded knuckles are. pin_r is how wide the pin through them is.", point: "field:knuckle_r.value" },
    { say: "gap is the empty space between the leaves, and also between the pin and the hole it sits in. Without it the two leaves would melt into one piece and not move.", point: "field:gap.value" },
    { say: "leaf is how wide each flat leaf is, and thick is how thick it is.", point: "field:leaf.value" },
    { say: "The first leaf comes from a script called pin_leaf. It has two knuckles, one at each end, with a long pin running through all three places.", point: "script:pin_leaf" },
    { say: "The pin is a thin cylinder along the hinge's axis. It is joined to the outer knuckles but passes through the middle one.", point: "block:pin" },
    { say: "The second leaf comes from hole_leaf. It has the middle knuckle, and its hole is wider than the pin by gap, so the pin can turn inside it.", point: "script:hole_leaf" },
    { say: "build uses the two scripts one after the other, with the same numbers, so the leaves line up. They lie on opposite sides of the hinge's axis.", point: "block:use#1" },
  ],
  scripts: [
    {
      text: `
        set name=knuckle_r value=4
        set name=pin_r value=1.5
        set name=knuckle_len value=8
        set name=gap value=0.5
        set name=thick value=3
        set name=leaf value=20
      `,
    },
    {
      name: BUILD,
      text: `
        use name=pin_leaf values="knuckle_r, pin_r, knuckle_len, gap, thick, leaf"
        use name=hole_leaf values="knuckle_r, pin_r, knuckle_len, gap, thick, leaf"
      `,
    },
    {
      name: "pin_leaf",
      inputs: "knuckle_r, pin_r, knuckle_len, gap, thick, leaf",
      text: `
        # The leaf of a hinge that carries the pin and the two outer knuckles. The
        # knuckles have radius knuckle_r and are knuckle_len long, the pin has radius pin_r, the
        # leaf is leaf wide and thick thick, and every gap between the leaves is gap.
        # The hinge's axis is the x axis, and this leaf lies on the negative y side.
        set name=length value="3 * knuckle_len + 2 * gap"
        union name="leaf with pin"
          # a knuckle: a cylinder along the x axis (the hinge's axis), starting at x
          transform z=knuckle_r ry=90
            cylinder r=knuckle_r h=knuckle_len
          transform x="2 * (knuckle_len + gap)" z=knuckle_r ry=90
            cylinder r=knuckle_r h=knuckle_len
          transform z=knuckle_r ry=90
            cylinder name=pin r=pin_r h=length
          # the plate stops short of the other leaf's knuckle by gap; a bridge
          # joins each of this leaf's knuckles to it
          box name=plate w=length d="leaf - knuckle_r - gap" h=thick x="length / 2" y="-(leaf + knuckle_r + gap) / 2"
          box name=bridge w=knuckle_len d="knuckle_r + gap + 0.5 - knuckle_r / 2" h=thick x="knuckle_len / 2" y="-(knuckle_r + gap + 0.5 + knuckle_r / 2) / 2"
          box name=bridge w=knuckle_len d="knuckle_r + gap + 0.5 - knuckle_r / 2" h=thick x="2 * (knuckle_len + gap) + knuckle_len / 2" y="-(knuckle_r + gap + 0.5 + knuckle_r / 2) / 2"
      `,
    },
    {
      name: "hole_leaf",
      inputs: "knuckle_r, pin_r, knuckle_len, gap, thick, leaf",
      text: `
        # The leaf of a hinge that has the middle knuckle, with a hole for a pin of
        # radius pin_r, widened by gap. The values mean what they do for pin_leaf, and
        # this leaf lies on the positive y side.
        set name=length value="3 * knuckle_len + 2 * gap"
        union name="leaf with hole"
          subtract name="middle knuckle"
            transform x="knuckle_len + gap" z=knuckle_r ry=90
              cylinder r=knuckle_r h=knuckle_len
            transform x="knuckle_len + gap - 1" z=knuckle_r ry=90
              cylinder name=hole r="pin_r + gap" h="knuckle_len + 2"
          box name=plate w=length d="leaf - knuckle_r - gap" h=thick x="length / 2" y="(leaf + knuckle_r + gap) / 2"
          box name=bridge w=knuckle_len d="knuckle_r + gap + 0.5 - knuckle_r / 2" h=thick x="knuckle_len + gap + knuckle_len / 2" y="(knuckle_r + gap + 0.5 + knuckle_r / 2) / 2"
      `,
    },
  ],
};

/**
 * The "Swivel" example: a plate that turns on a pin, printed in place. The pin
 * has a head wider than the plate's hole, and `gap` of room above and below the
 * plate and around the pin. `swivel_base` makes the base with its pin, and
 * `swivel_arm` makes the plate that turns on it.
 */
export const swivel: ExampleSpec = {
  id: "swivel",
  name: "Swivel",
  description: "A plate that turns on a pin, printed in place: the pin's head is wider than the plate's hole, with gap of room all round.",
  explain: [
    { say: "A swivel is a plate that turns on a pin. This one is printed in place, so the base and the plate come out of the printer together, and the plate can already spin. You see swivels in desk toys and lazy susans." },
    { say: "post is how wide the pin is. thick is how thick the plate is.", point: "field:post.value" },
    { say: "gap is the empty space all around the moving plate. It is above the plate, below it and around the pin. This room is what lets the plate turn instead of being stuck to the base.", point: "field:gap.value" },
    { say: "The base comes from the script swivel_base. It is a round disc with a tall pin standing on it.", point: "script:swivel_base" },
    { say: "At the top of the pin is a head that is wider than the hole in the plate. The plate cannot slip over the head, so it cannot come off.", point: "block:head" },
    { say: "The plate is made by swivel_arm. It is a flat box with a hole that is bigger than the pin by gap, and it floats gap above the base.", point: "script:swivel_arm" },
  ],
  scripts: [
    {
      name: BUILD,
      text: `
        set name=post value=3
        set name=gap value=0.5
        set name=thick value=3
        use name=swivel_base values="post, gap, thick"
        use name=swivel_arm values="post, gap, thick"
      `,
    },
    {
      name: "swivel_base",
      inputs: "post, gap, thick",
      text: `
        # A round base with a pin of radius post that the arm turns on: the pin is
        # tall enough for an arm thick thick, with gap of room above and below it,
        # and ends in a head wider than the arm's hole.
        # the height where the pin's head starts
        set name=head value="3 + gap + thick + gap"
        union name="base and pin"
          cylinder name=base r=12 h=3
          cylinder name=pin r=post h="head + 1"
          cylinder name=head r="post + 2" h=2 z=head
      `,
    },
    {
      name: "swivel_arm",
      inputs: "post, gap, thick",
      text: `
        # The arm that turns on that pin: thick thick, with a hole bigger than the
        # pin by gap, held gap above the base.
        subtract name=arm
          box w=34 d=12 h=thick z="3 + gap"
          cylinder name=hole r="post + gap" h="thick + 2" z="3 + gap - 1"
      `,
    },
  ],
};

/**
 * The "Ball joint" example: a ball in a socket, printed in place. The cavity is
 * bigger than the ball by `gap` all round, so the two do not touch and the
 * ball can turn; the opening is narrower than the ball, so it cannot come out.
 * `ball_socket` makes the socket, and `ball_and_stem` makes the ball with its
 * stem.
 */
export const ballJoint: ExampleSpec = {
  id: "ball-joint",
  name: "Ball joint",
  description: "A ball printed in its socket: the cavity is bigger than the ball by gap and the opening is narrower, so it turns but stays in.",
  explain: [
    { say: "A ball joint lets a part tilt and turn in every direction, like your shoulder. This one is printed in place: the ball is already inside its socket when it comes off the printer." },
    { say: "r is how big the ball is. gap is the empty space around the ball inside the socket. The cavity is bigger than the ball by this much, so the ball does not touch the walls and can turn.", point: "field:gap.value" },
    { say: "opening is how wide the hole at the top of the socket is. It is set to less than the ball, which means the ball cannot get out. The stem is thin enough to pass through.", point: "field:opening.value" },
    { say: "The socket comes from the script ball_socket. It is a thick cylinder with a round cavity cut out of the middle and a smaller hole cut through the top.", point: "script:ball_socket" },
    { say: "The cavity is a sphere. Since it is bigger than the ball by gap, there is a small space all around.", point: "block:cavity" },
    { say: "The ball comes from ball_and_stem. It is a sphere in the middle of the cavity, with a thin stem going up through the opening and a round knob at the end.", point: "script:ball_and_stem" },
  ],
  scripts: [
    {
      name: BUILD,
      text: `
        set name=r value=6
        set name=gap value=0.5
        set name=wall value=3
        # the opening is narrower than the ball (r), so the ball cannot pass
        set name=opening value="r * 0.7"
        use name=ball_socket values="r, gap, wall, opening"
        use name=ball_and_stem values="r, gap, wall, opening"
      `,
    },
    {
      name: "ball_socket",
      inputs: "r, gap, wall, opening",
      text: `
        # A socket for a ball of radius r: the cavity is bigger by gap, the walls
        # are wall thick, and the opening at the top has radius opening.
        set name=cavity value="r + gap"
        set name=center value="wall + cavity"
        set name=tall value="center + cavity + wall"
        subtract name=socket
          cylinder r="cavity + wall" h=tall
          sphere r=cavity z="center - cavity"
          cylinder r=opening h="tall - center + 1" z=center
      `,
    },
    {
      name: "ball_and_stem",
      inputs: "r, gap, wall, opening",
      text: `
        # A ball of radius r sitting in that socket, with a stem that comes out
        # through the opening (thinner than it by gap) and ends in a knob.
        set name=cavity value="r + gap"
        set name=center value="wall + cavity"
        set name=tall value="center + cavity + wall"
        union name="ball and stem"
          sphere r=r z="center - r"
          # the stem is thinner than the opening by gap
          cylinder r="opening - gap" h="tall + 8 - center" z=center
          sphere name=knob r=3.5 z="tall + 8 - 3.5"
      `,
    },
  ],
};

/**
 * The "Ball and socket" example: the two halves of a ball joint, printed apart
 * and pushed together, laid out to find the gap that fits your printer. The bed
 * holds one ball part and four sockets, whose gap (the room between ball and
 * cavity) is `gap_min` for the first and `gap_step` more for each next one, and
 * the sockets have one to four pits in their bottoms to say which is which.
 * Print it, try the ball in each socket, and use the gap that pushes in with a
 * click and turns freely. The socket's opening is a little narrower than the
 * ball and widens upward as a cone, so the neck leans on the cavity's rim and
 * can tilt far, and six slits make flaps that bend outward to let the ball in.
 * `ball_part` makes the ball with its neck and foot, `socket_part` makes a
 * socket, and `tag` makes the pits. Each takes everything it needs as inputs, so
 * they can be used in other projects.
 */
export const ballAndSocket: ExampleSpec = {
  id: "ball-and-socket",
  name: "Ball and socket",
  description: "A ball and four sockets with gaps 0.1 to 0.4 mm (marked with pits): print it, try each, and keep the gap that fits.",
  explain: [
    { say: "This is a ball joint that you print in two parts and push together afterwards. The ball is on a neck, and the socket clicks over it. Because every printer is a little different, the example prints one ball and four sockets with different gaps, so you can find which one fits your printer best." },
    { say: "gap_min is the gap of the first socket. gap_step is how much bigger each next socket's gap is. The gap is the room between the ball and the inside of the socket.", point: "field:gap_min.value" },
    { say: "Each socket has a few small pits in the bottom, one to four of them, so you can tell which socket is which. Try the ball in each one, and keep the gap that pushes in with a click and still turns easily.", point: "script:tag" },
    { say: "The slits cut the socket into flaps. The setting slits says how many, and slit_w says how wide each slit is. The flaps bend outward a little to let the ball in, and then spring back to hold it.", point: "field:slits.value" },
    { say: "wall is how thick the socket's wall is. It is thin on purpose, so the flaps can bend.", point: "field:wall.value" },
    { say: "The ball is made by the script ball_part. It is a sphere on a thin neck that stands on a round foot.", point: "script:ball_part" },
    { say: "build makes the ball once. Then a repeat block makes the four sockets in a row. The counter i says which socket it is, so each one gets a bigger gap and one more pit.", point: "field:repeat#1.counter" },
    { say: "The socket comes from socket_part. The opening at the top is a little narrower than the ball, so the rim has to bend to let the ball in. Above the rim the opening widens like a cone so the neck can tilt far.", point: "script:socket_part" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        set name=r value=6
        set name=neck_r value=2
        set name=neck value=10
        # thin walls, so the flaps can bend
        set name=wall value=2
        # the slits cut the socket into this many flaps (an even number), each slit_w wide and
        # running from the top down to slit_depth below the ball's middle
        set name=slits value=6
        set name=slit_w value=1
        set name=slit_depth value=6
        # the gaps to try: the first socket's, and how much more each next one has
        set name=gap_min value=0.1
        set name=gap_step value=0.1
        # how far apart the sockets are: wide enough for the biggest
        set name=pitch value="2 * (r + gap_min + 3 * gap_step + wall) + 8"
      `,
    },
    {
      name: BUILD,
      text: `
        use name=ball_part values="r, neck_r, neck"
        # the sockets sit in a row beside the ball, each with its pits counting 1, 2, 3, 4
        repeat times=4 counter=i
          transform x="pitch * (i + 1)"
            use name=socket_part values="r, gap_min + gap_step * i, wall, slits, slit_w, slit_depth, i + 1"
      `,
    },
    {
      name: "ball_part",
      inputs: "r, neck_r, neck",
      text: `
        # A ball of radius r on a neck neck long and neck_r wide, standing on a round foot
        # (r + 2 wide, 3 high). The ball's middle is r + 2 + neck above the foot's bottom.
        union name="ball part"
          cylinder name=foot r="r + 2" h=3
          cylinder name=neck r=neck_r h="3 + neck"
          sphere name=ball r=r z="3 + neck - 1"
      `,
    },
    {
      name: "socket_part",
      inputs: "r, gap, wall, slits, slit_w, slit_depth, n",
      text: `
        # A socket for a ball of radius r, standing on its flat bottom with the opening up.
        # The cavity is bigger than the ball by gap, the walls are wall thick, and slits
        # slit_w wide (an even number of them) cut from the top down to slit_depth below the
        # cavity's middle make flaps that bend out to let the ball in. The bottom has n pits
        # (none if n is 0) that say which socket of a row this is.
        set name=cavity value="r + gap"
        set name=outer value="cavity + wall"
        # the opening is a little narrower than the ball, so the rim has to bend open to let it in
        set name=opening value="r * 0.88"
        # the rim, where the opening meets the cavity, is this high above the cavity's middle
        set name=rim value="sqrt(cavity * cavity - opening * opening)"
        # above the rim the opening widens as a cone, 60 degrees from the axis, so the neck
        # leans on the rim and not on the socket's top edge. The socket ends 1 mm above the rim.
        set name=spread value="tan(60)"
        set name=mouth value="opening + spread"
        subtract name="socket part"
          union name=outside
            cylinder name=lower r=outer h=outer
            cylinder name=taper r=outer top="min(outer, mouth + 0.8)" h="rim + 1" z=outer
          sphere name=cavity r=cavity z=wall
          # the cone starts a little below the rim, narrower, inside the cavity
          cylinder name=cone r="opening - 0.3 * spread" top="mouth + spread" h=2.3 z="outer + rim - 0.3"
          # each box makes two slits, on opposite sides, and the first is turned off the axes
          repeat times="slits / 2" counter=i
            transform rz="15 + 360 / slits * i"
              box name=slit w="2 * outer + 2" d=slit_w h="slit_depth + rim + 3" z="outer - slit_depth"
          use name=tag values=n
      `,
    },
    tagScript,
  ],
};
