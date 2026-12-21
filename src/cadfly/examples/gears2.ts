import { BUILD } from "blockspression/src/language/types";
import type { ExampleSpec } from "./types";

/**
 * More examples of gears and drives. Like the first gears, each is made by
 * scripts that take dimensions as inputs, and `build` places the parts and
 * poses them: change `turn` and watch them move together. Every part that
 * moves is a separate body with a clearance (0.4 mm to begin with) where it
 * touches another, so each would print in one go and still turn. The teeth are
 * involute teeth of 20 degrees, 1 module above the pitch circle and 1.25 below.
 */

/**
 * The script that draws the outline of a ring of involute teeth, flat and
 * centered on the origin, with the first tooth pointing along +x. It is shared
 * by the examples that follow, each of which carries its own copy.
 *
 * A tooth flank is the path of the end of a string that is unwound from the
 * base circle. Unwound by a roll angle t (in radians), the end is at
 * (rb * (cos t + t * sin t), rb * (sin t - t * cos t)). The expressions have no
 * arc tangent, so a flank is drawn by stepping the roll angle, which is kept in
 * degrees in `s`. A tooth is made of the right flank going out, the left flank
 * coming back, and a point on the root circle at each end.
 */
const TOOTH_OUTLINE = `
  # A flat ring of involute teeth around the origin; the first tooth points
  # along +x. teeth is how many, module is the pitch circle's diameter divided
  # by teeth, add and ded say how far the teeth reach above and below the
  # pitch circle (in modules), and tooth is how wide a tooth is, measured along
  # the pitch circle (a tooth narrower than half the pitch leaves backlash).
  set name=steps value=6
  set name=rp value="module * teeth / 2"
  # the flanks are unwound from the base circle, which is smaller than the
  # pitch circle by the cosine of the pressure angle (20 degrees)
  set name=rb value="rp * cos(20)"
  set name=ra value="rp + add * module"
  set name=rf value="rp - ded * module"
  set name=pitch value="360 / teeth"
  # the angle, in degrees, that the flank turns between the base circle and
  # the pitch circle, which is tan(20) - 20 degrees in radians
  set name=inv value="tan(20) * 180 / pi - 20"
  # half the width of a tooth, as an angle, plus the angle the flank turns
  # between the base circle and the pitch circle: the angle of a flank's foot
  set name=psi value="tooth / (2 * rp) * 180 / pi + inv"
  # the flank starts at the base circle, or at the root circle if that is out
  # beyond the base circle, and ends at the tip circle; s is the roll angle
  # in degrees
  set name=s0 value="sqrt(max(0, (rf / rb) * (rf / rb) - 1)) * 180 / pi"
  set name=s1 value="sqrt((ra / rb) * (ra / rb) - 1) * 180 / pi"
  polygon
    repeat times=teeth counter=i
      set name=c value="i * pitch"
      # the left flank is rotated to c + psi, the right one to c - psi
      set name=left value="c + psi"
      set name=right value="c - psi"
      # below the base circle a flank runs straight in to the root circle
      if condition="rb > rf"
        point u="rf * cos(right)" v="rf * sin(right)"
      repeat times=steps counter=j
        set name=s value="s0 + (s1 - s0) * j / (steps - 1)"
        point u="rb * (cos(s + right) + s * pi / 180 * sin(s + right))" v="rb * (sin(s + right) - s * pi / 180 * cos(s + right))"
      repeat times=steps counter=j
        set name=s value="s1 - (s1 - s0) * j / (steps - 1)"
        point u="rb * (cos(s - left) + s * pi / 180 * sin(s - left))" v="rb * (s * pi / 180 * cos(s - left) - sin(s - left))"
      if condition="rb > rf"
        point u="rf * cos(left)" v="rf * sin(left)"
`;


/**
 * The script that makes one herringbone gear: two helical halves, the lower
 * one leaning one way and the upper one the other way, joined where they meet.
 * Each half is `thick / 2` tall and its top is turned `twist` degrees from its
 * bottom, so the teeth form a V. Teeth that lean the same amount in opposite
 * directions push sideways in opposite directions, and the pushes cancel.
 */
const HERRINGBONE_GEAR = `
  # One herringbone gear. teeth and module say its size, thick how tall it is
  # in all, bore the radius of the shaft hole, and backlash how much narrower
  # than half a pitch the teeth are made. twist is how far each half's top
  # is turned from its bottom (the lower half turns one way, the upper half
  # turns back). The gear is turned by turn degrees, and its bottom center is
  # put at x, y, z. The number of teeth must be even, so that the twist is
  # about the middle of the gear.
  transform x=x y=y z=z rz=turn
    subtract name=gear
      union
        extrude height="thick / 2" twist=twist
          use name=tooth_outline values="teeth, module, 1, 1.25, module * pi / 2 - backlash / 2"
        # the upper half starts where the lower one ended, and leans back
        transform z="thick / 2" rz=twist
          extrude height="thick / 2" twist="-twist"
            use name=tooth_outline values="teeth, module, 1, 1.25, module * pi / 2 - backlash / 2"
      cylinder r=bore h="thick + 2" z=-1
`;

/** The inputs of the script that makes a herringbone gear */
const HERRINGBONE_INPUTS = "teeth, module, thick, bore, backlash, twist, x, y, z, turn";

/**
 * The "Herringbone gear pair" example: two V-toothed gears. Each half leans
 * like a helical gear's teeth, and the two halves lean opposite ways, so the
 * sideways thrust of one half is taken up by the other and the shafts feel no
 * net push along them. The two gears have opposite hand in each half, and
 * their twists are in proportion to the radii, so every slice meshes like a
 * spur pair.
 */
