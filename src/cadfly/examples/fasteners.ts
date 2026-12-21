import { BUILD } from "blockspression/src/language/types";
import type { ExampleSpec } from "./types";

/**
 * Examples of fasteners, fits and springs: the small features that hold
 * printed parts together or let them move. Each one is sized from variables
 * (screw size, clearance, number of turns) so that it can be adjusted for a
 * printer, and the parts that must stay apart keep a clearance of 0.4 mm
 * unless the example is testing the clearance itself. Where a part moves, a
 * variable poses it, and the pose is worked out so that nothing overlaps
 * wherever the variable is set.
 */

/**
 * The "Clearance test coupon" example: five pins, each captured in a hole of
 * a slightly different size, printed in place on one plate. The first hole is
 * `first_gap` bigger than its pin all round and each next one is `gap_step`
 * more, so the pins that turn freely tell what gap the printer holds. Each pin
 * has a foot under the plate and a head above it, so it cannot fall out, and
 * is a gap of 0.4 from the plate above and below (the layer gap).
 */
export const clearanceTestCoupon: ExampleSpec = {
  id: "clearance-test-coupon",
  name: "Clearance test coupon",
  description: "Five pins captured in holes with gaps of 0.1 to 0.5 mm, printed in place. The tightest gap that still turns is your printer's clearance.",
  scripts: [
    {
      collapsed: true,
      text: `
      # the radius of each pin's shaft, and how much bigger the first hole is
      set name=pin_radius value=2
      set name=first_gap value=0.1
      set name=gap_step value=0.1
      set name=pairs value=5
      set name=plate_thick value=3
      set name=spacing value=14
      # the gap between a pin's foot or head and the plate
      set name=layer_gap value=0.4
      set name=foot_thick value=0.8
      set name=head_thick value=1
      # -- heights: the plate floats a layer gap above the feet --
      set name=plate_z value="foot_thick + layer_gap"
      set name=head_z value="plate_z + plate_thick + layer_gap"
      set name=left value="0 - (pairs - 1) / 2 * spacing"
      `,
    },
    {
      name: BUILD,
      text: `
      # the plate: the first hole at the left is the tightest, the last the loosest
      subtract name=plate
        box w="pairs * spacing" d=spacing h=plate_thick z=plate_z
        repeat times=pairs counter=i
          cylinder r="pin_radius + first_gap + i * gap_step" h="plate_thick + 2" x="left + i * spacing" z="plate_z - 1"
      # the pins: a shaft with a wide foot and a wide head, all one body each
      union name=pins
        repeat times=pairs counter=i
          cylinder r="pin_radius + 2" h=foot_thick x="left + i * spacing"
          cylinder r=pin_radius h="head_z + head_thick" x="left + i * spacing"
          cylinder r="pin_radius + 2" h=head_thick x="left + i * spacing" z=head_z
      `,
    },
  ],
};

/**
 * The "Nut trap" example: a plate with a hole for an M3 screw and a hexagonal
 * pocket for its nut, halfway through the plate. A slot runs from the pocket to
 * the edge, so the nut is slid in from the side after printing. The pocket is
 * the nut's width across the flats plus a little slack each side, and the
 * hexagon's corners are placed so that the slot is exactly as wide as the
 * pocket is across.
 */
export const nutTrap: ExampleSpec = {
  id: "nut-trap",
  name: "Nut trap",
  description: "A plate with a screw hole and a hexagonal pocket for an M3 nut, with a slot to slide the nut in from the side.",
  build: `
    # an M3 nut is 5.5 across the flats and 2.4 thick; the screw's hole is a little over 3 wide
    set name=nut_flats value=5.5
    set name=nut_thick value=2.4
    set name=slack value=0.2
    set name=screw_radius value=1.7
    set name=plate_w value=30
    set name=plate_d value=20
    set name=plate_thick value=8
    # the height where the pocket starts
    set name=pocket_z value=3
    # the pocket is across the flats at its widest point, and the corners are further out
    set name=pocket_flats value="nut_flats + 2 * slack"
    set name=pocket_corner value="pocket_flats / 2 / cos(30)"
    set name=pocket_height value="nut_thick + slack"
    subtract name=plate
      box w=plate_w d=plate_d h=plate_thick
      cylinder name="screw hole" r=screw_radius h="plate_thick + 2" z=-1
      # the pocket: a hexagon with its corners on the x axis
      extrude name=pocket offset=pocket_z height=pocket_height
        polygon
          repeat times=6 counter=i
            point u="pocket_corner * cos(i * 60)" v="pocket_corner * sin(i * 60)"
      # the slot: as wide as the pocket is across, from its middle to past the plate's edge
      box name=slot w="plate_w / 2 + 1" d=pocket_flats h=pocket_height x="(plate_w / 2 + 1) / 2" z=pocket_z
  `,
};

