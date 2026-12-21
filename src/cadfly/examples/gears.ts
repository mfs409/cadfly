import { BUILD } from "blockspression/src/language/types";
import type { ExampleSpec } from "./types";

/**
 * Examples of gears that mesh. Each gear is made by scripts that take its
 * dimensions as inputs, and `build` places the gears at the right distance
 * apart and turns them together: change `turn` and watch the teeth mesh. The
 * teeth are involute teeth (a pressure angle of 20 degrees, a tooth that
 * reaches 1 module above the pitch circle and 1.25 modules below it), and every
 * pair is made with a little backlash, so the gears would print apart and
 * still turn.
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
 * The script that makes one gear: a ring of teeth, pushed up to a thickness,
 * with a hole for the shaft, turned and then put in place. A `twist` of 0 makes
 * straight teeth.
 */
const GEAR = `
  # One gear. teeth and module say its size, thick how tall it is, bore the
  # radius of the shaft hole, and backlash how much narrower than half a pitch
  # each pair of meeting teeth is made, so that they do not touch. twist turns
  # the top of the gear that many degrees (0 makes straight teeth). The gear is
  # turned by turn degrees about its axis, and then its bottom center is put at
  # x, y, z.
  transform x=x y=y z=z rz=turn
    subtract name=gear
      extrude height=thick twist=twist
        use name=tooth_outline values="teeth, module, 1, 1.25, module * pi / 2 - backlash / 2"
      cylinder r=bore h="thick + 2" z=-1
`;

/**
 * The inputs of the script that makes a gear, in the order the `use` blocks
 * give their values.
 */
const GEAR_INPUTS = "teeth, module, thick, bore, backlash, twist, x, y, z, turn";

/**
 * The "Spur gear pair" example: two involute gears with straight teeth. The
 * distance between their centers is the module times the sum of the tooth
 * counts, divided by 2, which puts the two pitch circles just touching; the
 * teeth are a little narrow so that the gears do not touch. The second gear
 * turns the other way, and slower in proportion to its teeth.
 */
export const spurGearPair: ExampleSpec = {
  id: "spur-gear-pair",
  name: "Spur gear pair",
  description: "Two involute spur gears with different tooth counts, a little backlash apart. Change turn to spin the first gear and watch the teeth mesh.",
  explain: [
    { say: "Two gears work together when the teeth of one fit into the gaps of the other. This example draws both gears from one recipe, a script called gear. Then it puts them the right distance apart." },
    { say: "The module is the size of a tooth. Two gears can only work together if their teeth are the same size, so one number is used for both gears.", point: "field:module.value" },
    { say: "teeth1 is how many teeth the first gear has. teeth2 is the count for the second gear. They do not have to match. The difference is what changes the speed.", point: "field:teeth1.value" },
    { say: "Each gear has an invisible circle where the teeth meet, and the two circles just touch. A gear's circle is module times teeth wide. So the two shafts are half of each width apart. That is module times both tooth counts, divided by 2.", point: "field:distance.value" },
    { say: "Backlash makes each tooth a little thinner than the gap it fits in. Without it, printed gears would touch everywhere and get stuck. A little wiggle room lets them turn.", point: "field:backlash.value" },
    { say: "build is just two uses of the gear script. The first gear sits in the middle and is turned by the amount in turn.", point: "block:use#1" },
    { say: "The second gear is moved distance along x, and turned by the amount in turn2.", point: "block:use#2" },
    { say: "Gears that touch turn in opposite directions. The gear with more teeth turns more slowly. The 180 - 180 / teeth2 part turns the second gear by half a tooth, so a tooth of the first gear lines up with a gap in the second.", point: "field:turn2.value" },
    { say: "The gear script makes one gear. It draws a flat ring with teeth, stretches it up to a thickness, cuts a hole for the shaft, then turns it and moves it into place.", point: "script:gear" },
    { say: "Each side of a tooth is curved like the path of the end of a string as you unwind it from a circle. That curve lets the gears turn smoothly, even though the teeth slide against each other.", point: "script:tooth_outline" },
  ],
  scripts: [
    {
      text: `
        # how far the first gear is turned, in degrees: the second follows
        set name=turn value=0
        set name=teeth1 value=14
        set name=teeth2 value=21
        # the module is the pitch diameter divided by the teeth: both gears
        # must have the same one
        set name=module value=2
        set name=thick value=6
        set name=bore value=2.5
        # how much narrower a pair of teeth is than the gap between them, in mm
        set name=backlash value=0.3
        # the pitch circles touch when the centers are this far apart
        set name=distance value="module * (teeth1 + teeth2) / 2"
        # the second gear turns the other way, slower by teeth1 / teeth2; it
        # starts half a tooth round, so that a tooth of the first gear faces a
        # gap of the second
        set name=turn2 value="180 - 180 / teeth2 - turn * teeth1 / teeth2"
      `,
    },
    {
      name: BUILD,
      text: `
        use name=gear values="teeth1, module, thick, bore, backlash, 0, 0, 0, 0, turn"
        use name=gear values="teeth2, module, thick, bore, backlash, 0, distance, 0, 0, turn2"
      `,
    },
    { name: "gear", inputs: GEAR_INPUTS, text: GEAR },
    { name: "tooth_outline", inputs: "teeth, module, add, ded, tooth", text: TOOTH_OUTLINE },
  ],
};