export const herringboneGearPair: ExampleSpec = {
  id: "herringbone-gear-pair",
  name: "Herringbone gear pair",
  description: "Two V-toothed gears: each half leans one way and the other half leans back, so there is no sideways thrust. Change turn to spin it.",
  explain: [
    { say: "A herringbone gear has teeth shaped like a row of V's. Gears like this run quietly and smoothly, and they are used in big machines. This example makes two of them that turn together." },
    { say: "Each gear is two halves stacked up. In the lower half the teeth lean one way as they go up. In the upper half they lean back the other way. That makes the V.", point: "script:herringbone_gear" },
    { say: "A leaning tooth pushes the other gear sideways a little. The two halves push in opposite directions, so the pushes cancel out and the shafts are not shoved along.", point: "field:twist1.value" },
    { say: "thick is the height of the whole gear. Each half gets half of it.", point: "field:thick.value" },
    { say: "teeth1 and teeth2 must be even numbers. That way the twist is centered on the middle of the gear.", point: "field:teeth1.value" },
    { say: "The second gear leans by less than the first, because it has more teeth. Its lean is twist1 scaled by the ratio of the tooth counts, so the teeth of both gears lean at the same angle where they touch. Its sign is flipped, so it leans the opposite way.", point: "field:twist2.value" },
    { say: "The second gear sits distance away from the first. This is the module times both tooth counts, divided by 2, the same rule as the plain gears.", point: "field:distance.value" },
    { say: "turn2 spins the second gear the opposite way and slower, and starts it half a tooth round so a tooth of one gear faces a gap in the other.", point: "field:turn2.value" },
    { say: "build makes the first gear, then the second one with the lean reversed.", point: "block:use#1" },
    { say: "Every tooth comes from this shared outline script. Each half of a gear is that flat outline pushed up while it twists.", point: "script:tooth_outline" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        # how far the first gear is turned, in degrees: the second follows
        set name=turn value=0
        # even tooth counts, so that the twist is about the middle
        set name=teeth1 value=14
        set name=teeth2 value=22
        set name=module value=2
        # the height of the whole gear: each half is half of this
        set name=thick value=12
        set name=bore value=2.5
        set name=backlash value=0.4
        # how far the top of each half of the first gear is turned from its bottom
        set name=twist1 value=20
        set name=distance value="module * (teeth1 + teeth2) / 2"
        # the second gear leans by less, in proportion to its teeth, so that
        # its teeth lean at the same angle on the pitch circle
        set name=twist2 value="twist1 * teeth1 / teeth2"
        # the second gear starts half a tooth round, so that a tooth of the
        # first faces a gap of the second, and turns the other way, slower
        set name=turn2 value="180 - 180 / teeth2 - turn * teeth1 / teeth2"
      `,
    },
    {
      name: BUILD,
      text: `
        use name=herringbone_gear values="teeth1, module, thick, bore, backlash, twist1, 0, 0, 0, turn"
        use name=herringbone_gear values="teeth2, module, thick, bore, backlash, -twist2, distance, 0, 0, turn2"
      `,
    },
    { name: "herringbone_gear", inputs: HERRINGBONE_INPUTS, text: HERRINGBONE_GEAR },
    { name: "tooth_outline", inputs: "teeth, module, add, ded, tooth", text: TOOTH_OUTLINE },
  ],
};

/**
 * The script that makes one gear: a ring of teeth, pushed up to a thickness,
 * with a hole for the shaft, turned and then put in place.
 */
const GEAR = `
  # One gear. teeth and module say its size, thick how tall it is, bore the
  # radius of the shaft hole, and backlash how much narrower than half a pitch
  # each tooth is made, so that meeting teeth do not touch. The gear is turned
  # by turn degrees about its axis, and then its bottom center is put at x, y,
  # z.
  transform x=x y=y z=z rz=turn
    subtract name=gear
      extrude height=thick
        use name=tooth_outline values="teeth, module, 1, 1.25, module * pi / 2 - backlash / 2"
      cylinder r=bore h="thick + 2" z=-1
`;

/** The inputs of the script that makes a gear */
const GEAR_INPUTS = "teeth, module, thick, bore, backlash, x, y, z, turn";

/**
 * The "Internal gear pair" example: a small pinion that turns inside a ring
 * whose teeth point inward. The ring is a solid with the shape of the pinion's
 * teeth cut out of its middle, but with the gaps a little wider. The pinion's
 * center is off the ring's center by the module times half the difference of
 * the tooth counts, and both turn the same way: the ring slower, in
 * proportion to its teeth.
 */
export const internalGearPair: ExampleSpec = {
  id: "internal-gear-pair",
  name: "Internal gear pair",
  description: "A pinion turning inside a ring gear whose teeth point inward, with the ring as one solid. Change turn to spin the pinion.",
  explain: [
    { say: "An internal gear is a ring with its teeth pointing inward. A small gear, the pinion, spins inside it. Machines like planetary gearboxes use this to fit a big gear ratio in a small space." },
    { say: "pinion_teeth and ring_teeth are the tooth counts. The ring needs more teeth than the pinion, because it is the bigger wheel.", point: "field:ring_teeth.value" },
    { say: "The pinion sits off to one side of the ring, not in the middle. The gap between the centers is the module times half the difference of the tooth counts. For two outside gears you add, but here you subtract.", point: "field:distance.value" },
    { say: "Both turn the same way, but the ring is slower. It turns by the pinion's turn times pinion_teeth divided by ring_teeth.", point: "field:ring_turn.value" },
    { say: "wall is how thick the solid ring is outside its teeth.", point: "field:wall.value" },
    { say: "backlash is a bit of wiggle room. The pinion's teeth are a little thin, and the gaps in the ring are a little wide, so they do not jam.", point: "field:backlash.value" },
    { say: "build makes the pinion and the ring with two uses of scripts.", point: "block:use#1" },
    { say: "The ring is a flat disc with a toothed hole cut out of its middle. The hole is drawn with the same tooth outline, but its teeth are the gaps of the ring.", point: "script:ring_gear" },
    { say: "The tooth_outline script draws a ring of curved teeth. Both the pinion and the ring's hole use it.", point: "script:tooth_outline" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        # how far the pinion is turned, in degrees: the ring follows
        set name=turn value=0
        set name=pinion_teeth value=12
        set name=ring_teeth value=30
        set name=module value=2
        set name=thick value=6
        set name=bore value=2.5
        # the ring's outside is this much further out than the roots of its teeth
        set name=wall value=4
        set name=backlash value=0.4
        # the pitch circles touch when the centers are this far apart: unlike
        # two outside gears, the difference of the radii, not the sum
        set name=distance value="module * (ring_teeth - pinion_teeth) / 2"
        # the ring turns the same way as the pinion, slower by pinion_teeth /
        # ring_teeth: the pinion starts with a tooth in a gap of the ring
        set name=ring_turn value="turn * pinion_teeth / ring_teeth"
      `,
    },
    {
      name: BUILD,
      text: `
        use name=gear values="pinion_teeth, module, thick, bore, backlash, distance, 0, 0, turn"
        use name=ring_gear values="ring_teeth, module, thick, wall, backlash, ring_turn"
      `,
    },
    { name: "gear", inputs: GEAR_INPUTS, text: GEAR },
    {
      name: "ring_gear",
      inputs: "teeth, module, thick, wall, backlash, turn",
      text: `
        # A ring with teeth on the inside, centered on the origin and turned by
        # turn degrees. The space inside it is an outline of teeth like any
        # gear's, but with the teeth of the outline being the gaps of the ring:
        # they reach out 1.25 modules past the pitch circle, the ring's teeth
        # reach in 1 module, and a gap is a little wider than half a pitch, so
        # that the teeth that fit in it do not touch.
        transform rz=turn
          extrude name=ring height=thick
            subtract
              circle r="module * teeth / 2 + 1.25 * module + wall"
              use name=tooth_outline values="teeth, module, 1.25, 1, module * pi / 2 + backlash / 2"
      `,
    },
    { name: "tooth_outline", inputs: "teeth, module, add, ded, tooth", text: TOOTH_OUTLINE },
  ],
};

/**
 * The "Compound gear train" example: a reduction. The first gear drives the
 * big gear of a pair that sit on one shaft, and the small gear of that pair
 * drives the last gear. The pair is one body, because the two gears are fixed
 * to the same shaft and turn together. Each stage slows the turn by its tooth
 * counts, and the two slow-downs multiply, so the last gear turns at the
 * product of the ratios, the other way round twice (so the same way as the
 * first).
 */
