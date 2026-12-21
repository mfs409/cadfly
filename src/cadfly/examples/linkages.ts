import { BUILD } from "blockspression/src/language/types";
import type { ExampleSpec } from "./types";

/**
 * Examples of linkages: parts that move against each other. The first is a
 * hinge that is one piece, and flexes because a strip of it is thin. The rest
 * are printed in place: every moving part is a separate body, with a gap of
 * clearance (`gap`, 0.4 mm to begin with) at every surface that slides, so the
 * parts come off the printer already free to move. Each has a variable in
 * degrees (or mm for the chain) that puts its moving parts in a pose, so the
 * motion can be stepped through and the parts watched for touching.
 */

/**
 * The "Living hinge" example: two panels joined by a thin strip, all one body.
 * The strip is only `thick` thick and `strip` long, so it bends where the
 * panels do not, and printing it flat keeps its layers running along the
 * bend.
 */
export const livingHinge: ExampleSpec = {
  id: "living-hinge",
  name: "Living hinge",
  description: "Two panels joined by a thin strip, printed as one piece: the strip is thin enough to bend again and again.",
  scripts: [
    {
      text: `
    # The panels: how wide each is (across the hinge), how long (along the
    # hinge) and how thick.
    set name=panel_w value=30
    set name=panel_d value=40
    set name=panel_t value=3
    # The strip is the hinge. It is thick thick, which is only a few layers of
    # print, and it is strip long: the length is the room it has to bend in, so
    # a longer strip bends further without cracking. The two panels are strip
    # apart.
    set name=thick value=0.6
    set name=strip value=2
    # How far the strip reaches into each panel, so that it is one body with them.
    set name=lap value=0.5
      `,
    },
    {
      name: BUILD,
      text: `
    # Print this lying flat, as it is drawn. The strip is then the first few
    # layers, and the plastic runs along the strip, so it bends along its
    # layers and does not split between them. A strip that stood on its edge
    # would snap the first time it was bent. A thin strip also wants a
    # plastic that bends without cracking, such as PETG or polypropylene.
    # Bend it slowly the first time, and do not leave it bent for days.
    union name="living hinge"
      box name="left panel" w=panel_w d=panel_d h=panel_t x="-(panel_w + strip) / 2"
      box name="right panel" w=panel_w d=panel_d h=panel_t x="(panel_w + strip) / 2"
      box name="hinge strip" w="strip + 2 * lap" d=panel_d h=thick
      `,
    },
  ],
};

/**
 * The "Chain links" example: a chain of five links printed in place. Flat
 * links and upright links alternate, and each passes through the hole of the
 * next with `gap` of room, so the links are separate bodies that slide a few
 * mm along the chain (`stretch`, from -1.5 to 1.5 mm, from close to taut).
 * `chain_link` makes one link and `chain_links` puts them in a row.
 */
