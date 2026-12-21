import { BUILD } from "blockspression/src/language/types";
import type { ExampleSpec } from "./types";

/**
 * Examples of the joints of woodworking, drawn so that they can be printed.
 * Each one is two parts (sometimes a third, a loose key or a screw) that fit
 * together with room to spare. `clearance` is that room in mm, 0.2 by default,
 * which suits a press or glue fit on most printers, and `apart` pulls the
 * second part away by that many mm: 0 puts the joint together, and a larger
 * number shows the parts side by side. A clearance below 0 makes a part too big
 * for its place, and the parts then overlap (and are drawn red).
 */

/**
 * The "Mortise and tenon" example: the strongest joint of a wooden frame. The
 * end of a rail is cut down to a tongue (the tenon), which goes into a
 * rectangular pocket (the mortise) in the side of a post. The pocket is wider,
 * taller and deeper than the tenon by `clearance`.
 */
export const mortiseAndTenon: ExampleSpec = {
  id: "mortise-and-tenon",
  name: "Mortise and tenon",
  description: "A rail ends in a tenon that fits a mortise in a post, with clearance to spare. Set apart to 0 to push it home.",
  scripts: [
    {
      collapsed: true,
      text: `
    # 0.2 mm of clearance suits a press or glue fit
    set name=clearance value=0.2
    # how far the rail is pulled out of the post (0 = assembled)
    set name=apart value=12
    set name=post_size value=30
    set name=post_h value=50
    set name=rail_d value=20
    set name=rail_h value=26
    set name=rail_len value=50
    set name=rail_z value=12
    set name=tenon_w value=10
    set name=tenon_h value=14
    set name=tenon_len value=14
    # the mortise is a little deeper than the tenon is long
    set name=mortise_depth value="tenon_len + clearance"
    # the face of the post that the rail meets, and the height of the rail's middle
    set name=face value="post_size / 2"
    set name=mid_z value="rail_z + rail_h / 2"
      `,
    },
    {
      name: BUILD,
      text: `
    subtract name=post
      box w=post_size d=post_size h=post_h
      box name=mortise w="mortise_depth + 1" d="tenon_w + 2 * clearance" h="tenon_h + 2 * clearance" x="face - mortise_depth / 2 + 0.5" z="mid_z - tenon_h / 2 - clearance"
    union name=rail
      box name="rail body" w=rail_len d=rail_d h=rail_h x="face + apart + rail_len / 2" z=rail_z
      # the tenon starts 1 inside the rail so that the two are one piece
      box name=tenon w="tenon_len + 1" d=tenon_w h=tenon_h x="face + apart - tenon_len / 2 + 0.5" z="mid_z - tenon_h / 2"
      `,
    },
  ],
};

/**
 * The "Half lap joint" example: two bars that cross and end up flush. Each is
 * cut away over half its thickness where the other lies, one from the top and
 * one from the bottom, so the two cuts fill each other. The notches are wider
 * than the bar that goes in, and the lower bar's notch is deeper, by
 * `clearance`.
 */
export const halfLapJoint: ExampleSpec = {
  id: "half-lap-joint",
  name: "Half lap joint",
  description: "Two bars cross, each cut away over half its thickness, so they lie flush. Set apart to 0 to lower one onto the other.",
  scripts: [
    {
      text: `
    # 0.2 mm of clearance suits a press or glue fit
    set name=clearance value=0.2
    # how far the second bar is lifted off the first (0 = assembled)
    set name=apart value=12
    set name=bar_w value=20
    set name=bar_h value=10
    set name=bar_len value=60
      `,
    },
    {
      name: BUILD,
      text: `
    subtract name="lower bar"
      box w=bar_len d=bar_w h=bar_h
      # the notch is open at the top and half the bar deep
      box name=notch w="bar_w + 2 * clearance" d="bar_w + 2" h="bar_h / 2 + 1" z="bar_h / 2"
    subtract name="upper bar"
      box w=bar_w d=bar_len h=bar_h z=apart
      # the notch is open at the bottom, and clearance deeper than half so that
      # the bar rests on the lower one with room to spare
      box name=notch w="bar_w + 2" d="bar_w + 2 * clearance" h="bar_h / 2 + clearance + 1" z="apart - 1"
      `,
    },
  ],
};