/**
 * The "Rack and pinion" example: a pinion, and a straight bar with teeth along
 * it. A rack is a gear of unending size, so its teeth have straight sides. The
 * pinion turning moves the rack along by the length of pitch circle that rolls
 * past.
 */
export const rackAndPinion: ExampleSpec = {
  id: "rack-and-pinion",
  name: "Rack and pinion",
  description: "A pinion and a straight rack with matching teeth. Change turn to spin the pinion and the rack slides along.",
  explain: [
    { say: "A rack and pinion changes turning into sliding. The pinion is a round gear. The rack is a straight bar with teeth. When the pinion turns, its teeth push the rack along. Car steering works this way." },
    { say: "module is the size of a tooth. The pinion and the rack must use the same module, or their teeth will not fit.", point: "field:module.value" },
    { say: "teeth is how many teeth the pinion has, and rack_teeth is how many the rack has. More rack teeth make a longer bar.", point: "field:teeth.value" },
    { say: "radius is the size of the invisible circle where the pinion's teeth meet the rack. The rack is set exactly that far below the pinion's middle, so the teeth fit together.", point: "field:radius.value" },
    { say: "slide is how far the rack moves. When the pinion turns, its edge rolls along the rack like a wheel on a road. So the rack moves by the length of edge that rolled past, which is the turn in radians times the radius.", point: "field:slide.value" },
    { say: "turn is the one control. It is how far the pinion is turned, in degrees. The rack follows.", point: "field:turn.value" },
    { say: "The first use makes the pinion with the gear script. The second use makes the rack and moves it sideways by slide.", point: "block:use#1" },
    { say: "The rack script draws a bar of teeth along a straight line. A tooth on a straight rack has straight sloping sides, because a rack is like a gear that is so big its edge is flat.", point: "script:rack" },
    { say: "backlash makes every tooth a little thinner than the gap it fits in, so printed teeth do not jam.", point: "field:backlash.value" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        # how far the pinion is turned, in degrees
        set name=turn value=0
        # the pinion's teeth must be a multiple of 4 for this start position
        set name=teeth value=12
        set name=module value=2
        set name=thick value=6
        set name=bore value=2.5
        set name=backlash value=0.3
        set name=rack_teeth value=14
        # how thick the bar under the teeth is
        set name=base value=5
        # the rack's pitch line touches the pinion's pitch circle, below it
        set name=radius value="module * teeth / 2"
        # a turn of the pinion rolls its pitch circle along the rack, so the
        # rack slides by the length of that arc
        set name=slide value="turn * pi / 180 * radius"
      `,
    },
    {
      name: BUILD,
      text: `
        use name=gear values="teeth, module, thick, bore, backlash, 0, 0, 0, 0, turn"
        use name=rack values="rack_teeth, module, thick, base, backlash, slide, -radius, 0"
      `,
    },
    { name: "gear", inputs: GEAR_INPUTS, text: GEAR },
    { name: "tooth_outline", inputs: "teeth, module, add, ded, tooth", text: TOOTH_OUTLINE },
    {
      name: "rack",
      inputs: "teeth, module, thick, base, backlash, x, y, z",
      text: `
        # A bar of teeth along x. Its pitch line (where the teeth are as wide as
        # the gaps, less the backlash) is at height y, and the middle of the bar
        # is at x. The teeth stand up from the pitch line by 1 module and go
        # down below it by 1.25 modules, and the flanks are straight, tilted by
        # the pressure angle of 20 degrees: the involute of a rack is a line.
        set name=pitch value="module * pi"
        set name=wide value="pitch / 2 - backlash / 2"
        # half the tooth's width at the root, and at the tip
        set name=root_half value="wide / 2 + 1.25 * module * tan(20)"
        set name=tip_half value="wide / 2 - module * tan(20)"
        set name=bottom value="-1.25 * module - base"
        transform x=x y=y z=z
          extrude name=rack height=thick
            polygon
              point u="-teeth * pitch / 2" v=bottom
              point u="teeth * pitch / 2" v=bottom
              # the teeth are listed from the right end to the left, so the
              # outline goes round counter-clockwise
              repeat times=teeth counter=i
                set name=center value="(teeth / 2 - 0.5 - i) * pitch"
                point u="center + root_half" v="-1.25 * module"
                point u="center + tip_half" v=module
                point u="center - tip_half" v=module
                point u="center - root_half" v="-1.25 * module"
      `,
    },
  ],
};

/**
 * The "Helical gear pair" example: the same gears as the spur pair, but each
 * tooth leans, which is made by twisting the extrusion. Teeth that lean come
 * into contact gradually along their length, so the gears run more quietly.
 * The two gears lean in opposite directions (opposite hand), and the twists
 * are in proportion to the radii so that every slice of the pair meshes like a
 * spur pair.
 */
export const helicalGearPair: ExampleSpec = {
  id: "helical-gear-pair",
  name: "Helical gear pair",
  description: "Two helical gears of opposite hand: the extrude block's twist leans the teeth. Change turn to spin the first gear.",
  explain: [
    { say: "Helical gears are like the spur gears in the other example, but each tooth leans. The teeth meet little by little instead of all at once. That makes them run more quietly. Many car gearboxes use them." },
    { say: "module is the size of a tooth. Both gears use the same one so that their teeth fit.", point: "field:module.value" },
    { say: "twist1 is how far the top of the first gear is turned compared with its bottom. That turn is what makes the teeth lean. The build script gives it to the extrude inside the gear script.", point: "field:twist1.value" },
    { say: "The second gear must lean the opposite way, or the teeth would not fit. A minus sign turns it the other way. It leans a little less, in proportion to its teeth, so the teeth meet at the same slant on both gears.", point: "field:twist2.value" },
    { say: "distance is how far apart the two shafts are. It works out from the module and both tooth counts, so the teeth just touch.", point: "field:distance.value" },
    { say: "turn2 is how far the second gear is turned. It spins the opposite way from the first gear, and slower when it has more teeth.", point: "field:turn2.value" },
    { say: "The first use makes the first gear at the middle. It is turned by turn.", point: "block:use#1" },
    { say: "The second use makes the second gear, moved by distance and turned by turn2.", point: "block:use#2" },
    { say: "The gear script draws one gear. It makes a flat ring of teeth, and stretches it up while twisting it. Then it cuts the hole for the shaft.", point: "script:gear" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        # how far the first gear is turned, in degrees: the second follows
        set name=turn value=0
        set name=teeth1 value=14
        # an even number of teeth, so that the twist turns the gear about its middle
        set name=teeth2 value=22
        set name=module value=2
        set name=thick value=10
        set name=bore value=2.5
        set name=backlash value=0.3
        # how far the top of the first gear is turned from its bottom; this is
        # what makes its teeth lean
        set name=twist1 value=20
        set name=distance value="module * (teeth1 + teeth2) / 2"
        # the second gear leans the other way, by less, in proportion to its
        # teeth: both gears' teeth lean at the same angle on the pitch circles
        set name=twist2 value="-twist1 * teeth1 / teeth2"
        set name=turn2 value="180 - 180 / teeth2 - turn * teeth1 / teeth2"
      `,
    },
    {
      name: BUILD,
      text: `
        use name=gear values="teeth1, module, thick, bore, backlash, twist1, 0, 0, 0, turn"
        use name=gear values="teeth2, module, thick, bore, backlash, twist2, distance, 0, 0, turn2"
      `,
    },
    { name: "gear", inputs: GEAR_INPUTS, text: GEAR },
    { name: "tooth_outline", inputs: "teeth, module, add, ded, tooth", text: TOOTH_OUTLINE },
  ],
};