export const chainLinks: ExampleSpec = {
  id: "chain-links",
  name: "Chain links",
  description: "A chain of five separate links printed in place: each passes through the hole of the next with room to move.",
  scripts: [
    {
      text: `
        # The size of a link: how wide its bar is, how thick it is, and the size of
        # its hole. The hole is wider than a link is thick by gap on each side, so
        # the next link can pass through it with room to move.
        set name=bar value=3
        set name=wire value=3
        set name=gap value=0.4
        set name=hole_w value="wire + 2 * gap"
        set name=hole_l value=16
        # The links next to each other can be as close as half a link plus half a
        # gap, and as far apart as the hole is long less the gap, and a link two
        # along must not touch this one. The pitch (the distance between the
        # middles of neighbors) starts a little under halfway between, and stretch
        # moves it from there in mm: keep it between -1.5 and 1.5.
        set name=nearest value="(hole_l + 2 * bar + gap) / 2"
        set name=farthest value="hole_l - gap"
        set name=stretch value=0
        set name=pitch value="nearest + 0.4 * (farthest - nearest) + stretch"
      `,
    },
    {
      name: BUILD,
      text: `
        # Print the chain as it is drawn: the flat links hang in the upright links
        # and need supports under them, which come off once the chain is free.
        use name=chain_links values="bar, wire, hole_w, hole_l, pitch"
      `,
    },
    {
      name: "chain_links",
      inputs: "bar, wire, hole_w, hole_l, pitch",
      text: `
        # Five links in a row, pitch apart. Each is a block of its own at the top of
        # this script so that each stays a separate body. The links alternate
        # between lying flat (0) and standing up (90 degrees about the chain).
        use name=chain_link values="bar, wire, hole_w, hole_l, 0, 0"
        use name=chain_link values="bar, wire, hole_w, hole_l, pitch, 90"
        use name=chain_link values="bar, wire, hole_w, hole_l, 2 * pitch, 0"
        use name=chain_link values="bar, wire, hole_w, hole_l, 3 * pitch, 90"
        use name=chain_link values="bar, wire, hole_w, hole_l, 4 * pitch, 0"
      `,
    },
    {
      name: "chain_link",
      inputs: "bar, wire, hole_w, hole_l, x, lie",
      text: `
        # One link: a ring in the shape of a running track, with a hole hole_l long
        # and hole_w wide, a bar all round it, and wire thick. Its middle is at x
        # along the chain. lie is 0 for a link that lies flat and 90 for one that
        # stands up; the link is drawn flat, centered on the ground plane, then
        # turned about the chain and lifted so that standing links rest on the
        # ground and the flat ones lie at the same height as their middles.
        set name=outer_w value="hole_w + 2 * bar"
        set name=outer_l value="hole_l + 2 * bar"
        transform x=x z="outer_w / 2" rx=lie
          extrude name=link plane=XY offset="-wire / 2" height=wire
            rectangle w=outer_l h=outer_w corner="outer_w / 2"
            rectangle w=hole_l h=hole_w corner="hole_w / 2" hole
      `,
    },
  ],
};

/**
 * The "Universal joint" example: a Cardan joint printed in place. Two yokes and
 * a cross are separate bodies. The cross is a ball with a pin along y that
 * turns in the holes of the first yoke and a pin along z that turns in the
 * holes of the second, with `gap` of room at every pin and around the ball.
 * `bend` swings the second yoke about the cross's z pin and `tilt` swings the
 * first about the y pin (each from -25 to 25 degrees). `joint_yoke` makes a
 * yoke and `joint_parts` the three parts.
 */