/**
 * The "Bridle joint" example: a rail meets the top of a post. The post's top
 * is cut with a slot open at the top and through its width, and the end of the
 * rail is cut down to a tongue that fills it, so the rail's cheeks sit against
 * the post. The slot is wider and deeper than the tongue by `clearance`.
 */
export const bridleJoint: ExampleSpec = {
  id: "bridle-joint",
  name: "Bridle joint",
  description: "A rail ends in a tongue that fits a slot open across the top of a post. Set apart to 0 to slide the rail on.",
  scripts: [
    {
      text: `
    # 0.2 mm of clearance suits a press or glue fit
    set name=clearance value=0.2
    # how far the rail is pulled away from the post (0 = assembled)
    set name=apart value=12
    set name=post_size value=20
    set name=post_h value=40
    set name=rail_h value=16
    set name=rail_len value=50
    set name=tongue value=8
      `,
    },
    {
      name: BUILD,
      text: `
    subtract name=post
      box w=post_size d=post_size h=post_h
      # the slot runs through the post from front to back and is open at the top
      box name=slot w="tongue + 2 * clearance" d="post_size + 2" h="rail_h + clearance + 1" z="post_h - rail_h - clearance"
    union name=rail
      box name=body w=post_size d=rail_len h=rail_h y="post_size / 2 + apart + rail_len / 2" z="post_h - rail_h"
      # the tongue goes all the way through the post, and 1 into the rail
      box name=tongue w=tongue d="post_size + 1" h=rail_h y="apart + 0.5" z="post_h - rail_h"
      `,
    },
  ],
};

/**
 * The "Miter joint" example: two bars that meet at a right angle, each cut at
 * 45 degrees. A miter hides the end grain but has nothing to hold it, so a thin
 * key (a spline) sits in a slot cut across the joint. The faces of the miter are
 * `clearance` apart, and the slot is bigger than the key by `clearance` all
 * round.
 */
export const miterJoint: ExampleSpec = {
  id: "miter-joint",
  name: "Miter joint",
  description: "Two bars meet at a right angle, each cut at 45 degrees, held by a thin key in a slot across the joint. Set apart to 0 to close it.",
  scripts: [
    {
      collapsed: true,
      text: `
    # 0.2 mm of clearance suits a press or glue fit
    set name=clearance value=0.2
    # how far the second bar is pulled away (0 = assembled)
    set name=apart value=15
    set name=bar_w value=20
    set name=bar_h value=16
    set name=bar_len value=50
    set name=key_len value=16
    set name=key_t value=3
    set name=key_h value=10
    # each mitered face is moved back by this much from the line through the
    # corner, so that they are clearance apart
    set name=back value="clearance / sqrt(2)"
    set name=key_z value="(bar_h - key_h) / 2"
      `,
    },
    {
      name: BUILD,
      text: `
    subtract name="first bar"
      extrude name="first bar outline" plane=XY height=bar_h
        polygon
          point u=back v=0
          point u=bar_len v=0
          point u=bar_len v=bar_w
          point u="bar_w + back" v=bar_w
      # the slot for the key lies across the miter, at its middle
      transform x="bar_w / 2" y="bar_w / 2" z="key_z - clearance" rz=-45
        box name="key slot" w="key_len + 2 * clearance" d="key_t + 2 * clearance" h="key_h + 2 * clearance"
    subtract name="second bar"
      extrude name="second bar outline" plane=XY height=bar_h
        polygon
          point u=0 v="back + apart"
          point u=bar_w v="bar_w + back + apart"
          point u=bar_w v="bar_len + apart"
          point u=0 v="bar_len + apart"
      transform x="bar_w / 2" y="bar_w / 2 + apart" z="key_z - clearance" rz=-45
        box name="key slot" w="key_len + 2 * clearance" d="key_t + 2 * clearance" h="key_h + 2 * clearance"
    transform x="bar_w / 2" y="bar_w / 2" z=key_z rz=-45
      box name=key w=key_len d=key_t h=key_h
      `,
    },
  ],
};

/**
 * The "Tongue and groove" example: two boards joined edge to edge. One edge has
 * a groove cut along it and the other a tongue that fills it, so the boards
 * cannot move apart sideways and stay flat together. The groove is wider and
 * deeper than the tongue by `clearance`.
 */