/**
 * The "Countersunk hole" example: a plate with a hole whose top is a cone, so
 * a flat-head screw sits flush. The cone is worked out from the screw: a
 * 90 degree head is as deep as its radius minus the shank's, and the hole is a
 * little wider than the screw all round. A screw is shown seated in the hole;
 * `lift` raises it out.
 */
export const countersunkHole: ExampleSpec = {
  id: "countersunk-hole",
  name: "Countersunk hole",
  description: "A plate with a countersunk hole sized from the screw's head, and the flat-head screw sitting flush in it. Lift raises the screw.",
  scripts: [
    {
      text: `
    # an M3 flat-head screw: a shank 3 wide and a head 6 across
    set name=shank_radius value=1.5
    set name=head_radius value=3
    set name=slack value=0.2
    set name=plate_size value=30
    set name=plate_thick value=6
    set name=screw_length value=12
    # how far the screw is lifted out of the hole (mm)
    set name=lift value=0
    # a 90 degree head grows one mm wider for each mm it rises
    set name=head_depth value="head_radius - shank_radius"
    set name=cone_bottom value="plate_thick - head_depth"
      `,
    },
    {
      name: BUILD,
      text: `
    subtract name=plate
      box w=plate_size d=plate_size h=plate_thick
      cylinder name="shank hole" r="shank_radius + slack" h="plate_thick + 2" z=-1
      # the cone is the head's cone made slack bigger, and carried on a mm past the top face
      cylinder name=countersink r="shank_radius + slack" top="head_radius + slack + 1" h="head_depth + 1" z=cone_bottom
    union name=screw
      cylinder r=shank_radius h="screw_length + head_depth" z="cone_bottom - screw_length + lift"
      cylinder r=shank_radius top=head_radius h=head_depth z="cone_bottom + lift"
      `,
    },
  ],
};

/**
 * The "Heat-set insert boss" example: a round post on a plate, with a blind
 * hole for a brass heat-set insert, which is pressed in with a hot iron. The
 * hole is a bit narrower than the insert so that melted plastic grips it. A cone
 * at the mouth guides the insert, and a deeper, narrower pocket at the bottom
 * takes the plastic the insert pushes ahead of it. A fillet at the foot of the
 * boss makes it stronger.
 */
export const heatSetInsertBoss: ExampleSpec = {
  id: "heat-set-insert-boss",
  name: "Heat-set insert boss",
  description: "A boss with a hole for an M3 heat-set insert: a guide cone at the mouth, a relief pocket at the bottom, and a filleted foot.",
  build: `
    # an M3 insert is about 4.6 across and 5.7 long; the hole is 4.0 wide, narrower than the insert
    set name=insert_length value=5.7
    set name=hole_radius value=2
    set name=boss_radius value=5
    set name=boss_height value=9
    set name=foot_fillet value=1.5
    # the extra depth for plastic that is pushed down, and how much narrower that is
    set name=relief value=1.5
    set name=relief_radius value=1.4
    # the guide cone at the mouth is this much wider than the hole at the top
    set name=lead_in value=0.6
    set name=base_thick value=3
    set name=base_size value=30
    set name=hole_depth value="insert_length + 0.5"
    set name=floor_z value="base_thick + boss_height - hole_depth"
    subtract name=boss
      fillet radius=foot_fillet
        box w=base_size d=base_size h=base_thick
        cylinder r=boss_radius h="base_thick + boss_height"
      cylinder name="insert hole" r=hole_radius h="hole_depth + 1" z=floor_z
      cylinder name="relief pocket" r=relief_radius h="relief + 0.01" z="floor_z - relief"
      cylinder name="guide cone" r=hole_radius top="hole_radius + lead_in + 1" h="lead_in + 1" z="base_thick + boss_height - lead_in"
  `,
};