export const compoundGearTrain: ExampleSpec = {
  id: "compound-gear-train",
  name: "Compound gear train",
  description: "A reduction: a gear drives a gear and pinion that share a shaft, and the pinion drives the last gear. The ratio is a variable. Change turn.",
  explain: [
    { say: "A gear train is a row of gears that pass motion along. This one slows the turning down a lot in two steps. Clocks and gearboxes use this idea." },
    { say: "Gear a drives gear b. Gear c is stuck on the same shaft as b, so b and c always turn together. Then c drives gear d.", point: "field:teeth_a.value" },
    { say: "The second pair of gears can have its own tooth counts. teeth_c and teeth_d work just like teeth_a and teeth_b.", point: "field:teeth_c.value" },
    { say: "Each pair slows the turning by its tooth counts. The two slow-downs are multiplied to get the total. That is ratio.", point: "field:ratio.value" },
    { say: "distance1 and distance2 are how far apart the shafts must be for each pair, from the module and the tooth counts.", point: "field:distance1.value" },
    { say: "Gear b is turned by turn_b. It goes the opposite way from gear a and starts half a tooth round so the teeth fit the gaps.", point: "field:turn_b.value" },
    { say: "Gear d does the same relative to gear c. After two flips it ends up turning the same way as gear a.", point: "field:turn_d.value" },
    { say: "Gears b and c are joined into one shape, so they act as one body on the shaft. c sits on top of b.", point: "group:union#1" },
    { say: "Every gear comes from one gear script, which draws a toothed disc and cuts a hole for the shaft.", point: "script:gear" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        # how far the first gear is turned, in degrees: the rest follow
        set name=turn value=0
        # the first stage: gear a drives gear b
        set name=teeth_a value=12
        set name=teeth_b value=24
        # the second stage: gear c, on the same shaft as b, drives gear d
        set name=teeth_c value=12
        set name=teeth_d value=24
        set name=module value=2
        set name=thick value=6
        set name=bore value=2.5
        set name=backlash value=0.4
        # how much slower the last gear turns than the first: the two stages'
        # ratios multiplied
        set name=ratio value="(teeth_b / teeth_a) * (teeth_d / teeth_c)"
        set name=distance1 value="module * (teeth_a + teeth_b) / 2"
        set name=distance2 value="module * (teeth_c + teeth_d) / 2"
        # b and c are fixed to one shaft, so they turn together, the other way
        # from a: b starts half a tooth round, so that a tooth of a faces a gap
        set name=turn_b value="180 - 180 / teeth_b - turn * teeth_a / teeth_b"
        # d turns the other way from c (so the same way as a), and also starts
        # with a gap facing the tooth of c
        set name=turn_d value="180 - 180 / teeth_d - turn_b * teeth_c / teeth_d"
      `,
    },
    {
      name: BUILD,
      text: `
        use name=gear values="teeth_a, module, thick, bore, backlash, 0, 0, 0, turn"
        # the pair on the shaft: c stands on top of b, and they are one body
        union name="compound pair"
          use name=gear values="teeth_b, module, thick, bore, backlash, distance1, 0, 0, turn_b"
          use name=gear values="teeth_c, module, thick, bore, backlash, distance1, 0, thick, turn_b"
        use name=gear values="teeth_d, module, thick, bore, backlash, distance1 + distance2, 0, thick, turn_d"
      `,
    },
    { name: "gear", inputs: GEAR_INPUTS, text: GEAR },
    { name: "tooth_outline", inputs: "teeth, module, add, ded, tooth", text: TOOTH_OUTLINE },
  ],
};

/**
 * The "Crown gear pair" example: a flat gear whose teeth stand up from its face,
 * meshing with a spur pinion whose axis lies along one of the crown's radii.
 * This is an approximation. Every crown tooth is straight and runs along a
 * radius, with the straight flanks of a rack tooth (20 degrees), and gets wider
 * in proportion to its distance from the center; the pinion's teeth are
 * involute and as wide everywhere. The two only fit exactly at the pitch radius
 * where the pitch of the crown equals the pinion's, so the pinion's face is
 * kept narrow, and every tooth is a little thin, so that the gears turn.
 */
export const crownGearPair: ExampleSpec = {
  id: "crown-gear-pair",
  name: "Crown gear pair",
  description: "An approximate crown (face) gear with a spur pinion across it: straight radial teeth stand up from the disc. Change turn to spin it.",
  explain: [
    { say: "A crown gear is a flat disc with teeth standing up from its face, like the points on a crown. A small gear meets it at a right angle, so it turns the motion by a quarter turn." },
    { say: "This is an approximation. A real crown tooth has a more complex shape, so the shapes here only fit well at one distance from the center. The pinion is kept narrow for that reason.", point: "field:face.value" },
    { say: "pinion_teeth and crown_teeth set the tooth counts. The crown has many more teeth, so it turns much slower.", point: "field:crown_teeth.value" },
    { say: "crown_radius is the distance from the center where the pinion meets the crown. It comes from the module and the crown's tooth count.", point: "field:crown_radius.value" },
    { say: "pitch_plane is the height where the two gears' invisible circles touch. The pinion is raised so its circle sits right there.", point: "field:pitch_plane.value" },
    { say: "The pinion is turned on its side with a transform, and moved over the crown.", point: "group:transform#1" },
    { say: "crown_turn is how fast the crown turns, from the pinion's turn times the ratio of tooth counts.", point: "field:crown_turn.value" },
    { say: "The crown_gear script draws one straight tooth as a six-sided solid, and repeats it all around the disc. Each tooth gets wider farther from the center, so it fits at every distance.", point: "script:crown_gear" },
    { say: "foot_half and tip_half are half the width of a tooth at its bottom and at its top. The top is narrower, so the sides slope.", point: "field:foot_half.value" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        # how far the pinion is turned, in degrees: the crown follows
        set name=turn value=0
        set name=pinion_teeth value=12
        set name=crown_teeth value=60
        set name=module value=2
        # how wide the pinion is, along its axis, which lies along a radius of
        # the crown, and how thick the disc under the crown's teeth is
        set name=face value=4
        set name=base value=4
        set name=bore value=2.5
        set name=backlash value=0.4
        # the pitch radius of the crown where the pinion meets it: the crown's
        # teeth are the pinion's pitch apart there
        set name=crown_radius value="module * crown_teeth / 2"
        set name=pinion_radius value="module * pinion_teeth / 2"
        # the crown's teeth stand 1.25 modules below the pitch plane and 1
        # module above it, so the pitch plane is 1.25 modules above the disc
        set name=pitch_plane value="base + 1.25 * module"
        # the crown turns by pinion_teeth / crown_teeth of the pinion's turn, the
        # same way (a pinion that turns ahead drags the crown after it)
        set name=crown_turn value="turn * pinion_teeth / crown_teeth"
      `,
    },
    {
      name: BUILD,
      text: `
        use name=crown_gear values="crown_teeth, module, face + 6, base, bore, backlash, crown_turn"
        # the pinion lies along x, with its axis at the height that puts its
        # pitch circle on the pitch plane, centered over the crown's pitch radius.
        # Its first tooth is half a tooth away from straight down, so that a
        # gap faces the crown's tooth, which is on the x axis
        transform x="crown_radius - face / 2" z="pitch_plane + pinion_radius" ry=90
          use name=gear values="pinion_teeth, module, face, bore, backlash, 0, 0, 0, turn + 180 / pinion_teeth"
      `,
    },
    { name: "gear", inputs: GEAR_INPUTS, text: GEAR },
    { name: "tooth_outline", inputs: "teeth, module, add, ded, tooth", text: TOOTH_OUTLINE },
    {
      name: "crown_gear",
      inputs: "teeth, module, reach, base, bore, backlash, turn",
      text: `
        # A crown gear: a disc with straight teeth standing on one face, turned
        # by turn degrees. Each tooth runs along a radius, from reach inside the
        # pitch radius to reach outside it, and is the tooth of a rack
        # (straight flanks tilted by the pressure angle of 20 degrees) that gets
        # wider with the radius, in proportion, so that all teeth fit between
        # their neighbors at every radius. The first tooth is on the x axis.
        set name=pitch_radius value="module * teeth / 2"
        set name=wide value="module * pi / 2 - backlash / 2"
        # half the tooth's width at the pitch radius, at the foot (1.25 modules
        # below the pitch line) and at the tip (1 module above it), each less
        # than half a pitch
        set name=foot_half value="wide / 2 + 1.25 * module * tan(20)"
        set name=tip_half value="wide / 2 - module * tan(20)"
        set name=inner value="pitch_radius - reach"
        set name=outer value="pitch_radius + reach"
        # the feet sink a little into the disc, so the teeth and disc are one
        # body, the tooth keeping its flank's slope
        set name=sink value=0.5
        set name=sunk_half value="foot_half + sink * tan(20)"
        transform rz=turn
          subtract name=crown
            union
              cylinder r="outer + 3" h=base
              repeat times=teeth counter=i
                transform rz="i * 360 / teeth"
                  solid
                    vertices
                      vertex x=inner y="-sunk_half * inner / pitch_radius" z="base - sink"
                      vertex x=inner y="sunk_half * inner / pitch_radius" z="base - sink"
                      vertex x=outer y="-sunk_half * outer / pitch_radius" z="base - sink"
                      vertex x=outer y="sunk_half * outer / pitch_radius" z="base - sink"
                      vertex x=inner y="-tip_half * inner / pitch_radius" z="base + 2.25 * module"
                      vertex x=inner y="tip_half * inner / pitch_radius" z="base + 2.25 * module"
                      vertex x=outer y="-tip_half * outer / pitch_radius" z="base + 2.25 * module"
                      vertex x=outer y="tip_half * outer / pitch_radius" z="base + 2.25 * module"
            cylinder r=bore h="base + 2 * module + 2" z=-1
      `,
    },
  ],
};