export const universalJoint: ExampleSpec = {
  id: "universal-joint",
  name: "Universal joint",
  description: "A Cardan joint printed in place: two yokes and a cross, each separate, with room at every pin. Change bend and tilt to move it.",
  scripts: [
    {
      text: `
        # The pins of the cross are pin in radius, the holes are pin + gap, and the
        # ball in the middle has radius ball. Each arm of a yoke is wall thick, and
        # the shafts have radius shaft and are len long.
        set name=pin value=2
        set name=gap value=0.4
        set name=wall value=3
        set name=ball value=5
        set name=shaft value=4
        set name=len value=15
        # The pose, in degrees. bend turns the second yoke about the z pin and tilt
        # turns the first yoke about the y pin. Beyond about 25 degrees an arm
        # reaches the other yoke.
        set name=bend value=0
        set name=tilt value=0
      `,
    },
    {
      name: BUILD,
      text: `
        # Print it as it is drawn, lying on its side, with supports under the
        # shafts and arms; the ball is held off the arms by gap all round, so
        # it is free once the supports are out.
        use name=joint_parts values="pin, gap, wall, ball, shaft, len, bend, tilt"
      `,
    },
    {
      name: "joint_parts",
      inputs: "pin, gap, wall, ball, shaft, len, bend, tilt",
      text: `
        # The three parts, each a block of its own so that they stay separate
        # bodies. The cross sits in the middle; the first yoke is on the negative
        # x side with its arms either side in y; the second is turned to the
        # positive side with its arms above and below in z.
        set name=pin_len value="ball + gap + wall - gap"
        union name="yoke A"
          transform ry=tilt
            use name=joint_yoke values="pin, gap, wall, ball, shaft, len"
        union name=cross
          sphere name=ball r=ball z="-ball"
          # a pin along y, and one along z: each stops short of the outside of the
          # arm that holds it
          transform rx=90
            cylinder name="y pin" r=pin h="2 * pin_len" z="-pin_len"
          cylinder name="z pin" r=pin h="2 * pin_len" z="-pin_len"
        union name="yoke B"
          transform rz=bend
            transform rx=90 rz=180
              use name=joint_yoke values="pin, gap, wall, ball, shaft, len"
      `,
    },
    {
      name: "joint_yoke",
      inputs: "pin, gap, wall, ball, shaft, len",
      text: `
        # A yoke: a base with a shaft out of one side and two arms reaching past the
        # middle, each with a hole of radius pin + gap for a pin of the cross. It is
        # drawn on the negative x side with its arms either side in y; the middle of
        # the joint is the origin. The arms are as tall as the ball is wide, which is
        # less than the room between the arms of the other yoke, so that the arms
        # of the two never meet.
        set name=fork value="ball + gap"
        set name=base_at value="ball + 3"
        set name=arm_len value="base_at + ball"
        subtract name=yoke
          union
            box name=base w=ball d="2 * (fork + wall)" h="2 * ball" x="-(base_at + ball / 2)" z="-ball"
            box name="arm 1" w=arm_len d=wall h="2 * ball" x="-arm_len / 2" y="fork + wall / 2" z="-ball"
            box name="arm 2" w=arm_len d=wall h="2 * ball" x="-arm_len / 2" y="-(fork + wall / 2)" z="-ball"
            # the round ends of the arms, around the hole
            transform y="fork + wall / 2" rx=90
              cylinder name="end 1" r=ball h=wall z="-wall / 2"
            transform y="-(fork + wall / 2)" rx=90
              cylinder name="end 2" r=ball h=wall z="-wall / 2"
            # the shaft, along x, out of the back of the base
            transform x="-arm_len" ry=-90
              cylinder name=shaft r=shaft h=len
          # the hole for the cross's pin, through both arms along y
          transform rx=90
            cylinder name=hole r="pin + gap" h="2 * (fork + wall) + 2" z="-(fork + wall + 1)"
      `,
    },
  ],
};

/**
 * The "Four-bar linkage" example: a ground link, a crank, a coupler and a
 * rocker, printed in place. The ground carries a pin at each end; the crank
 * turns on one and the rocker on the other; the coupler joins the far ends of
 * the crank and the rocker on two more pins. Every pin has a head wider than
 * its hole, which keeps the link on, and a gap of `gap` all round and above and
 * below. `crank` is the angle of the crank in degrees, and any angle from 0 to
 * 360 is a position the linkage can reach, since the crank is the shortest
 * link. `four_bar_parts` makes the four parts and `four_bar_link` a bar.
 */