/**
 * The "Standoff" example: a hexagonal spacer with a hole for a screw, and
 * next to it a stacked pair. The upper one of the pair has a recess in its
 * foot and the lower one a spigot on its head, so the two line up. `lift`
 * raises the upper one off the lower one.
 */
export const standoff: ExampleSpec = {
  id: "standoff",
  name: "Standoff",
  description: "A hexagonal standoff with a through hole, and a stacked pair that locate on each other with a spigot and a recess. Lift separates the pair.",
  scripts: [
    {
      text: `
    set name=flats value=8
    set name=height value=10
    set name=hole_radius value=1.7
    # the pair's spigot and the recess it fits in, with a gap all round
    set name=spigot_radius value=3
    set name=spigot_height value=2
    set name=gap value=0.2
    # how far the upper standoff of the pair is lifted off the lower one
    set name=lift value=0
    set name=corner value="flats / 2 / cos(30)"
    set name=pair_x value=12
      `,
    },
    {
      name: BUILD,
      text: `
    # a lone standoff
    subtract name=standoff
      extrude height=height
        polygon
          repeat times=6 counter=i
            point u="corner * cos(i * 60) - pair_x" v="corner * sin(i * 60)"
      cylinder r=hole_radius h="height + 2" x="0 - pair_x" z=-1
    # the pair: the lower one has the spigot
    subtract name="lower standoff"
      union
        extrude height=height
          polygon
            repeat times=6 counter=i
              point u="corner * cos(i * 60) + pair_x" v="corner * sin(i * 60)"
        cylinder r=spigot_radius h="spigot_height + height" x=pair_x
      cylinder r=hole_radius h="height + spigot_height + 2" x=pair_x z=-1
    # the upper one has a recess a little deeper and wider than the spigot
    subtract name="upper standoff"
      extrude offset="height + lift" height=height
        polygon
          repeat times=6 counter=i
            point u="corner * cos(i * 60) + pair_x" v="corner * sin(i * 60)"
      cylinder r="spigot_radius + gap" h="spigot_height + gap + 1" x=pair_x z="height + lift - 1"
      cylinder r=hole_radius h="height + 2" x=pair_x z="height + lift - 1"
      `,
    },
  ],
};

/**
 * The "Jar and lid" example: a jar with a threaded neck, and a lid that
 * screws on to it. The thread is a shape with two lobes, extruded with a twist
 * so that the lobes spiral: a double-start thread. The lid's inside is the same
 * shape a gap bigger, twisted the same way at the same height, so turning the
 * lid carries it along the thread without touching. `turn` turns the lid and
 * raises it, one lead for each full turn, and `lift` raises it straight up
 * (it only clears the thread once it is above the neck).
 */
export const jarAndLid: ExampleSpec = {
  id: "jar-and-lid",
  name: "Jar and lid",
  description: "A jar with a threaded neck and a lid that screws on, made by twisting a two-lobed shape. Turn unscrews the lid; lift raises it.",
  scripts: [
    {
      collapsed: true,
      text: `
    # the thread is a circle of radius core with two ridges that rise depth above it
    set name=core value=14
    set name=depth value=1.4
    set name=pitch value=3
    set name=gap value=0.4
    set name=body_radius value=18
    set name=body_height value=30
    set name=neck_height value=7
    set name=bore value=12
    set name=floor_thick value=2
    set name=lid_height value=10
    set name=roof value=2
    set name=steps value=72
    # how far the lid has been turned off (degrees), and how far it has been lifted (mm) beyond that
    set name=turn value=0
    set name=lift value=0
    # a shape with two lobes comes back to itself after half a turn, so a full turn rises two pitches
    set name=lead value="2 * pitch"
    set name=thread_start value="body_height - 0.5"
    # the lid sits a gap above the jar's shoulder; its inside starts 1 below its rim
    set name=lid_z value="body_height + gap"
    set name=hole_start value="lid_z - 1"
    set name=hole_height value="lid_height - roof + 1"
    # how far the lobes of the lid's hole have turned from the jar's at that height
    set name=phase value="360 * (hole_start - thread_start) / lead"
      `,
    },
    {
      name: BUILD,
      text: `
    subtract name=jar
      union
        cylinder r=body_radius h=body_height
        extrude offset=thread_start height="neck_height + 0.5" twist="360 * (neck_height + 0.5) / lead"
          polygon
            repeat times=steps counter=i
              set name=angle value="i * 360 / steps"
              set name=radius value="core + depth * (1 + cos(2 * angle)) / 2"
              point u="radius * cos(angle)" v="radius * sin(angle)"
      cylinder name=cavity r=bore h="body_height + neck_height" z=floor_thick
    transform rz=turn z="turn / 360 * lead + lift"
      subtract name=lid
        cylinder r=body_radius h=lid_height z=lid_z
        extrude offset=hole_start height=hole_height twist="360 * hole_height / lead"
          polygon
            repeat times=steps counter=i
              set name=angle value="i * 360 / steps"
              set name=radius value="core + gap + depth * (1 + cos(2 * (angle - phase))) / 2"
              point u="radius * cos(angle)" v="radius * sin(angle)"
      `,
    },
  ],
};