/**
 * The "Pulley and belt" example: two pulleys, each a wheel with a flange on
 * both sides, and a belt that is a solid band round the two. The belt runs in
 * the groove between the flanges and stands off the wheels by a clearance, so
 * it is a separate body that would print with them. Its length is worked out
 * from the pulleys' sizes and the distance between them. A belt does not slip
 * (that is what a toothed belt is for), so the pulleys turn the same way, in
 * proportion to the radius of the belt's middle round each.
 */
export const pulleyAndBelt: ExampleSpec = {
  id: "pulley-and-belt",
  name: "Pulley and belt",
  description: "Two flanged pulleys of different size and a solid belt around them, its length from a formula. Change turn to spin one.",
  explain: [
    { say: "A belt and pulleys pass turning from one wheel to another, like the belt in a car engine. This example has two pulleys of different sizes with a belt that goes around both." },
    { say: "radius1 and radius2 are the sizes of the two pulleys. centers is how far apart they are.", point: "field:radius1.value" },
    { say: "Each pulley has a groove between two rims, called flanges, to keep the belt from slipping off. groove is how wide the groove is.", point: "field:groove.value" },
    { say: "gap is a little space between a pulley and the belt, so the belt is its own separate piece that can move after printing.", point: "field:gap.value" },
    { say: "The belt is a thin band. middle1 and middle2 are the distance from each pulley's center to the middle of the belt.", point: "field:middle1.value" },
    { say: "belt_length works out how long the belt is from the sizes and the distance. The belt needs two straight parts and a curved part around each pulley.", point: "field:belt_length.value" },
    { say: "The belt does not slip, so the smaller pulley spins faster. turn2 is the turn of the second pulley, scaled by the ratio of the middle sizes.", point: "field:turn2.value" },
    { say: "The pulley script makes a wheel with a rim on each side and holes cut in it to save plastic.", point: "script:pulley" },
    { say: "The belt script makes a band that wraps around both pulleys. It makes an outer shape and cuts the inner shape out of it.", point: "script:belt" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        # how far the first pulley is turned, in degrees: the second follows
        set name=turn value=0
        # the radii of the two wheels (the bottom of the groove), and the
        # distance between their axes
        set name=radius1 value=14
        set name=radius2 value=24
        set name=centers value=70
        # how wide the groove is between the flanges, how thick a flange is, and
        # how much further out a flange reaches than the wheel
        set name=groove value=10
        set name=flange value=2
        set name=lip value=4
        set name=bore value=2.5
        # the room between the belt and the wheel, and between the belt and the
        # flanges, in mm
        set name=gap value=0.4
        set name=belt_thick value=2
        # the radius of the middle of the belt round each wheel
        set name=middle1 value="radius1 + gap + belt_thick / 2"
        set name=middle2 value="radius2 + gap + belt_thick / 2"
        # the length of a belt that goes round two wheels and crosses nothing: the
        # two straight runs, half a turn round each wheel, and a little extra
        # where the runs lean (a good approximation while the wheels are far
        # apart compared to the difference of their radii)
        set name=belt_length value="2 * centers + pi * (middle1 + middle2) + (middle1 - middle2) * (middle1 - middle2) / centers"
        # a belt that does not slip carries the same length past both wheels
        set name=turn2 value="turn * middle1 / middle2"
      `,
    },
    {
      name: BUILD,
      text: `
        use name=pulley values="radius1, groove, flange, lip, bore, 0, 0, turn"
        use name=pulley values="radius2, groove, flange, lip, bore, centers, 0, turn2"
        use name=belt values="radius1 + gap, radius2 + gap, centers, belt_thick, flange + gap, groove - 2 * gap"
      `,
    },
    {
      name: "pulley",
      inputs: "radius, groove, flange, lip, bore, x, y, turn",
      text: `
        # One pulley: a wheel with a flange on each side of its groove, and a
        # shaft hole, with its bottom center at x, y. Four round holes through
        # the web make a turn easy to see. It is turned by turn degrees.
        transform x=x y=y rz=turn
          subtract name=pulley
            union
              cylinder r=radius h="groove + 2 * flange"
              cylinder r="radius + lip" h=flange
              cylinder r="radius + lip" h=flange z="flange + groove"
            cylinder r=bore h="groove + 2 * flange + 2" z=-1
            repeat times=4 counter=i
              cylinder r="radius / 4" h="groove + 2 * flange + 2" x="radius / 2 * cos(i * 90)" y="radius / 2 * sin(i * 90)" z=-1
      `,
    },
    {
      name: "belt",
      inputs: "inner1, inner2, centers, thick, z, height",
      text: `
        # A flat belt: the smallest closed band that goes round a wheel of
        # radius inner1 at the origin and a wheel of radius inner2 at
        # (centers, 0), thick thick, standing from z to z + height. It is the
        # convex solid round the two bigger circles, less the convex solid round
        # the two smaller ones. A circle is 72 corners.
        set name=steps value=72
        subtract name=belt
          solid
            vertices
              repeat times=steps counter=i
                vertex x="(inner1 + thick) * cos(i * 360 / steps)" y="(inner1 + thick) * sin(i * 360 / steps)" z=z
                vertex x="(inner1 + thick) * cos(i * 360 / steps)" y="(inner1 + thick) * sin(i * 360 / steps)" z="z + height"
                vertex x="centers + (inner2 + thick) * cos(i * 360 / steps)" y="(inner2 + thick) * sin(i * 360 / steps)" z=z
                vertex x="centers + (inner2 + thick) * cos(i * 360 / steps)" y="(inner2 + thick) * sin(i * 360 / steps)" z="z + height"
          solid
            vertices
              repeat times=steps counter=i
                vertex x="inner1 * cos(i * 360 / steps)" y="inner1 * sin(i * 360 / steps)" z="z - 1"
                vertex x="inner1 * cos(i * 360 / steps)" y="inner1 * sin(i * 360 / steps)" z="z + height + 1"
                vertex x="centers + inner2 * cos(i * 360 / steps)" y="inner2 * sin(i * 360 / steps)" z="z - 1"
                vertex x="centers + inner2 * cos(i * 360 / steps)" y="inner2 * sin(i * 360 / steps)" z="z + height + 1"
      `,
    },
  ],
};

/**
 * The block text that finds where a link's pin is on the loop of the chain,
 * given how far along the loop it is, counted in links. The loop goes anticlockwise:
 * left along the top, round the left sprocket, right along the bottom, and round
 * the right sprocket. It is block text made by a function because a script cannot
 * give a value back, so each place that needs a position carries its own copy. A
 * block inside an if cannot set a variable for the blocks after it, so the four
 * stretches are each worked out for every position and mixed by weights that are
 * 1 for the stretch the pin is on and 0 for the rest (a ceiling turns "is before
 * this point" into 1 or 0).
 *
 * @param name The start of the names of the variables it sets: `name_x` and `name_y`.
 * @param along The expression for how far along the loop (in links) the pin is.
 */
const chainPosition = (name: string, along: string): string => `
        set name=${name}_u value="(${along}) % total"
        # which stretch the pin is on: the weights below are 1 on that one
        set name=${name}_a value="max(0, min(1, ceil(span - ${name}_u)))"
        set name=${name}_b value="max(0, min(1, ceil(span + half - ${name}_u)))"
        set name=${name}_c value="max(0, min(1, ceil(2 * span + half - ${name}_u)))"
        set name=${name}_w1 value="${name}_a"
        set name=${name}_w2 value="${name}_b - ${name}_a"
        set name=${name}_w3 value="${name}_c - ${name}_b"
        set name=${name}_w4 value="1 - ${name}_c"
        # along the top, one link at a time from the right sprocket to the left;
        # round the left sprocket, one tooth (one step of the angle) a link;
        # along the bottom, to the right; and round the right sprocket
        set name=${name}_x1 value="${name}_w1 * (centers - ${name}_u * pitch)"
        set name=${name}_x2 value="${name}_w2 * radius * cos(90 + (${name}_u - span) * step)"
        set name=${name}_x3 value="${name}_w3 * (${name}_u - span - half) * pitch"
        set name=${name}_x4 value="${name}_w4 * (centers + radius * cos(-90 + (${name}_u - 2 * span - half) * step))"
        set name=${name}_x value="${name}_x1 + ${name}_x2 + ${name}_x3 + ${name}_x4"
        set name=${name}_y1 value="${name}_w1 * radius"
        set name=${name}_y2 value="${name}_w2 * radius * sin(90 + (${name}_u - span) * step)"
        set name=${name}_y3 value="-${name}_w3 * radius"
        set name=${name}_y4 value="${name}_w4 * radius * sin(-90 + (${name}_u - 2 * span - half) * step)"
        set name=${name}_y value="${name}_y1 + ${name}_y2 + ${name}_y3 + ${name}_y4"
`;

/**
 * The "Sprocket and chain" example: two sprockets and a roller chain round them.
 * This is an approximation. The chain is one closed loop of rollers and side
 * plates that is a single rigid body (a real chain bends at every pin), and it
 * is placed along the loop by a formula, so that every roller sits in a gap
 * between teeth as the sprockets turn: the chain follows the sprockets, but its
 * links cannot move against each other. The sprockets are the real shape: a
 * gap for each roller, a little bigger than the roller, between the teeth.
 * The sprockets have equal tooth counts, a multiple of 4, and the distance
 * between them is a whole number of links.
 */
export const sprocketAndChain: ExampleSpec = {
  id: "sprocket-and-chain",
  name: "Sprocket and chain",
  description: "Two sprockets and an approximate chain loop (one rigid body of rollers and plates) that follows them. Change turn to spin the sprockets.",
  explain: [
    { say: "A sprocket is a gear for a chain, like on a bicycle. The chain's rollers sit in the gaps between the sprocket teeth. This example has two sprockets and a chain loop." },
    { say: "This is an approximation. A real chain bends at every link. Here the chain is one stiff loop that follows the sprockets as they turn.", point: "group:chain" },
    { say: "teeth is the number of teeth on each sprocket. pitch is the distance between neighboring rollers.", point: "field:teeth.value" },
    { say: "ring_radius is the size of the circle the rollers sit on. It comes from pitch and teeth.", point: "field:ring_radius.value" },
    { say: "span is how many links long the straight part of the chain is. centers is how far apart the sprockets are, which is span times pitch.", point: "field:span.value" },
    { say: "total is the number of links in the whole loop: two straight parts plus the links wrapped around the sprockets.", point: "field:total.value" },
    { say: "shift moves the chain along its loop by the amount the sprocket has turned, so the rollers stay in the gaps.", point: "field:shift.value" },
    { say: "The sprocket script draws a disc and cuts a round gap for each roller, a little bigger than the roller.", point: "script:sprocket" },
    { say: "Each chain link works out where both of its ends are along the loop. That is done with a math trick that picks the straight parts or the curved parts. Then it makes a roller and two plates.", point: "script:chain_link" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        # how far the sprockets are turned, in degrees (both the same way)
        set name=turn value=0
        # the number of teeth of each sprocket: a multiple of 4
        set name=teeth value=12
        # the distance between the pins of the chain, the radius of a roller, and
        # how much bigger than the roller each gap of a sprocket is
        set name=pitch value=12
        set name=roller value=3.5
        set name=gap value=0.4
        # how far the teeth stand out past the circle through the middles of the
        # rollers, how thick a sprocket is, and the radius of the hole in it
        set name=tip value=0
        set name=thick value=4
        set name=bore value=3
        # how many links the straight runs of the chain are
        set name=span value=5
        # the radius of the circle through the pins, where the rollers sit: its
        # chord, from a pin to the next, is a pitch
        set name=ring_radius value="pitch / (2 * sin(180 / teeth))"
        set name=tooth_step value="360 / teeth"
        set name=centers value="span * pitch"
        # the side plates stand off the sprocket and each reach a little past the
        # rollers, so that they are one body with them
        set name=plate value=1.6
        set name=plate_radius value="roller + 0.8"
        # the whole chain is this many links: a run on each side, and half of the
        # teeth round each sprocket
        set name=total value="2 * span + teeth"
        # the chain moves round by one link for each tooth the sprocket turns
        set name=shift value="turn / tooth_step"
      `,
    },
    {
      name: BUILD,
      text: `
        use name=sprocket values="teeth, pitch, roller, gap, tip, thick, bore, 0, turn"
        use name=sprocket values="teeth, pitch, roller, gap, tip, thick, bore, centers, turn"
        union name=chain
          repeat times=total counter=j
            use name=chain_link values="j + shift, total, span, teeth / 2, centers, pitch, ring_radius, tooth_step, roller, plate_radius, plate, gap, thick"
      `,
    },
    {
      name: "sprocket",
      inputs: "teeth, pitch, roller, gap, tip, thick, bore, x, turn",
      text: `
        # One sprocket, turned by turn degrees and with its middle at x. Round
        # the edge, between two teeth is a round gap for a roller, a little bigger than the roller and centered
        # on the circle through the pins, which is radius from the middle.
        set name=radius value="pitch / (2 * sin(180 / teeth))"
        set name=step value="360 / teeth"
        set name=seat value="roller + gap"
        transform x=x rz=turn
          subtract name=sprocket
            extrude height=thick
              circle r="radius + tip"
              # a gap for each roller, a little bigger than the roller: what is
              # left between two gaps is a tooth
              repeat times=teeth counter=k
                circle u="radius * cos(k * step)" v="radius * sin(k * step)" r=seat hole
            cylinder r=bore h="thick + 2" z=-1
      `,
    },
    {
      name: "chain_link",
      inputs: "along, total, span, half, centers, pitch, radius, step, roller, plate_radius, plate, gap, thick",
      text: `${chainPosition("from", "along")}${chainPosition("to", "along + 1")}
        # One link: a pin at the first place (as a roller, long enough to reach
        # the plates on both sides of the sprocket) and a plate on each side
        # that goes from it to the pin of the next link. A plate is the
        # strip between the two pins, with a round end at each.
        set name=run value="sqrt((to_x - from_x) * (to_x - from_x) + (to_y - from_y) * (to_y - from_y))"
        # the unit vector square to the strip
        set name=nx value="-(to_y - from_y) / run"
        set name=ny value="(to_x - from_x) / run"
        # the plates are below the sprocket and above it, a gap away from it
        set name=below value="-gap - plate"
        set name=above value="thick + gap"
        union name=link
          cylinder r=roller h="thick + 2 * (gap + plate)" x=from_x y=from_y z=below
          extrude height=plate offset=below
            polygon
              point u="from_x + nx * plate_radius" v="from_y + ny * plate_radius"
              point u="to_x + nx * plate_radius" v="to_y + ny * plate_radius"
              point u="to_x - nx * plate_radius" v="to_y - ny * plate_radius"
              point u="from_x - nx * plate_radius" v="from_y - ny * plate_radius"
            circle u=from_x v=from_y r=plate_radius
            circle u=to_x v=to_y r=plate_radius
          extrude height=plate offset=above
            polygon
              point u="from_x + nx * plate_radius" v="from_y + ny * plate_radius"
              point u="to_x + nx * plate_radius" v="to_y + ny * plate_radius"
              point u="to_x - nx * plate_radius" v="to_y - ny * plate_radius"
              point u="from_x - nx * plate_radius" v="from_y - ny * plate_radius"
            circle u=from_x v=from_y r=plate_radius
            circle u=to_x v=to_y r=plate_radius
      `,
    },
  ],
};