export const fourBarLinkage: ExampleSpec = {
  id: "four-bar-linkage",
  name: "Four-bar linkage",
  description: "A crank, coupler and rocker on a ground link, printed in place with captive pins. Set crank (degrees) to pose it.",
  scripts: [
    {
      text: `
        # The lengths between pins: the ground (from the crank's pin to the
        # rocker's), the crank, the coupler and the rocker. For the crank to turn
        # all the way round, the shortest and longest links together must be no
        # more than the other two: here 15 + 45 is less than 40 + 35.
        set name=span value=40
        set name=crank_len value=15
        set name=coupler_len value=45
        set name=rocker_len value=35
        # The pins have radius pin, the holes are bigger by gap, a link end has
        # radius end, and each link is thick thick.
        set name=pin value=2
        set name=gap value=0.4
        set name=end value=5
        set name=thick value=3
        # The angle of the crank in degrees (0 points along the ground, toward the
        # rocker's pin).
        set name=crank value=0
      `,
    },
    {
      name: BUILD,
      text: `
        # Print it as it is drawn, flat. The links float gap above each other, so
        # use a layer height of 0.3 or less at the gaps.
        use name=four_bar_parts values="span, crank_len, coupler_len, rocker_len, pin, gap, end, thick, crank"
      `,
    },
    {
      name: "four_bar_parts",
      inputs: "span, crank_len, coupler_len, rocker_len, pin, gap, end, thick, crank",
      text: `
        # The four parts, each a block of its own at the top of this script so that
        # they stay separate bodies. First the places of the pins: B is the far end
        # of the crank, and C, where the coupler meets the rocker, is where the
        # circle round B (the coupler's length) meets the circle round D (the
        # rocker's length), on the side above the ground.
        set name=head value=1.2
        set name=bx value="crank_len * cos(crank)"
        set name=by value="crank_len * sin(crank)"
        set name=to_dx value="span - bx"
        set name=to_dy value="-by"
        set name=between value="sqrt(to_dx * to_dx + to_dy * to_dy)"
        set name=along value="(coupler_len * coupler_len - rocker_len * rocker_len + between * between) / (2 * between)"
        set name=across value="sqrt(coupler_len * coupler_len - along * along)"
        set name=cx value="bx + (along * to_dx - across * to_dy) / between"
        set name=cy value="by + (along * to_dy + across * to_dx) / between"
        # the heights: the crank and rocker float gap over the ground, the heads of
        # the ground's pins float gap over them, and the coupler floats gap over
        # those heads
        set name=ground_t value=3
        set name=low value="ground_t + gap"
        set name=high value="low + thick + gap + head + gap"
        union name=ground
          use name=four_bar_link values="0, 0, span, 0, end, 0, ground_t"
          cylinder name="crank pin" r=pin h="low + thick + gap + head - ground_t + 0.5" z="ground_t - 0.5"
          cylinder name="crank pin head" r="pin + 1.5" h=head z="low + thick + gap"
          cylinder name="rocker pin" r=pin h="low + thick + gap + head - ground_t + 0.5" x=span z="ground_t - 0.5"
          cylinder name="rocker pin head" r="pin + 1.5" h=head x=span z="low + thick + gap"
        subtract name=crank
          union
            use name=four_bar_link values="0, 0, bx, by, end, low, thick"
            cylinder name="coupler pin" r=pin h="high + thick + gap + head - low" x=bx y=by z=low
            cylinder name="coupler pin head" r="pin + 1.5" h=head x=bx y=by z="high + thick + gap"
          cylinder name=hole r="pin + gap" h="thick + 2" z="low - 1"
        subtract name=coupler
          use name=four_bar_link values="bx, by, cx, cy, end, high, thick"
          cylinder name="hole at crank" r="pin + gap" h="thick + 2" x=bx y=by z="high - 1"
          cylinder name="hole at rocker" r="pin + gap" h="thick + 2" x=cx y=cy z="high - 1"
        subtract name=rocker
          union
            use name=four_bar_link values="span, 0, cx, cy, end, low, thick"
            cylinder name="coupler pin" r=pin h="high + thick + gap + head - low" x=cx y=cy z=low
            cylinder name="coupler pin head" r="pin + 1.5" h=head x=cx y=cy z="high + thick + gap"
          cylinder name=hole r="pin + gap" h="thick + 2" x=span z="low - 1"
      `,
    },
    {
      name: "four_bar_link",
      inputs: "x1, y1, x2, y2, end, z, thick",
      text: `
        # A bar from the point x1, y1 to the point x2, y2, with a round end of
        # radius end at each, thick thick, its bottom at height z. The sides are
        # found from the direction of the bar: the corners are a distance end to
        # either side of each end, square to the bar.
        set name=run value="x2 - x1"
        set name=rise value="y2 - y1"
        set name=size value="sqrt(run * run + rise * rise)"
        set name=nx value="-rise / size * end"
        set name=ny value="run / size * end"
        extrude name=bar height=thick offset=z
          polygon
            point u="x1 + nx" v="y1 + ny"
            point u="x2 + nx" v="y2 + ny"
            point u="x2 - nx" v="y2 - ny"
            point u="x1 - nx" v="y1 - ny"
          circle u=x1 v=y1 r=end
          circle u=x2 v=y2 r=end
      `,
    },
  ],
};