export const tongueAndGroove: ExampleSpec = {
  id: "tongue-and-groove",
  name: "Tongue and groove",
  description: "Two boards joined edge to edge: a tongue along one edge fits a groove along the other. Set apart to 0 to join them.",
  scripts: [
    {
      text: `
    # 0.2 mm of clearance suits a press or glue fit
    set name=clearance value=0.2
    # how far the second board is slid away from the first (0 = assembled)
    set name=apart value=12
    set name=board_w value=40
    set name=board_len value=60
    set name=board_t value=14
    set name=tongue_t value=5
    set name=tongue_len value=6
    set name=edge value="board_w / 2"
      `,
    },
    {
      name: BUILD,
      text: `
    subtract name="grooved board"
      box w=board_w d=board_len h=board_t
      # the groove runs the whole length of the edge, and is a little deeper
      # than the tongue is long
      box name=groove w="tongue_len + clearance + 1" d="board_len + 2" h="tongue_t + 2 * clearance" x="edge - (tongue_len + clearance) / 2 + 0.5" z="(board_t - tongue_t) / 2 - clearance"
    union name="board with tongue"
      box name=board w=board_w d=board_len h=board_t x="edge + board_w / 2 + apart"
      # the tongue starts 1 inside the board so that the two are one piece
      box name=tongue w="tongue_len + 1" d=board_len h=tongue_t x="edge + apart - tongue_len / 2 + 0.5" z="(board_t - tongue_t) / 2"
      `,
    },
  ],
};

/**
 * The "Box joint corner" example: the corner of an open box. Two walls meet at
 * the corner with fingers that take turns going up the edge, as in a laser-cut
 * box, and a bottom panel slides into a groove cut along the inside of each
 * wall, with its corner cut away to clear the fingers. The notches are bigger
 * than the fingers by `clearance`, and the grooves bigger than the panel.
 */
export const boxJointCorner: ExampleSpec = {
  id: "box-joint-corner",
  name: "Box joint corner",
  description: "The corner of an open box: two walls with interlocking fingers, and a bottom panel in a groove along each wall. Set apart to 0 to close it.",
  scripts: [
    {
      collapsed: true,
      text: `
    # 0.2 mm of clearance suits a press or glue fit
    set name=clearance value=0.2
    # how far the second wall is slid away along its length (0 = assembled)
    set name=apart value=12
    set name=sheet value=4
    set name=finger value=8
    set name=layers value=5
    set name=run value=40
    set name=groove_depth value=2
    set name=base_t value=3
    set name=base_z value=4
    set name=tall value="layers * finger"
      `,
    },
    {
      name: BUILD,
      text: `
    # the first wall owns the fingers at even heights and the second the odd
    subtract name="first wall"
      box w=run d=sheet h=tall x="run / 2" y="sheet / 2"
      repeat times=layers counter=i
        if condition="i % 2 == 1"
          box name=notch w="sheet + clearance + 1" d="sheet + 2" h="finger + 2 * clearance" x="(sheet + clearance - 1) / 2" y="sheet / 2" z="i * finger - clearance"
      # the groove for the bottom panel, along the inside face, clear of the corner
      box name=groove w="run - sheet - clearance + 1" d="groove_depth + 1" h="base_t + 2 * clearance" x="(sheet + clearance + run + 1) / 2" y="sheet - groove_depth / 2 + 0.5" z="base_z - clearance"
    subtract name="second wall"
      box w=sheet d=run h=tall x="sheet / 2" y="run / 2 + apart"
      repeat times=layers counter=i
        if condition="i % 2 == 0"
          box name=notch w="sheet + 2" d="sheet + clearance + 1" h="finger + 2 * clearance" x="sheet / 2" y="(sheet + clearance - 1) / 2 + apart" z="i * finger - clearance"
      box name=groove w="groove_depth + 1" d="run - sheet - clearance + 1" h="base_t + 2 * clearance" x="sheet - groove_depth / 2 + 0.5" y="(sheet + clearance + run + 1) / 2 + apart" z="base_z - clearance"
    # the bottom panel, with its corner cut away to clear the fingers
    subtract name="bottom panel"
      box w="run - sheet + groove_depth - clearance" d="run - sheet + groove_depth - clearance" h=base_t x="(sheet - groove_depth + clearance + run) / 2" y="(sheet - groove_depth + clearance + run) / 2" z=base_z
      box name="corner" w="sheet + clearance + 1" d="sheet + clearance + 1" h="base_t + 2" x="(sheet + clearance - 1) / 2" y="(sheet + clearance - 1) / 2" z="base_z - 1"
      `,
    },
  ],
};