/**
 * The "Cantilever snap fit" example: a base with a flexible beam that has a
 * hook at its tip, and a lid with a window that the beam stands in. A lid
 * pushed down the beam is stopped by the hook until the beam is bent aside,
 * and once the lid is past, the beam springs back and the hook holds it. The
 * beam is `beam_length` long and `beam_thickness` thick, and the hook sticks
 * out `overhang`. `flex` bends the beam (mm at the tip) and `drop` raises the
 * lid off its seat.
 */
export const cantileverSnapFit: ExampleSpec = {
  id: "cantilever-snap-fit",
  name: "Cantilever snap fit",
  description: "A beam with a hook holds a lid in place. Raise the lid with drop and it hits the hook; bend the beam with flex and it passes.",
  scripts: [
    {
      collapsed: true,
      text: `
    set name=beam_length value=12
    set name=beam_thickness value=1.6
    set name=beam_width value=8
    # how far the hook sticks out beyond the beam, and how tall it is
    set name=overhang value=1.2
    set name=hook_height value=2.5
    set name=gap value=0.4
    set name=lid_thick value=3
    set name=base_thick value=3
    # how far the tip of the beam is bent aside (mm), and how far the lid is raised from its seat (mm)
    set name=flex value=0
    set name=drop value=0
    # the hook's flat underside is here, and the lid sits a gap below it
    set name=hook_z value="base_thick + beam_length - hook_height"
    set name=lid_z value="hook_z - gap - lid_thick"
    # the two rails the lid rests on, a gap below it
    set name=rail_height value="lid_z - gap - base_thick"
    # a rigid beam bent about its root: the angle that moves the tip by flex
    set name=bend value="flex / beam_length * 180 / pi"
      `,
    },
    {
      name: BUILD,
      text: `
    union name=base
      box w=32 d=22 h=base_thick
      repeat times=2 counter=k
        box w=28 d=3 h=rail_height y="(2 * k - 1) * 7.5" z=base_thick
      # the beam is drawn with its root at the origin, and a mm of it in the base
      transform z=base_thick ry="0 - bend"
        union
          box w=beam_thickness d=beam_width h="beam_length + 1" x="beam_thickness / 2" z=-1
          # the hook: a flat underside to catch the lid, and a slope on top to push the lid away
          transform rx=90 y="beam_width / 2"
            extrude height=beam_width
              polygon
                point u="beam_thickness - 0.2" v="beam_length - hook_height"
                point u="beam_thickness + overhang" v="beam_length - hook_height"
                point u=beam_thickness v=beam_length
                point u="beam_thickness - 0.2" v=beam_length
    # the lid has a window that the beam stands in, with room for it to bend away
    subtract name=lid
      box w=28 d=20 h=lid_thick z="lid_z + drop"
      box name=window w="beam_thickness + overhang + 2 * gap" d="beam_width + 2 * gap" h="lid_thick + 2" x="(beam_thickness - overhang) / 2" z="lid_z + drop - 1"
      `,
    },
  ],
};