/**
 * The "Bevel gear pair" example: two gears whose axes meet at a right angle.
 * This is an approximation: the tooth outline of a spur gear is pushed along
 * the axis while it shrinks towards the point where the axes meet, so the
 * teeth are straight and point at that corner, as a bevel gear's do. A real
 * bevel gear's tooth shape on the sphere around that corner is only
 * approximated.
 */
export const bevelGearPair: ExampleSpec = {
  id: "bevel-gear-pair",
  name: "Bevel gear pair",
  description: "An approximate straight bevel pair at 90 degrees: tapered teeth that point at the corner where the axes meet. Change turn to spin it.",
  explain: [
    { say: "Bevel gears turn a corner. Their shafts meet at a right angle, so one gear turns the other sideways. A hand drill uses them. These gears are shaped like cones, with teeth that point at the tip of the cone. This example is a close copy of a real bevel gear, not an exact one." },
    { say: "teeth1 and teeth2 are the tooth counts. Gears with more teeth turn more slowly.", point: "field:teeth1.value" },
    { say: "cone is the distance from the corner where the two shafts meet out to the big end of the teeth. It is worked out from the tooth counts and the module, a number for the size of a tooth.", point: "field:cone.value" },
    { say: "face is how long the teeth are along the cone. They get thinner as they get closer to the corner.", point: "field:face.value" },
    { say: "The first gear stands up, with its big end on top. The transform block moves it into place and flips it over. The second gear lies on its side, along x.", point: "block:transform#1" },
    { say: "Both gears are made by one script, bevel_gear. It draws the outline of a spur gear's tooth ring, and then stretches it up while making it shrink. A shrinking stretch is what turns a flat ring into a cone.", point: "script:bevel_gear" },
    { say: "shrink is how much smaller the small end is than the big end. It is worked out from face and cone, so every tooth points at the corner.", point: "field:shrink.value" },
    { say: "The cone is tilted, so a tooth's length along the cone is longer than its height. tilt says how much shorter the height is. It is the cosine (a number from triangles) of half the cone's tip angle.", point: "field:tilt.value" },
    { say: "turn2 turns the second gear. It spins the other way, and slower when it has more teeth.", point: "field:turn2.value" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        # how far the first gear is turned, in degrees: the second follows
        set name=turn value=0
        set name=teeth1 value=12
        set name=teeth2 value=18
        set name=module value=2
        # how far along its cone the teeth run
        set name=face value=7
        set name=bore value=2
        set name=backlash value=0.4
        # the distance from the corner where the axes meet to the outer end of the
        # teeth, along the cone
        set name=cone value="module / 2 * sqrt(teeth1 * teeth1 + teeth2 * teeth2)"
        # the first gear's axis is z, and the second one's is x. The outer end of
        # each gear is as far from the corner as the other gear's pitch radius
        set name=outer1 value="module * teeth2 / 2"
        set name=outer2 value="module * teeth1 / 2"
        # the second gear turns about its own axis, and starts half a tooth round
        set name=turn2 value="180 / teeth2 - turn * teeth1 / teeth2"
      `,
    },
    {
      name: BUILD,
      text: `
        # the first gear stands with its outer end up and its teeth narrowing
        # downwards, to the corner at the origin
        transform z=outer1 rx=180
          use name=bevel_gear values="teeth1, module, face, bore, backlash, cone, turn"
        # the second gear lies along x, narrowing to the corner
        transform x=outer2 ry=-90
          use name=bevel_gear values="teeth2, module, face, bore, backlash, cone, turn2"
      `,
    },
    {
      name: "bevel_gear",
      inputs: "teeth, module, face, bore, backlash, cone, turn",
      text: `
        # One bevel gear on its own, with its outer end on the ground and its
        # teeth narrowing upwards. A bevel gear is a cone: its teeth lie on the
        # cone and every line along a tooth points at the cone's tip. Here the
        # outline of the outer end is pushed up the gear while it shrinks, by
        # the same ratio as the distance to the tip, and the shaft hole is cut
        # last. The face width is measured along the cone, so the height along
        # the axis is shorter: lean is the sine of the cone's half angle, and
        # the height is the face width times its cosine.
        set name=lean value="module * teeth / 2 / cone"
        set name=shrink value="(cone - face) / cone"
        # the cosine of the cone's half angle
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

/**
 * The "Planetary gear" example: a sun gear in the middle, three planet gears
 * that turn round it, and a ring gear with its teeth on the inside, held
 * still. The turn is of the sun; the planets spin on their own axes and travel
 * round the sun at the same time. The tooth counts must make the planets fit:
 * the ring has the sun's teeth plus two planets' teeth, and the sun's and
 * ring's teeth together divide by 3.
 */
export const planetaryGear: ExampleSpec = {
  id: "planetary-gear",
  name: "Planetary gear",
  description: "A sun gear, three planets and a fixed ring gear. Change turn to spin the sun: the planets spin and travel round it.",
  explain: [
    { say: "A planetary gear has a sun gear in the middle, planet gears that go around it, and a ring gear around the outside with teeth on its inside. Car automatic gearboxes use these. This one holds the ring still and turns the sun." },
    { say: "sun_teeth is the number of teeth on the sun, and planet_teeth is the count on each planet.", point: "field:sun_teeth.value" },
    { say: "For the planets to fit, the ring needs the sun's teeth plus two planets' teeth. So ring_teeth is worked out from the other two numbers.", point: "field:ring_teeth.value" },
    { say: "orbit is how far from the middle the planets' centers are. It is where the planets touch both the sun and the ring.", point: "field:orbit.value" },
    { say: "The three planets are made with three uses of the gear script. They sit 120 degrees apart, which is a third of a circle. Their places come from cos and sin of the angle, which give a spot on a circle.", point: "block:use#2" },
    { say: "The planets are held by a carrier that goes around the middle. carrier is how far it has turned. It turns slower than the sun, by a ratio of the teeth counts.", point: "field:carrier.value" },
    { say: "spin is how much each planet turns on its own axis. The planet goes around the sun and spins at the same time.", point: "field:spin.value" },
    { say: "The ring gear has its teeth pointing in. The script draws a big circle, and cuts a gear-shaped hole out of it. The hole's outline is the gaps between the ring's teeth.", point: "script:ring_gear" },
    { say: "wall is how thick the ring is outside its teeth.", point: "field:wall.value" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        # how far the sun is turned, in degrees
        set name=turn value=0
        set name=sun_teeth value=12
        set name=planet_teeth value=12
        set name=module value=2
        set name=thick value=6
        set name=bore value=2.5
        # the ring's outside is this much further out than the roots of its teeth
        set name=wall value=4
        set name=backlash value=0.3
        # for the three planets to fit, the ring has the sun's teeth and two
        # planets' teeth
        set name=ring_teeth value="sun_teeth + 2 * planet_teeth"
        # the planets' centers are on a circle that touches both pitch circles
        set name=orbit value="module * (sun_teeth + planet_teeth) / 2"
        # the ring is held still, so the carrier that holds the planets turns at
        # sun_teeth / (sun_teeth + ring_teeth) of the sun's turn
        set name=carrier value="turn * sun_teeth / (sun_teeth + ring_teeth)"
        # a planet spins against the carrier the other way from the sun, slower
        # by sun_teeth / planet_teeth. It starts half a tooth round, so that a
        # gap of the planet faces a tooth of the sun
        set name=spin value="180 - 180 / planet_teeth - (turn - carrier) * sun_teeth / planet_teeth + carrier"
      `,
    },
    {
      name: BUILD,
      text: `
        use name=gear values="sun_teeth, module, thick, bore, backlash, 0, 0, 0, 0, turn"
        use name=gear values="planet_teeth, module, thick, bore, backlash, 0, orbit * cos(carrier), orbit * sin(carrier), 0, spin"
        use name=gear values="planet_teeth, module, thick, bore, backlash, 0, orbit * cos(carrier + 120), orbit * sin(carrier + 120), 0, spin"
        use name=gear values="planet_teeth, module, thick, bore, backlash, 0, orbit * cos(carrier + 240), orbit * sin(carrier + 240), 0, spin"
        use name=ring_gear values="ring_teeth, module, thick, wall, backlash"
      `,
    },
    { name: "gear", inputs: GEAR_INPUTS, text: GEAR },
    {
      name: "ring_gear",
      inputs: "teeth, module, thick, wall, backlash",
      text: `
        # A ring with teeth on the inside. The space inside it is an outline of
        # teeth like any gear's, but with the teeth of the outline being the gaps
        # of the ring: they reach out 1.25 modules past the pitch circle, the
        # ring's teeth reach in 1 module, and a gap is a little wider than half
        # a pitch, so that the teeth that fit in it do not touch. The ring is
        # turned half a tooth, so that a planet's tooth, straight out from the
        # sun, meets a ring tooth.
        transform rz="180 / teeth"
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
 * The "Worm gear" example: a screw (the worm) that turns a gear (the wheel)
 * whose axis is square to its own. This is an approximation: the worm is exact,
 * a thread whose outline along the axis is the tooth of a rack, made by twisting
 * the outline across it; but the wheel is a plain helical gear with a lean that
 * matches the thread, not a wheel whose teeth curve round the worm. The pair
 * turns, with some clearance, and carries far less of its load than a real
 * worm gear would.
 */
export const wormGear: ExampleSpec = {
  id: "worm-gear",
  name: "Worm gear",
  description: "An approximate worm and wheel: the thread is exact, the wheel is a leaning gear. Change turn to spin the worm.",
  explain: [
    { say: "A worm gear is a screw that turns a gear. The screw is the worm, and the gear is the wheel. A worm can slow things down a lot, because one turn of the worm moves the wheel only a few teeth. This is a close copy of a real worm gear, not an exact one." },
    { say: "starts is how many threads the worm has. Each turn of the worm moves the wheel on by that many teeth.", point: "field:starts.value" },
    { say: "teeth is how many teeth the wheel has. wheel_turn is how far the wheel turns for each turn of the worm, which is starts divided by teeth.", point: "field:wheel_turn.value" },
    { say: "lead is how far a thread moves along the worm in one turn.", point: "field:lead.value" },
    { say: "The worm is a shape that is twisted as it is stretched. The shape is a circle with spiral ridges, and twisting it makes the ridges wind around like a screw thread.", point: "script:worm" },
    { say: "The twist is one full turn for every lead of length. That is the only thing that makes a screw thread.", point: "group:worm" },
    { say: "The wheel is a leaning gear, like the helical gear example. Its teeth lean by lean, which is worked out to match the slant of the worm's thread.", point: "field:lean.value" },
    { say: "distance is how far apart the worm and wheel are. It is the wheel's radius plus the worm's radius, so they just touch.", point: "field:distance.value" },
    { say: "The first use builds the wheel. The second builds the worm and lays it on its side next to the wheel.", point: "block:use#1" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        # how far the worm is turned, in degrees
        set name=turn value=0
        # how many threads the worm has: one turn of it moves the wheel on by
        # this many teeth
        set name=starts value=2
        set name=teeth value=20
        set name=module value=2
        # the pitch radius of the worm: bigger is a stouter worm
        set name=worm_radius value=7
        set name=worm_length value=22
        set name=thick value=8
        set name=bore value=2.5
        set name=backlash value=0.4
        # the pitch circle of the wheel touches the worm's
        set name=wheel_radius value="module * teeth / 2"
        set name=distance value="wheel_radius + worm_radius"
        # how far the worm's thread moves along the worm in one turn
        set name=lead value="starts * module * pi"
        # the wheel's teeth lean as the worm's thread does: along the wheel's
        # thickness, they turn this many degrees
        set name=lean value="thick * lead / (2 * pi * worm_radius) / wheel_radius * 180 / pi"
        # the wheel turns by starts teeth for each turn of the worm, the way the
        # thread pushes it
        # how far the wheel is turned when the worm is at 0 degrees, so that a
        # tooth of the wheel sits in the middle of the thread's gap (found by
        # trying: a different worm needs a different number)
        set name=wheel_start value=10.3
        set name=wheel_turn value="wheel_start - turn * starts / teeth"
      `,
    },
    {
      name: BUILD,
      text: `
        use name=gear values="teeth, module, thick, bore, backlash, lean, 0, 0, 0, wheel_turn"
        use name=worm values="starts, module, worm_radius, worm_length, bore, backlash, distance, -worm_length / 2, thick / 2, turn"
      `,
    },
    { name: "gear", inputs: GEAR_INPUTS, text: GEAR },
    { name: "tooth_outline", inputs: "teeth, module, add, ded, tooth", text: TOOTH_OUTLINE },
    {
      name: "worm",
      inputs: "starts, module, radius, length, bore, backlash, x, y, z, turn",
      text: `
        # A worm: a screw whose thread is a rack tooth. Along its axis the
        # thread is the straight-sided tooth of a rack, 1 module above the
        # pitch radius and 1.25 modules below it. Square to its axis, the
        # outline is a spiral: at each angle, how far out it reaches depends on
        # how far along the thread's turn that angle is. That outline is
        # twisted as it is pushed up, by one whole turn for each lead, so that
        # the thread winds round the worm like a screw. The worm is made
        # standing up, turned about its axis, then laid along y, from y to
        # y + length, with its axis at height z.
        set name=pitch value="module * pi"
        # how wide the thread is at the pitch radius, less the backlash
        set name=wide value="pitch / 2 - backlash / 2"
        # points on the outline for each pitch of the thread
        set name=steps value=36
        transform x=x y=y z=z rx=-90
          transform rz=turn
            subtract name=worm
              extrude height=length twist="360 * length / (starts * pitch)"
                polygon
                  repeat times="starts * steps" counter=j
                    # how far along the thread this point is, and how far that is
                    # from the middle of the nearest turn of the thread
                    set name=along value="j * pitch / steps"
                    set name=away value="abs((along + pitch / 2) % pitch - pitch / 2)"
                    # a straight flank gets narrower by tan(20) for each unit of height
                    set name=reach value="radius + min(module, max(-1.25 * module, (wide / 2 - away) / tan(20)))"
                    set name=angle value="360 * j / (starts * steps)"
                    point u="reach * cos(angle)" v="reach * sin(angle)"
              cylinder r=bore h="length + 2" z=-1
      `,
    },
  ],
};