/**
 * The "Scissor gear" example: an anti-backlash gear. Two thin gears of the same
 * size ride side by side on one hub, and one is turned a little (`offset`
 * degrees) against the other, so that together their teeth are wider than one
 * tooth. A mate that is as thick as both then fills its gap from both sides at
 * once, with nowhere to rattle: in a real one a spring pushes the halves
 * apart, here the offset is fixed. The halves are separate bodies on the hub,
 * each with a clearance to the hub and to each other, and the offset must stay
 * within the slack of the teeth, or the mate is trapped.
 */
export const scissorGear: ExampleSpec = {
  id: "scissor-gear",
  name: "Scissor gear",
  description: "An anti-backlash gear: two thin gear halves on one hub, offset by a small angle, with a mate as thick as both. Change turn or offset.",
  explain: [
    { say: "When gears meet there is a little wiggle room between the teeth, so a gear can rattle back and forth. A scissor gear removes the rattle by using two thin gears side by side, a little twisted from each other." },
    { say: "The two thin gears together have wider teeth than one gear. The mate fills its gap from both sides at once, so nothing can rattle.", point: "field:offset.value" },
    { say: "offset is how far one half is turned from the other, in degrees. In a real one a spring pushes them apart. Here it is fixed. If it is too big the mate gets stuck.", point: "field:offset.value" },
    { say: "The mate is as thick as both halves added up, plus gap. mate_thick works this out.", point: "field:mate_thick.value" },
    { say: "teeth is the count for the halves, and mate_teeth is the count for the mate.", point: "field:mate_teeth.value" },
    { say: "The two halves ride on a hub. The hub is a post with a lip at the bottom, so they have something to rest on.", point: "group:hub" },
    { say: "Each half is turned half the offset one way or the other. One is turn plus half of offset, the other is turn minus half of offset.", point: "block:use#1" },
    { say: "The mate turns the opposite way, and slower, by the ratio of the tooth counts.", point: "field:mate_turn.value" },
    { say: "The gear script draws one gear with teeth and a hole in the middle.", point: "script:gear" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        # how far the scissor gear is turned, in degrees: the mate follows
        set name=turn value=0
        # how far the second half is turned against the first, in degrees, which
        # takes up the slack between the teeth. It must be smaller than the
        # slack (backlash) is wide, measured round the pitch circle: more than
        # that and the mate no longer fits between the halves' teeth
        set name=offset value=0.8
        set name=teeth value=20
        set name=mate_teeth value=30
        set name=module value=2
        # how thick each half is, and how much hub there is
        set name=half value=4
        set name=hub_radius value=4
        set name=backlash value=0.4
        # the radius of the mate's shaft hole
        set name=bore value=2.5
        # the room between the halves, and between a half and the hub
        set name=gap value=0.4
        set name=distance value="module * (teeth + mate_teeth) / 2"
        # the mate stands as high as both halves together and the room between
        set name=mate_thick value="2 * half + gap"
        # the mate turns the other way, slower in proportion to its teeth, and
        # starts half a tooth round, as the pair of a spur gear does
        set name=mate_turn value="180 - 180 / mate_teeth - turn * teeth / mate_teeth"
      `,
    },
    {
      name: BUILD,
      text: `
        # the hub: a shaft with a flange under the halves
        union name=hub
          cylinder r=hub_radius h="2 * half + 3 * gap + 2"
          cylinder r="hub_radius + 3" h=2
        # the two halves, one above the other with the room between, each turned
        # by half the offset the other way
        use name=gear values="teeth, module, half, hub_radius + gap, backlash, 0, 0, 2 + gap, turn + offset / 2"
        use name=gear values="teeth, module, half, hub_radius + gap, backlash, 0, 0, 2 + half + 2 * gap, turn - offset / 2"
        use name=gear values="mate_teeth, module, mate_thick, bore, backlash, distance, 0, 2 + gap, mate_turn"
      `,
    },
    { name: "gear", inputs: GEAR_INPUTS, text: GEAR },
    { name: "tooth_outline", inputs: "teeth, module, add, ded, tooth", text: TOOTH_OUTLINE },
  ],
};

/**
 * The "Cycloidal drive" example: a very large reduction in a small space. An
 * eccentric cam on the input shaft pushes a disc with wavy edge round inside a
 * ring of pins; the disc has one lobe fewer than the ring has pins, so for each
 * turn of the cam the disc creeps back by one lobe. Pins fixed to the output
 * plate go through holes in the disc, and turn with it. The edge of the disc is
 * the path of a pin as the disc rolls (an epitrochoid), moved in by the radius of
 * a pin and a clearance, so the disc never touches the pins, and every moving
 * part is a separate body. The holes are wider than the pins by the cam's
 * offset, so that the pins can follow the disc's circling.
 */
export const cycloidalDrive: ExampleSpec = {
  id: "cycloidal-drive",
  name: "Cycloidal drive",
  description: "An eccentric cam circles a lobed disc inside a ring of pins, and output pins in the disc slow it by one lobe a turn. Change turn.",
  explain: [
    { say: "A cycloidal drive makes a very big slow-down in a very small space. Robots use them. A small wobbling disc is pushed around inside a ring of pins, and it turns very slowly." },
    { say: "pins is how many pins are in the outer ring. The disc has one lobe fewer than that, so each time the cam goes around once, the disc falls behind by one lobe.", point: "field:pins.value" },
    { say: "ratio is pins minus 1. That is how many times slower the output turns than the input.", point: "field:ratio.value" },
    { say: "eccentric is how far off-center the cam is. It makes the disc circle around instead of spin in place.", point: "field:eccentric.value" },
    { say: "The input shaft carries the round cam. As the input turns, the cam pushes the disc around.", point: "group:input" },
    { say: "disc_turn is the slow turn of the disc, the opposite way and ratio times slower.", point: "field:disc_turn.value" },
    { say: "The disc has a wavy edge. Its shape is the path a pin traces as the disc rolls, moved in a bit so it never touches the pins. The wavy edge is drawn point by point.", point: "script:lobed_disc" },
    { say: "The ring of pins is a thick ring with round pins around its inside.", point: "script:pin_ring" },
    { say: "The output plate has six pins that go through holes in the disc. The holes are bigger than the pins by eccentric, so the pins can follow the disc's circling.", point: "group:output" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        # how far the input shaft (the cam) is turned, in degrees
        set name=turn value=0
        # how many pins the ring has: the disc has one lobe fewer
        set name=pins value=10
        # the radius of the circle the ring pins stand on, and of each pin
        set name=ring_circle value=30
        set name=pin_radius value=3
        # how far the cam's middle is from the input shaft's axis. The edge of the
        # disc is smooth only while pins * eccentric is less than ring_circle
        set name=eccentric value=1.5
        # the height of the disc and the ring, the radius of the cam, of the input
        # shaft, and of the output pins and the circle they stand on
        set name=thick value=6
        set name=cam_radius value=6
        set name=shaft_radius value=3
        set name=out_radius value=2.5
        set name=out_circle value=14
        set name=gap value=0.4
        # how many turns of the cam make one turn of the output, the other way
        set name=ratio value="pins - 1"
        # the disc's middle goes round the cam's circle, and the disc itself turns
        # back one lobe for each turn of the cam: that rolls the pins along its edge
        set name=disc_turn value="-turn / ratio"
      `,
    },
    {
      name: BUILD,
      text: `
        # the ring of pins, which stays still
        use name=pin_ring values="pins, ring_circle, pin_radius, thick"
        # the disc: its middle is where the cam's is
        transform x="eccentric * cos(turn)" y="eccentric * sin(turn)" rz=disc_turn
          use name=lobed_disc values="pins, ring_circle, pin_radius + gap, eccentric, thick, cam_radius + gap, out_circle, out_radius + eccentric + gap"
        # the cam and the input shaft, which turn with the input
        transform rz=turn
          union name=input
            cylinder r=cam_radius h=thick x=eccentric
            cylinder r=shaft_radius h="thick + gap + 8"
        # the output plate and its pins turn with the disc, as one body
        transform rz=disc_turn
          union name=output
            subtract
              cylinder r="out_circle + out_radius + 4" h=3 z="thick + gap"
              cylinder r="shaft_radius + gap" h=5 z="thick"
            repeat times=6 counter=i
              cylinder r=out_radius h="thick + gap + 1" x="out_circle * cos(i * 60)" y="out_circle * sin(i * 60)" z=0.5
      `,
    },
    {
      name: "pin_ring",
      inputs: "pins, circle, pin_radius, thick",
      text: `
        # A ring of fixed pins: a band round the circle the pins stand on, with
        # a pin in the band at each of its places. The pins stand on the circle
        # and half of each is in the band, so the pins and band are one body.
        union name="pin ring"
          subtract
            cylinder r="circle + pin_radius + 4" h=thick
            cylinder r=circle h="thick + 2" z=-1
          repeat times=pins counter=i
            cylinder r=pin_radius h=thick x="circle * cos(i * 360 / pins)" y="circle * sin(i * 360 / pins)"
      `,
    },
    {
      name: "lobed_disc",
      inputs: "pins, circle, reach, eccentric, thick, bore, hole_circle, hole_radius",
      text: `
        # The cycloidal disc, with its middle at the origin. Its edge is the path
        # of a pin's middle as the disc rolls round inside the ring: one point
        # for each step of the angle phi,
        #   (circle * cos(phi) - eccentric * cos(pins * phi),
        #    circle * sin(phi) - eccentric * sin(pins * phi)),
        # moved in by reach (a pin's radius and a clearance) along the line
        # square to that path. That line comes from the slope of the path.
        # Then the shaft hole is cut for the cam, and six holes for the output pins.
        set name=steps value=240
        extrude name=disc height=thick
          polygon
            repeat times=steps counter=i
              set name=phi value="i * 360 / steps"
              set name=slope_x value="-circle * sin(phi) + eccentric * pins * sin(pins * phi)"
              set name=slope_y value="circle * cos(phi) - eccentric * pins * cos(pins * phi)"
              set name=length value="sqrt(slope_x * slope_x + slope_y * slope_y)"
              point u="circle * cos(phi) - eccentric * cos(pins * phi) - reach * slope_y / length" v="circle * sin(phi) - eccentric * sin(pins * phi) + reach * slope_x / length"
          circle r=bore hole
          repeat times=6 counter=j
            circle u="hole_circle * cos(j * 60)" v="hole_circle * sin(j * 60)" r=hole_radius hole
      `,
    },
  ],
};