/**
 * The "Ball detent" example: a disc that turns on an axle and clicks into
 * place at each of its notches. The disc has a conical dimple under it at each
 * notch, and a ball on a flexible arm rests in one of them. When the disc turns
 * the ball is pushed down, bending the arm, until it reaches the next dimple.
 * `turn` turns the disc, and the arm is bent by exactly as much as the disc
 * needs to get over the ball. Everything prints in place with a gap of 0.4.
 */
export const ballDetent: ExampleSpec = {
  id: "ball-detent",
  name: "Ball detent",
  description: "A disc that clicks round to six positions: a ball on a bending arm drops into a dimple under it. Turn spins the disc.",
  scripts: [
    {
      collapsed: true,
      text: `
    set name=notches value=6
    set name=gap value=0.4
    set name=ball_radius value=1.5
    # the dimple is a cone this deep, and this wide at its mouth, so its walls slope at 45 degrees
    set name=dimple_depth value=2.4
    # the ball and the dimples are this far from the axle
    set name=track value=14
    set name=disc_radius value=20
    set name=disc_thick value=4
    set name=axle_radius value=3
    set name=arm_length value=12
    set name=arm_thick value=1.6
    set name=arm_width value=5
    set name=floor_thick value=2
    # the room under the arm, for it to bend down into
    set name=arm_room value=3
    # how far the disc has turned, in degrees
    set name=turn value=0
    # -- heights --
    set name=pitch value="360 / notches"
    set name=arm_z value="floor_thick + arm_room"
    # the ball's center at rest, when it is in a dimple
    set name=ball_rest value="arm_z + arm_thick + 0.5"
    # how far the ball must be from a surface: its radius and the gap
    set name=near value="ball_radius + gap"
    # the disc's underside: the ball, resting in the dimple, is a gap from the cone's walls
    set name=disc_z value="ball_rest + 1.41421 * near - dimple_depth"
    # -- where the ball is for this turn --
    # how far the nearest dimple is from the ball, as a distance along the straight line
    set name=offset value="((turn + pitch / 2) % pitch) - pitch / 2"
    set name=distance value="abs(2 * track * sin(offset / 2))"
    # the walls of the cone run out at this distance, and past it the ball is held down by the flat underside
    set name=cone_edge value="dimple_depth - 0.41421 * near"
    set name=along value="min(distance, cone_edge)"
    set name=ball_height value="min(ball_rest, disc_z + dimple_depth - along - 1.41421 * near)"
    set name=tilt value="(ball_rest - ball_height) / arm_length * 180 / pi"
      `,
    },
    {
      name: BUILD,
      text: `
    union name=base
      cylinder r="track + arm_length + 6" h=floor_thick
      # the axle, with a head that keeps the disc on
      cylinder r=axle_radius h="disc_z + disc_thick + gap + 1.5"
      cylinder r="axle_radius + 2.5" h=1.5 z="disc_z + disc_thick + gap"
      # the arm is held at its far end and carries the ball at its near end; it is drawn with its root at the origin
      box w=4 d=arm_width h="arm_z + arm_thick" x="track + arm_length + 2"
      transform x="track + arm_length" z=arm_z ry="0 - tilt"
        union
          box w="arm_length + 1" d=arm_width h=arm_thick x="0 - (arm_length - 1) / 2"
          sphere r=ball_radius x="0 - arm_length" z="ball_rest - arm_z - ball_radius"
    transform rz=turn
      subtract name=disc
        union
          cylinder r=disc_radius h=disc_thick z=disc_z
          cylinder r=6 h="disc_z + disc_thick - floor_thick - gap" z="floor_thick + gap"
        cylinder name=axle_hole r="axle_radius + gap" h="disc_z + disc_thick" z=floor_thick
        repeat times=notches counter=i
          # a cone with its point up, wide at the underside
          cylinder name=dimple r="dimple_depth + 1" top=0 h="dimple_depth + 1" x="track * cos(i * pitch)" y="track * sin(i * pitch)" z="disc_z - 1"
      `,
    },
  ],
};

/**
 * The "Coil spring" example: a compression spring printed as one piece. A
 * circle is swept along a helix made by a `repeat` of path points, one every
 * few degrees, and a flat ring at each end gives it a bed to print on and a
 * face to push against. `squeeze` compresses it by closing up the pitch; it may
 * go as far as the turns times the pitch minus the wire's thickness, where the
 * coils touch (further, the wire would run into itself).
 */