/**
 * The "Geneva drive" example: a wheel that turns steadily and a wheel with 4
 * slots that it turns a quarter at a time. A pin on the driver slides into a
 * slot, carries the slotted wheel a quarter turn, and slides out; while it is
 * out, the driver's round rim sits in one of the slotted wheel's curved edges,
 * and holds it still. Both wheels turn on pins of a base and are printed in
 * place with `gap` of room. `turn` is the driver's angle in degrees: 0 has the
 * pin pointing at the slotted wheel, in the middle of its push, and the
 * slotted wheel is posed to match for any angle. The slotted wheel's angle is
 * worked out from the pin's place, so it is exact. `geneva_driver` makes the
 * driver, `geneva_wheel` the slotted wheel and `geneva_base` the base.
 */
export const genevaDrive: ExampleSpec = {
  id: "geneva-drive",
  name: "Geneva drive",
  description: "A driver wheel with a pin turns a four-slot Geneva wheel a quarter turn at a time. Set turn (degrees) to pose both wheels.",
  scripts: [
    {
      collapsed: true,
      text: `
        # How far apart the two axles are. The pin of the driver is as far from its
        # axle as the axle distance times the sine of 45 degrees (half of a quarter
        # turn), so that it meets a slot at a right angle and slides in without
        # catching.
        set name=axles value=40
        set name=pin value=3
        set name=gap value=0.4
        set name=thick value=4
        set name=arm_reach value="axles * sin(45)"
        # The driver's angle in degrees: 0 has its pin pointing at the other axle.
        set name=turn value=0
        # How far each side of the pin the round rim of the driver is cut away, so
        # that the slotted wheel can swing past. It must be more than 45.
        set name=cut value=55
        # The angle of the slotted wheel. The pin pushes it only while it is within
        # 45 degrees of the other axle; otherwise the wheel is held where the push
        # left it, so the angle is worked out for the nearest of those. The pin
        # is at an angle a from the line between the axles, which puts the slot
        # at an angle whose tangent is
        # -reach * sin(a) / (axles - reach * cos(a)).
        set name=wrapped value="turn - 360 * round(turn / 360)"
        set name=a value="max(-45, min(45, wrapped))"
        set name=slope value="-arm_reach * sin(a) / (axles - arm_reach * cos(a))"
        # There is no arctangent block, so the angle comes from a series. Halving
        # the angle first (half = tan of half the angle, a number under 0.42) makes the
        # series short and exact to better than 0.001 degrees: the angle is
        # 2 * (half - half^3 / 3 + half^5 / 5 - ...) radians.
        set name=half value="slope / (1 + sqrt(1 + slope * slope))"
        set name=h2 value="half * half"
        set name=wheel_turn value="(360 / pi) * half * (1 - h2 / 3 + h2 * h2 / 5 - h2 * h2 * h2 / 7 + h2 * h2 * h2 * h2 / 9)"
      `,
    },
    {
      name: BUILD,
      text: `
        # Print it as it is drawn. The slotted wheel floats gap over its boss, and
        # the driver's arm floats gap under it; both wheels are held on by the
        # heads of their axles.
        use name=geneva_parts values="axles, pin, gap, thick, cut, turn, wheel_turn"
      `,
    },
    {
      name: "geneva_parts",
      inputs: "axles, pin, gap, thick, cut, turn, wheel_turn",
      text: `
        # The three parts: the base with both axles, the driver and the slotted wheel,
        # each a block of its own so that they stay separate bodies.
        use name=geneva_base values="axles, pin, gap, thick"
        use name=geneva_driver values="axles, pin, gap, thick, cut, turn"
        use name=geneva_wheel values="axles, pin, gap, thick, wheel_turn"
      `,
    },
    {
      name: "geneva_base",
      inputs: "axles, pin, gap, thick",
      text: `
        # A plate under both wheels, with an axle for each, a head at the top of
        # each axle that holds the wheel on, and a boss under the slotted wheel
        # that it floats above by gap.
        set name=axle value="pin"
        set name=plate value=3
        set name=arm value="thick"
        set name=low value="plate + gap"
        set name=wheel_at value="low + arm + gap"
        set name=head value=1.2
        set name=axle_top value="wheel_at + thick + gap + head"
        union name=base
          extrude name=plate height=plate
            rectangle u="axles / 2" w="axles + 24" h=26 corner=6
          cylinder name="driver axle" r=axle h="axle_top - plate + 0.5" z="plate - 0.5"
          cylinder name="driver axle head" r="axle + 1.5" h=head z="axle_top - head"
          cylinder name="wheel boss" r="axle + 2.5" h="wheel_at - gap - plate + 0.5" x=axles z="plate - 0.5"
          cylinder name="wheel axle" r=axle h="axle_top - plate + 0.5" x=axles z="plate - 0.5"
          cylinder name="wheel axle head" r="axle + 1.5" h=head x=axles z="axle_top - head"
      `,
    },
    {
      name: "geneva_driver",
      inputs: "axles, pin, gap, thick, cut, turn",
      text: `
        # The driver: an arm that carries the pin, with a round rim above it that
        # holds the slotted wheel still. It turns on its own axle, so it is drawn
        # with the pin along +x and then turned by the angle turn. The rim has a
        # wedge cut from it each side of the pin, cut degrees, so that the points
        # of the slotted wheel can pass while the pin is in a slot.
        set name=reach value="axles * sin(45)"
        set name=plate value=3
        set name=arm value="thick"
        set name=low value="plate + gap"
        set name=wheel_at value="low + arm + gap"
        set name=rim value="reach - pin - 1.5 - 2"
        set name=far value="2 * rim"
        transform rz=turn
          subtract name=driver
            union
              extrude name=arm offset=low height=arm
                rectangle u="reach / 2" w=reach h=8
                circle r=7
                circle u=reach r="pin + 1.5"
              # the rim, with the wedge cut from it (the pin is not cut)
              subtract name=rim
                extrude name=rim offset="low + arm - 0.2" height="gap + thick + 0.2"
                  circle r=rim
                extrude name=wedge offset="low + arm - 1" height="thick + gap + 2"
                  polygon
                    point u=0 v=0
                    point u="far * cos(cut)" v="-far * sin(cut)"
                    point u=far v=0
                    point u="far * cos(cut)" v="far * sin(cut)"
              cylinder name=pin r=pin h="wheel_at + thick - low - arm + 0.2" x=reach z="low + arm - 0.2"
            # the axle's hole
            cylinder name=hole r="pin + gap" h="arm + thick + gap + 4" z="low - 1"
      `,
    },
    {
      name: "geneva_wheel",
      inputs: "axles, pin, gap, thick, wheel_turn",
      text: `
        # The slotted wheel, at the far axle, turned by wheel_turn degrees. It is
        # drawn with its own middle at the origin and a slot toward the driver (-x).
        # A slot is as wide as the pin plus gap each side and goes in as far as the
        # pin gets. Between the slots are curved edges, as round as the driver's
        # rim plus gap, centered where the driver's axle is when the wheel is held.
        set name=reach value="axles * sin(45)"
        set name=plate value=3
        set name=arm value="thick"
        set name=low value="plate + gap"
        set name=wheel_at value="low + arm + gap"
        set name=rim value="reach - pin - 1.5 - 2"
        set name=outer value="reach + pin + 1.5"
        set name=slot_in value="axles - reach - pin - gap"
        set name=slot_len value="outer + 2 - slot_in"
        set name=slot_mid value="(outer + 2 + slot_in) / 2"
        set name=slot_w value="2 * (pin + gap)"
        set name=edge value="axles * sin(45)"
        transform x=axles rz=wheel_turn
          extrude name="geneva wheel" offset=wheel_at height=thick
            circle r=outer
            circle u=edge v=edge r="rim + gap" hole
            circle u="-edge" v=edge r="rim + gap" hole
            circle u=edge v="-edge" r="rim + gap" hole
            circle u="-edge" v="-edge" r="rim + gap" hole
            rectangle u=slot_mid w=slot_len h=slot_w hole
            rectangle u="-slot_mid" w=slot_len h=slot_w hole
            rectangle v=slot_mid w=slot_w h=slot_len hole
            rectangle v="-slot_mid" w=slot_w h=slot_len hole
            circle r="pin + gap" hole
      `,
    },
  ],
};