/**
 * The "Differential gear" example: the gears that let two wheels on one axle
 * turn at different speeds. A cross pin carries two pinion gears, held in a
 * ring (the carrier), and the two side gears, one on each axle, mesh with both
 * pinions. This is an approximation: every gear is a bevel gear made the way
 * the bevel gear pair's are (a spur tooth outline pushed along the axis while it
 * shrinks to the corner where the four axes meet), whose teeth are only close
 * to a real bevel tooth. The carrier turning (`turn`) takes both side gears
 * round with it; turning the side gears against each other (`spin`) makes the
 * pinions spin on the pin, and the side gears always turn opposite ways
 * relative to the carrier.
 */
export const differentialGear: ExampleSpec = {
  id: "differential-gear",
  name: "Differential gear",
  description: "An approximate bevel differential: two side gears, two pinions on a cross pin and a carrier. Change turn (carrier) and spin (the axles).",
  explain: [
    { say: "When a car turns a corner, the outer wheel goes farther than the inner one, so the wheels must spin at different speeds. A differential is the set of gears that lets them do that while one engine drives both." },
    { say: "This is an approximation. The gears are bevel gears, which have slanted teeth that meet at a corner. The teeth here are only close to the real shape.", point: "script:bevel_gear" },
    { say: "turn is how far the carrier is turned. The carrier is the ring with the cross pin that holds the small gears. It takes both axles around with it.", point: "field:turn.value" },
    { say: "spin is how far the axle gears are turned against each other. This makes the small gears spin on the pin. The axle gears always turn in opposite ways compared with the carrier.", point: "field:spin.value" },
    { say: "There are two axle gears, called side gears, one on each side. Each one has a shaft sticking out.", point: "script:side_gear" },
    { say: "Two small gears, called pinions, sit on the cross pin and touch both side gears.", point: "block:use#4" },
    { say: "The carrier is a ring with a pin through it. It holds the two pinions in place.", point: "script:carrier" },
    { say: "cone is the distance from each gear to the point where all four gear axes meet. It is worked out from the tooth count and the module.", point: "field:cone.value" },
    { say: "Each bevel gear is a flat tooth outline pushed along an axis while it shrinks toward that meeting point. That is what gives the slanted teeth.", point: "script:bevel_gear" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        # how far the carrier is turned about the axle line, in degrees: both
        # side gears go round with it
        set name=turn value=0
        # how far the side gears are turned against each other: the one on the
        # right goes ahead by this much, and the one on the left falls behind
        set name=spin value=0
        # all four gears have the same teeth, so that their cones have an angle of
        # 45 degrees and the axles are square to the pin
        set name=teeth value=16
        set name=module value=2
        # how far along its cone the teeth run
        set name=face value=6
        set name=backlash value=0.4
        set name=gap value=0.4
        # the radius of the cross pin and of the axles
        set name=pin_radius value=1.6
        set name=axle_radius value=2
        # the distance from the corner where the axes meet to the outer end of the
        # teeth, along the cone, and along the axis
        set name=cone value="module / 2 * sqrt(2 * teeth * teeth)"
        set name=outer value="module * teeth / 2"
        # where a gear's first tooth is when nothing is turned (found by trying):
        # the side gears start with a tooth straight up from the axle, and the
        # pinions with half a tooth turned, so that a gear's teeth face the gaps
        # of the gears it meets
        set name=phase_right value=0
        set name=phase_left value=0
        set name=phase_pinion value="180 / teeth"
      `,
    },
    {
      name: BUILD,
      text: `
        # the right side gear, on the axle that points along +x
        transform x=outer ry=-90
          use name=side_gear values="teeth, module, face, backlash, cone, axle_radius, -(turn + spin) + phase_right"
        # the left side gear, on the axle that points along -x
        transform x=-outer ry=90
          use name=side_gear values="teeth, module, face, backlash, cone, axle_radius, turn - spin + phase_left"
        # the carrier and the pinions go round the axle line together, each a
        # body of its own, so each has its own turn about it
        transform rx=turn
          use name=carrier values="outer + 12, pin_radius"
        # the pinions stand on the pin, narrowing towards the corner, with a
        # gap between them and the pin
        transform rx=turn
          transform y=outer rx=90
            use name=bevel_gear values="teeth, module, face, pin_radius + gap, backlash, cone, spin + phase_pinion"
        transform rx=turn
          transform y=-outer rx=-90
            use name=bevel_gear values="teeth, module, face, pin_radius + gap, backlash, cone, spin + phase_pinion"
      `,
    },
    {
      name: "carrier",
      inputs: "reach, pin_radius",
      text: `
        # The carrier: the cross pin along y, and a ring round the axle line (x)
        # that the pin's ends are fixed in, so they are one body. The pin goes
        # reach from the middle each way, and the ring is 4 wide each way.
        union name=carrier
          transform rx=90
            cylinder r=pin_radius h="2 * reach" z="-reach"
          transform ry=90
            subtract
              cylinder r="reach + 4" h=8 z=-4
              cylinder r="reach - 2" h=10 z=-5
      `,
    },
    {
      name: "side_gear",
      inputs: "teeth, module, face, backlash, cone, axle, turn",
      text: `
        # A side gear with its axle, as one body. The bevel gear is made with a
        # very small hole, which the axle fills, and the axle goes out 14 from
        # the outer end (which is at z = 0, the teeth being above it).
        union name="side gear"
          use name=bevel_gear values="teeth, module, face, 0.5, backlash, cone, turn"
          cylinder r=axle h=15 z=-14
      `,
    },
    {
      name: "bevel_gear",
      inputs: "teeth, module, face, bore, backlash, cone, turn",
      text: `
        # One bevel gear on its own, with its outer end on the ground and its
        # teeth narrowing upwards, as in a bevel pair: the outline of the outer
        # end is pushed up the gear while it shrinks, by the same ratio as the
        # distance to the corner, and the shaft hole is cut last. The face width
        # is measured along the cone, so the height along the axis is shorter:
        # lean is the sine of the cone's half angle, and the height is the face
        # width times its cosine.
        set name=lean value="module * teeth / 2 / cone"
        set name=shrink value="(cone - face) / cone"
        set name=tilt value="sqrt(1 - lean * lean)"
        transform rz=turn
          subtract name=bevel
            extrude height="face * tilt" taper=shrink
              use name=tooth_outline values="teeth, module, 0.6 / tilt, 1 / tilt, module * pi / 2 - backlash / 2"
            cylinder r=bore h="face + 2" z=-1
      `,
    },
    { name: "tooth_outline", inputs: "teeth, module, add, ded, tooth", text: TOOTH_OUTLINE },
  ],
};