export const coilSpring: ExampleSpec = {
  id: "coil-spring",
  name: "Coil spring",
  description: "A printable compression spring: a circle swept along a helix, with a flat ring at each end. Squeeze compresses it.",
  scripts: [
    {
      text: `
    set name=turns value=6
    set name=wire_radius value=1.2
    set name=coil_radius value=6
    # the rise of the wire for each turn, center to center
    set name=pitch value=4
    # the points of the path in each turn
    set name=steps value=24
    # the thickness of the flat rings at the ends
    set name=cap value=1
    # how far the spring is compressed (mm): the pitch closes up evenly
    set name=squeeze value=0
    set name=live_pitch value="pitch - squeeze / turns"
    set name=top value="2 * wire_radius + turns * live_pitch"
      `,
    },
    {
      name: BUILD,
      text: `
    union name=spring
      sweep name=coil
        circle r=wire_radius
        repeat times="turns * steps + 1" counter=i
          set name=angle value="i * 360 / steps"
          vertex x="coil_radius * cos(angle)" y="coil_radius * sin(angle)" z="wire_radius + i * live_pitch / steps"
      # the rings, as wide as the wire, that the ends are joined to
      extrude name="bottom ring" height=cap
        circle r="coil_radius + wire_radius"
        circle r="coil_radius - wire_radius" hole
      extrude name="top ring" height=cap offset="top - cap"
        circle r="coil_radius + wire_radius"
        circle r="coil_radius - wire_radius" hole
      `,
    },
  ],
};

/**
 * The "Leaf spring" example: a flexure, a thin zigzag strip that joins a
 * fixed block to a free platform in one piece. The strip runs back and forth
 * across the gap, so a push on the platform bends each bar a little and the
 * whole strip gives a lot. A stop block, a gap past the platform's travel, is
 * printed in place beside it. `pull` moves the platform away from the block
 * by spreading the bars, up to the stop.
 */
export const leafSpring: ExampleSpec = {
  id: "leaf-spring",
  name: "Leaf spring",
  description: "A thin zigzag strip joins a fixed block to a free platform in one piece, with a stop beside it. Pull moves the platform.",
  scripts: [
    {
      collapsed: true,
      text: `
    # the strip is made of bars this thick and long, side by side this far apart, center to center
    set name=bars value=5
    set name=bar_thick value=1.2
    set name=bar_length value=12
    set name=pitch value=3
    set name=height value=6
    set name=block_width value=16
    set name=platform_length value=8
    set name=gap value=0.4
    # how far the platform can go before the stop (mm), and how far it has been pulled
    set name=travel value=4
    set name=pull value=0
    set name=live_pitch value="pitch + pull / (bars + 1)"
    # where each bar's center is: the fixed block's face is at x=0, as if it were bar -1
    set name=end_y value="bar_length / 2 - bar_thick / 2"
    set name=platform_x value="(bars + 1) * live_pitch - bar_thick"
      `,
    },
    {
      name: BUILD,
      text: `
    union name=spring
      box w=6 d=block_width h=height x=-3
      repeat times=bars counter=i
        box w=bar_thick d=bar_length h=height x="(i + 1) * live_pitch - bar_thick / 2"
      # the link that joins each bar to the next, alternately at the far and the near end
      repeat times="bars - 1" counter=i
        set name=side value="1 - 2 * (i % 2)"
        box w="live_pitch + bar_thick" d=bar_thick h=height x="(i + 1.5) * live_pitch - bar_thick / 2" y="side * end_y"
      # the first bar joins the block at its near end; the last joins the platform at its free end
      box w="live_pitch + 0.5" d=bar_thick h=height x="live_pitch / 2 - 0.25" y="0 - end_y"
      set name=last_side value="1 - 2 * ((bars - 1) % 2)"
      box w="live_pitch + 0.5" d=bar_thick h=height x="bars * live_pitch - bar_thick + live_pitch / 2 + 0.25" y="last_side * end_y"
      box w=platform_length d=block_width h=height x="platform_x + platform_length / 2"
    box name=stop w=3 d=block_width h=height x="(bars + 1) * pitch - bar_thick + platform_length + travel + gap + 1.5"
      `,
    },
  ],
};