/**
 * The "Biscuit joint" example: two boards joined edge to edge by a biscuit, a
 * flat lens-shaped piece that sits half in a pocket in each board. The pockets
 * are the lens made bigger by `clearance` in every direction, and the pocket in
 * the second board moves with it.
 */
export const biscuitJoint: ExampleSpec = {
  id: "biscuit-joint",
  name: "Biscuit joint",
  description: "Two boards edge to edge, held by a lens-shaped biscuit that sits half in a pocket in each. Set apart to 0 to join them.",
  scripts: [
    {
      text: `
    # 0.2 mm of clearance suits a press or glue fit
    set name=clearance value=0.2
    # how far the second board is slid away from the first (0 = assembled)
    set name=apart value=12
    set name=board_w value=40
    set name=board_len value=50
    set name=board_t value=12
    set name=biscuit_len value=24
    set name=biscuit_w value=14
    set name=biscuit_t value=4
    set name=seam value="board_w / 2"
      `,
    },
    {
      name: BUILD,
      text: `
    # a lens is a sphere stretched to size: this is the unit sphere centered on the origin
    subtract name="first board"
      box w=board_w d=board_len h=board_t
      transform x=seam z="board_t / 2" sx="biscuit_len / 2 + clearance" sy="biscuit_w / 2 + clearance" sz="biscuit_t / 2 + clearance"
        sphere name=pocket r=1 z=-1
    subtract name="second board"
      box w=board_w d=board_len h=board_t x="seam + board_w / 2 + apart"
      transform x="seam + apart" z="board_t / 2" sx="biscuit_len / 2 + clearance" sy="biscuit_w / 2 + clearance" sz="biscuit_t / 2 + clearance"
        sphere name=pocket r=1 z=-1
    transform x=seam z="board_t / 2" sx="biscuit_len / 2" sy="biscuit_w / 2" sz="biscuit_t / 2"
      sphere name=biscuit r=1 z=-1
      `,
    },
  ],
};

/**
 * The "Pocket hole joint" example: a rail stands on a plate and is held to it
 * by a screw that goes in at a slant. A hole is drilled at 15 degrees from the
 * back of the rail, wide at the top for the screw's head and narrow below for
 * its shaft, and the screw comes out of the rail's foot into the plate. The
 * holes are wider than the screw by `clearance`, and the plate has a pilot hole
 * for the tip.
 */
export const pocketHoleJoint: ExampleSpec = {
  id: "pocket-hole-joint",
  name: "Pocket hole joint",
  description: "A rail on a plate, held by a screw that goes in at a slant through a pocket hole in its back. Set apart to 0 to stand it on the plate.",
  scripts: [
    {
      collapsed: true,
      text: `
    # 0.2 mm of clearance suits a press or glue fit
    set name=clearance value=0.2
    # how far the rail and its screw are lifted off the plate (0 = assembled)
    set name=apart value=15
    # the slant of the screw, in degrees from straight up
    set name=angle value=15
    set name=plate_t value=18
    set name=plate_size value=60
    set name=rail_w value=30
    set name=rail_t value=18
    set name=rail_h value=50
    set name=shaft_r value=2
    set name=head_r value=4
    set name=head_h value=2.5
    # distances along the screw, from where it leaves the rail's foot
    set name=pilot_depth value=10
    set name=counterbore_floor value=22
    set name=foot value="plate_t + apart"
      `,
    },
    {
      name: BUILD,
      text: `
    subtract name=plate
      box w=plate_size d=plate_size h=plate_t
      # the pilot hole for the screw's tip is turned the same way as the screw
      transform z=plate_t rx="-angle"
        cylinder name=pilot r="shaft_r + clearance" h="pilot_depth + 1" z="-pilot_depth"
    subtract name=rail
      box w=rail_w d=rail_t h=rail_h z=foot
      transform z=foot rx="-angle"
        cylinder name=channel r="shaft_r + clearance" h="counterbore_floor + 2" z=-1
      # the wide part of the hole, for the head, opens out of the back of the rail
      transform z=foot rx="-angle"
        cylinder name=counterbore r="head_r + clearance" h=30 z=counterbore_floor
    transform z=foot rx="-angle"
      union name=screw
        cylinder name=shaft r=shaft_r h="pilot_depth + counterbore_floor + clearance + 1" z="-pilot_depth"
        cylinder name=head r=head_r h=head_h z="counterbore_floor + clearance"
      `,
    },
  ],
};
