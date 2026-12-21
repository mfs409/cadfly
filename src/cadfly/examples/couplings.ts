import { BUILD } from "blockspression/src/language/types";
import type { ExampleSpec } from "./types";

/**
 * Examples of couplings: printed parts that mount on a motor, a shaft or
 * another part. Each is made of separate bodies (the printed part, and the
 * shaft or part it mounts on, drawn in place) with a clearance at every
 * surface that has to fit, so that the shaft slides into the part once
 * printed. Each has a `clearance` variable, and a `turn` variable in degrees
 * that turns the whole assembly about the shaft, so that the parts can be seen
 * to stay together, and stay clear of each other, wherever they are turned.
 */

/**
 * The "D-shaft hub" example: a hub with a D-shaped bore, and the 5 mm D shaft
 * that goes in it, as a separate body. The flat of the shaft is
 * `flat_distance` from the far side of the shaft, and the bore is made
 * `clearance` bigger than the shaft all round, flat included. Turning the hub
 * about the shaft would not let it fit: only the flat matched to the flat
 * does.
 */
export const dShaftHub: ExampleSpec = {
  id: "d-shaft-hub",
  name: "D-shaft hub",
  description: "A hub with a D-shaped bore for a 5 mm D shaft (4.5 mm flat distance), with the shaft drawn inside it and a clearance all round.",
  explain: [
    { say: "Many small motors have a shaft with one flat side, shaped like the letter D. This hub slides onto such a shaft. Because of the flat, the hub cannot spin around the shaft. It has to turn with it." },
    { say: "These say how big the shaft is. shaft_d is how wide it is, and flat_distance is how far the flat is from the far side of the shaft.", point: "field:flat_distance.value" },
    { say: "A printed hole comes out a little too small. So the hole is made bigger than the shaft by clearance on every side. That small space lets the shaft slide in.", point: "field:clearance.value" },
    { say: "flat_x works out where the flat sits. It is the flat distance minus the shaft's radius, which is half its width.", point: "field:flat_x.value" },
    { say: "The hub is a solid cylinder with a hole cut out of it. subtract takes away everything after the first shape from the first shape.", point: "group:hub" },
    { say: "The hole is made with intersect, which keeps only the part where two shapes overlap. A round hole overlaps a box, and the box cuts one side flat. That gives a D shape.", point: "block:intersect#1" },
    { say: "The shaft is the same D shape, only without the extra clearance. It is its own separate shape, drawn in place inside the hub.", point: "group:shaft" },
    { say: "turn spins the hub and the shaft together. Try it and watch the flats stay lined up.", point: "field:turn.value" },
  ],
  scripts: [
    {
      text: `
    # The shaft: its diameter, and how far its flat is from the opposite side of
    # the shaft (a 5 mm D shaft with a 4.5 mm flat distance has a flat 0.5 mm deep).
    set name=shaft_d value=5
    set name=flat_distance value=4.5
    # How much bigger the bore is than the shaft, on every side. Printed holes
    # come out a little small, so 0.1 mm suits most printers.
    set name=clearance value=0.1
    set name=hub_r value=8
    set name=hub_h value=14
    set name=shaft_len value=24
    # How far the hub and the shaft are turned together about the shaft, in degrees.
    set name=turn value=0
    # The flat is at this x, with the round side of the shaft on the other side.
    set name=flat_x value="flat_distance - shaft_d / 2"
      `,
    },
    {
      name: BUILD,
      text: `
    transform rz=turn
      subtract name=hub
        cylinder r=hub_r h=hub_h
        # The bore is the shaft's own shape, grown by the clearance: a round hole
        # cut off by the flat.
        intersect
          cylinder r="shaft_d / 2 + clearance" h="hub_h + 2" z=-1
          box w=20 d=20 h="hub_h + 2" x="flat_x + clearance - 10" z=-1
    transform rz=turn
      intersect name=shaft
        cylinder r="shaft_d / 2" h=shaft_len z=-5
        box w=20 d=20 h=shaft_len x="flat_x - 10" z=-5
      `,
    },
  ],
};

/**
 * The "Hex shaft coupler" example: a coupler that joins two hex shafts end to
 * end, each held in a hex bore from its own end. A web of solid between the
 * bores keeps the shafts apart. The bores are `clearance` wider across the
 * flats than the shafts, which are 6 mm across the flats.
 */
export const hexShaftCoupler: ExampleSpec = {
  id: "hex-shaft-coupler",
  name: "Hex shaft coupler",
  description: "A coupler with a hex bore from each end (6 mm across flats) joining two hex shafts, with a clearance and a web between them.",
  explain: [
    { say: "A coupler joins two shafts end to end so that they turn together. This one has a six-sided hole in each end, and each shaft is also six-sided. A round shaft would just spin in the hole, but a six-sided one cannot." },
    { say: "flats is how wide the shafts are, measured from one flat side to the opposite one. Both shafts use this number.", point: "field:flats.value" },
    { say: "The holes are wider than the shafts by clearance. Printed holes come out a bit small, so this space lets the shafts slide in.", point: "field:clearance.value" },
    { say: "The solid wall in the middle, called the web, stops the shafts from pushing into each other.", point: "field:web.value" },
    { say: "A six-sided shape fits inside a circle with its six points on the circle. The shape's width across the flats is about 1.7 times that circle's radius, so the radius is the width divided by that number. These two lines work out the radius for the shaft and for the hole.", point: "field:bore_r.value" },
    { say: "This repeat makes the six corners. Each time round, counter i grows by one, and the corner is at 60 times i degrees. Six times 60 is a full circle.", point: "field:repeatPoint#1.counter" },
    { say: "The coupler is a cylinder with one hex hole cut in from each end.", point: "group:coupler" },
    { say: "The two shafts are separate shapes that sit part way inside the holes. They stop a little short of the web.", point: "group:lower shaft" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    # The distance across the flats of both shafts, and the clearance added to
    # it for each bore.
    set name=flats value=6
    set name=clearance value=0.1
    set name=outer_r value=9
    # How deep each bore is, and how thick the solid web between them is.
    set name=bore_depth value=14
    set name=web value=4
    # How far each shaft goes into its bore (a mm short of the web), and how
    # long it is.
    set name=insert value="bore_depth - 1"
    set name=shaft_len value=18
    # How far everything is turned together about the shafts, in degrees.
    set name=turn value=0
    set name=total value="2 * bore_depth + web"
    # A hexagon is made of six points on a circle. Across the flats it is
    # sqrt(3) times the radius of that circle.
    set name=shaft_r value="flats / sqrt(3)"
    set name=bore_r value="(flats + 2 * clearance) / sqrt(3)"
      `,
    },
    {
      name: BUILD,
      text: `
    transform rz=turn
      subtract name=coupler
        cylinder r=outer_r h=total
        extrude offset=-1 height="bore_depth + 1"
          polygon
            repeat times=6 counter=i
              point u="bore_r * cos(60 * i)" v="bore_r * sin(60 * i)"
        extrude offset="total - bore_depth" height="bore_depth + 1"
          polygon
            repeat times=6 counter=i
              point u="bore_r * cos(60 * i)" v="bore_r * sin(60 * i)"
    transform rz=turn
      extrude name="lower shaft" offset="insert - shaft_len" height=shaft_len
        polygon
          repeat times=6 counter=i
            point u="shaft_r * cos(60 * i)" v="shaft_r * sin(60 * i)"
    transform rz=turn
      extrude name="upper shaft" offset="total - insert" height=shaft_len
        polygon
          repeat times=6 counter=i
            point u="shaft_r * cos(60 * i)" v="shaft_r * sin(60 * i)"
      `,
    },
  ],
};

/**
 * The "Keyed hub" example: a hub that is fixed to a round shaft by a key. The
 * shaft has a seat cut along its side, the hub has a keyway in its bore, and
 * the 2 mm square key is a separate body that lies in both. The key has
 * `clearance` of room at the bottom of the seat, at its sides and at the top
 * of the keyway.
 */
export const keyedHub: ExampleSpec = {
  id: "keyed-hub",
  name: "Keyed hub",
  description: "A hub with a keyway, a round 8 mm shaft with a key seat, and a separate 2 mm key between them, each with a clearance.",
  explain: [
    { say: "A key is a small bar that fits in a groove in a shaft and in a groove in a hub. It locks the two together, so the hub cannot slip around the shaft. Keys are used in real machines, from bicycles to factory motors." },
    { say: "The key is key_w wide, key_h tall and key_len long. These are the numbers of the little bar.", point: "field:key_w.value" },
    { say: "clearance is the little bit of space that lets the parts slide together once printed.", point: "field:clearance.value" },
    { say: "The seat is the groove cut along the side of the shaft. seat_depth says how deep it is.", point: "field:seat_depth.value" },
    { say: "floor_x is where the bottom of the seat is. The key sits one clearance above it, and the groove in the hub reaches one clearance above the top of the key.", point: "field:slot_top.value" },
    { say: "The shaft is a cylinder with a flat groove cut along it.", point: "group:shaft" },
    { say: "The hub is a cylinder with a round hole for the shaft. A box shaped cut, the keyway, runs up its hole to make room for the key.", point: "group:hub" },
    { say: "The key is its own shape. Half of it sits in the shaft's seat and half in the hub's keyway, so each one pushes on the other.", point: "block:key" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    set name=shaft_r value=4
    # The key is key_w wide and key_h tall, and key_len long.
    set name=key_w value=2
    set name=key_h value=2
    set name=key_len value=10
    set name=clearance value=0.1
    # How deep the seat is cut into the shaft (to a flat floor), and how long.
    set name=seat_depth value=1.2
    set name=seat_len value=14
    set name=hub_r value=10
    set name=hub_h value=14
    set name=shaft_len value=22
    # How far everything is turned together about the shaft, in degrees.
    set name=turn value=0
    # The floor of the seat is at this x. The key rests a clearance above it,
    # and the keyway of the hub reaches a clearance above the top of the key.
    set name=floor_x value="shaft_r - seat_depth"
    set name=key_x value="floor_x + clearance"
    set name=slot_top value="key_x + key_h + clearance"
      `,
    },
    {
      name: BUILD,
      text: `
    transform rz=turn
      subtract name=shaft
        cylinder r=shaft_r h=shaft_len z=-4
        box w="shaft_r + 2 - floor_x" d="key_w + 2 * clearance" h=seat_len x="(floor_x + shaft_r + 2) / 2" z="(hub_h - seat_len) / 2"
    transform rz=turn
      subtract name=hub
        cylinder r=hub_r h=hub_h
        cylinder r="shaft_r + clearance" h="hub_h + 2" z=-1
        # The keyway runs the whole height of the hub, out to the top of the key.
        box w=slot_top d="key_w + 2 * clearance" h="hub_h + 2" x="slot_top / 2" z=-1
    transform rz=turn
      box name=key w=key_h d=key_w h=key_len x="key_x + key_h / 2" z="(hub_h - key_len) / 2"
      `,
    },
  ],
};

/**
 * The "Set-screw hub" example: a hub that grips a round 5 mm shaft with an M3
 * set screw. A radial hole goes through the wall of the hub into the bore, and
 * beside it a hex pocket for an M3 nut, open at the top so that the nut is
 * dropped in from above and held while the screw is turned. The shaft is a
 * separate body in the bore, with `clearance` all round.
 */
export const setScrewHub: ExampleSpec = {
  id: "set-screw-hub",
  name: "Set-screw hub",
  description: "A hub on a round 5 mm shaft with a radial M3 set-screw hole and a hex nut trap that the nut drops into from the top.",
  explain: [
    { say: "A set screw is a small screw that goes in through the side of a hub and pushes on the shaft inside. Tighten it, and the hub grips the shaft. This hub holds a round shaft that way." },
    { say: "shaft_d is how wide the shaft is, and clearance is the little extra space that lets it slide into the hole.", point: "field:shaft_d.value" },
    { say: "These say how big the screw and its nut are. The nut is the small piece with a hole that the screw turns into.", point: "field:nut_flats.value" },
    { say: "bore_r is the radius of the round hole for the shaft. It is half the shaft's width, plus the clearance.", point: "field:bore_r.value" },
    { say: "The hub is a cylinder with holes cut out of it. The first hole is the one for the shaft, straight up the middle.", point: "group:hub" },
    { say: "This is the hole for the screw. It starts at the shaft's hole and goes sideways out through the wall, half way up.", point: "block:transform#2" },
    { say: "The nut would be hard to hold while turning a screw. So the hub has a six-sided pocket for the nut. The nut gets stuck in the pocket and cannot spin.", point: "field:pocket_r.value" },
    { say: "The box above the pocket is a channel. It is open at the top of the hub, so the nut can be dropped in from above.", point: "block:box#1" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    set name=shaft_d value=5
    set name=clearance value=0.1
    set name=hub_r value=9
    set name=hub_h value=16
    set name=shaft_len value=24
    # The screw is M3. The nut is 5.5 mm across the flats and 2.4 mm thick.
    set name=screw_d value=3
    set name=nut_flats value=5.5
    set name=nut_t value=2.4
    # How far everything is turned together about the shaft, in degrees.
    set name=turn value=0
    set name=bore_r value="shaft_d / 2 + clearance"
    # The nut sits in a pocket with a wall of 1.5 mm between it and the bore.
    set name=nut_x value="bore_r + 1.5"
    set name=pocket_r value="(nut_flats + 2 * clearance) / sqrt(3)"
    set name=pocket_t value="nut_t + 2 * clearance"
      `,
    },
    {
      name: BUILD,
      text: `
    transform rz=turn
      subtract name=hub
        cylinder r=hub_r h=hub_h
        cylinder r=bore_r h="hub_h + 2" z=-1
        # The hole for the screw runs out from the bore along x, half way up.
        transform ry=90 z="hub_h / 2"
          cylinder r="screw_d / 2 + clearance" h="hub_r + 2"
        # The nut pocket is a hex hole along x, and the channel above it lets the
        # nut slide in from the top of the hub.
        transform ry=90 x=nut_x z="hub_h / 2"
          extrude height=pocket_t
            polygon
              repeat times=6 counter=i
                point u="pocket_r * cos(60 * i)" v="pocket_r * sin(60 * i)"
        box w=pocket_t d="nut_flats + 2 * clearance" h="hub_h / 2 + 1" x="nut_x + pocket_t / 2" z="hub_h / 2"
    transform rz=turn
      cylinder name=shaft r="shaft_d / 2" h=shaft_len z=-4
      `,
    },
  ],
};

/**
 * The "Spline coupling" example: a shaft with external splines, and a hub with
 * the matching internal splines, so that torque goes through a number of teeth
 * at once. `teeth` says how many (3 to 12 work). Each tooth is a trapezoid
 * that is wider at its root. The hub's grooves are the shaft's teeth grown by
 * `clearance` on every side, so the shaft slides in at one angle, and every
 * whole tooth pitch, and no other.
 */
export const splineCoupling: ExampleSpec = {
  id: "spline-coupling",
  name: "Spline coupling",
  description: "A splined shaft in a hub with matching internal splines, 0.2 mm clearance. Change teeth to change the spline; turn spins both.",
  explain: [
    { say: "A spline is a row of ridges along a shaft that fit grooves in a hub. Many teeth push at once, so splines can carry a strong turn without wearing out. This coupling has a splined shaft and a hub that matches it." },
    { say: "teeth says how many ridges there are. Try other numbers from 3 to 12.", point: "field:teeth.value" },
    { say: "root_r is how far from the center the bottom of a tooth is. tip_r is how far the top of a tooth is. The tooth is the part between them.", point: "field:tip_r.value" },
    { say: "pitch is the angle between one tooth and the next. All the way round is 360 degrees, so it is 360 divided by the number of teeth.", point: "field:pitch.value" },
    { say: "A tooth is wider at its bottom than at its top. These two give half of that width, as an angle, at the bottom and at the top.", point: "field:root_half.value" },
    { say: "Each tooth of the shaft is made by this repeat, with four points: two at the bottom and two at the tip. Counter i moves the tooth round by one pitch each time.", point: "field:repeatPoint#1.counter" },
    { say: "The hub's grooves are the shaft's teeth made a little bigger on every side, by clearance. That makes room so the shaft can slide in.", point: "field:groove_root_half.value" },
    { say: "The shaft fits at just a few turns of the shaft: one at each tooth. All the other angles bump a tooth into the wrong place.", point: "group:hub" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    # How many teeth, the radius to the root of the teeth and to their tips.
    set name=teeth value=6
    set name=root_r value=4
    set name=tip_r value=5
    set name=clearance value=0.2
    set name=hub_r value=9
    set name=hub_h value=14
    set name=shaft_len value=24
    # How far the shaft and the hub are turned together about the shaft, in degrees.
    set name=turn value=0
    set name=pitch value="360 / teeth"
    # How wide a tooth is, as an angle, at its root and at its tip (each is half the width).
    set name=root_half value="pitch * 0.3"
    set name=tip_half value="pitch * 0.18"
    # The hub's grooves are the teeth, grown by the clearance on every side: the
    # clearance as an angle at each radius is the angle in degrees of an arc of
    # that length.
    set name=groove_root_r value="root_r + clearance"
    set name=groove_tip_r value="tip_r + clearance"
    set name=groove_root_half value="root_half + clearance / root_r * 180 / pi"
    set name=groove_tip_half value="tip_half + clearance / tip_r * 180 / pi"
      `,
    },
    {
      name: BUILD,
      text: `
    transform rz=turn
      extrude name=shaft offset=-5 height=shaft_len
        polygon
          repeat times=teeth counter=i
            point u="root_r * cos(i * pitch - root_half)" v="root_r * sin(i * pitch - root_half)"
            point u="tip_r * cos(i * pitch - tip_half)" v="tip_r * sin(i * pitch - tip_half)"
            point u="tip_r * cos(i * pitch + tip_half)" v="tip_r * sin(i * pitch + tip_half)"
            point u="root_r * cos(i * pitch + root_half)" v="root_r * sin(i * pitch + root_half)"
    transform rz=turn
      subtract name=hub
        cylinder r=hub_r h=hub_h
        extrude offset=-1 height="hub_h + 2"
          polygon
            repeat times=teeth counter=i
              point u="groove_root_r * cos(i * pitch - groove_root_half)" v="groove_root_r * sin(i * pitch - groove_root_half)"
              point u="groove_tip_r * cos(i * pitch - groove_tip_half)" v="groove_tip_r * sin(i * pitch - groove_tip_half)"
              point u="groove_tip_r * cos(i * pitch + groove_tip_half)" v="groove_tip_r * sin(i * pitch + groove_tip_half)"
              point u="groove_root_r * cos(i * pitch + groove_root_half)" v="groove_root_r * sin(i * pitch + groove_root_half)"
      `,
    },
  ],
};

/**
 * The "Oldham coupling" example: two shafts that do not line up, joined by a
 * floating disc. The lower hub has a tongue along x, the upper hub has a tongue
 * along y, and the disc between them has a slot across each face, crossed, so
 * that each tongue slides in a slot. The disc's center sits where the two
 * tongues cross, so when the shafts are `offset` apart sideways it moves with
 * the turn, and the two hubs turn together at the same speed. Every sliding
 * surface has `clearance` of room. `turn` turns the lower hub, and the disc and
 * upper hub follow.
 */
export const oldhamCoupling: ExampleSpec = {
  id: "oldham-coupling",
  name: "Oldham coupling",
  description: "Two hubs with crossed tongues and a floating disc with crossed slots, 0.4 mm clearance. Offset shifts the shafts sideways; turn spins it.",
  explain: [
    { say: "An Oldham coupling joins two shafts that are not lined up exactly. Between them is a disc that slides, so the shafts can sit a little to the side of each other and still turn together at the same speed." },
    { say: "offset is how far to the side the upper shaft is. It is the thing the coupling can cope with. Try changing it.", point: "field:offset.value" },
    { say: "The lower hub has a ridge, called a tongue, that runs one way across its face. The upper hub has a tongue that runs the other way, at a right angle.", point: "group:lower hub" },
    { say: "The disc in the middle has a groove on each face. The grooves cross each other, and each tongue slides in its own groove.", point: "group:disc" },
    { say: "The disc has to move sideways as it turns. disc_x and disc_y work out where its center is. It is where the line of one tongue crosses the line of the other.", point: "field:disc_x.value" },
    { say: "The upper hub is shifted over by offset.", point: "group:upper hub" },
    { say: "clearance is the free space around every part that slides. Without it, printed parts would stick together.", point: "field:clearance.value" },
    { say: "turn spins the lower hub. The disc and the upper hub follow, and the disc slides back and forth as they go.", point: "field:turn.value" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    set name=clearance value=0.4
    # How far the upper shaft is off the lower one, in mm: keep it under 4. The
    # coupling still turns smoothly, and the disc swings from side to side.
    set name=offset value=2
    set name=plate_r value=14
    set name=plate_t value=5
    set name=boss_r value=7
    set name=boss_h value=8
    set name=bore_r value=2.6
    set name=disc_r value=12
    set name=tongue_w value=4
    set name=tongue_h value=3
    set name=tongue_len value=20
    # How far the lower hub is turned, in degrees. The disc and the upper hub turn with it.
    set name=turn value=0
    # The disc is as thick as two tongues and a core of 2 mm between its slots.
    set name=disc_t value="2 * tongue_h + 2"
    # From the bottom: the lower plate, a clearance, the disc, a clearance, the upper plate.
    set name=disc_z value="plate_t + clearance"
    set name=top_plate_z value="disc_z + disc_t + clearance"
    # The disc's center is where the line of the lower tongue meets the line of the upper one.
    set name=disc_x value="offset * cos(turn) * cos(turn)"
    set name=disc_y value="offset * cos(turn) * sin(turn)"
      `,
    },
    {
      name: BUILD,
      text: `
    transform rz=turn
      subtract name="lower hub"
        union
          cylinder r=plate_r h=plate_t
          cylinder r=boss_r h=boss_h z="0 - boss_h"
          # The tongue stands up from the plate along x.
          box w=tongue_len d=tongue_w h="tongue_h + 0.5" z="plate_t - 0.5"
        cylinder r=bore_r h="boss_h + plate_t + 2" z="-1 - boss_h"
    transform x=disc_x y=disc_y rz=turn
      subtract name=disc
        cylinder r=disc_r h=disc_t z=disc_z
        # The lower slot runs along x, up from the bottom of the disc.
        box w="2 * disc_r + 2" d="tongue_w + 2 * clearance" h="tongue_h + 1" z="disc_z - 1"
        # The upper slot runs along y, down from the top of the disc.
        box w="tongue_w + 2 * clearance" d="2 * disc_r + 2" h="tongue_h + 1" z="disc_z + disc_t - tongue_h"
    transform x=offset rz=turn
      subtract name="upper hub"
        union
          cylinder r=plate_r h=plate_t z=top_plate_z
          cylinder r=boss_r h=boss_h z="top_plate_z + plate_t"
          # The tongue hangs down from the plate along y.
          box w=tongue_w d=tongue_len h="tongue_h + 0.5" z="top_plate_z - tongue_h"
        cylinder r=bore_r h="boss_h + plate_t + 2" z="top_plate_z - 1"
      `,
    },
  ],
};

/**
 * The "Jaw coupling" example: two hubs whose jaws reach between each other,
 * with a flexible spider between them. Each hub has `jaws` fingers, the fingers
 * of the two hubs alternate round the circle, and the spider has a lobe in each
 * gap between a finger of one hub and a finger of the other, so the torque
 * goes from a finger through a lobe to the next finger. The spider is a
 * separate body; printed in a flexible plastic it takes up misalignment, and
 * this model is for seeing how the parts fit. All the parts keep `clearance`.
 */
export const jawCoupling: ExampleSpec = {
  id: "jaw-coupling",
  name: "Jaw coupling",
  description: "Two jaw hubs with interleaved fingers and a separate flexible spider with a lobe in every gap, for teaching how a jaw coupling works.",
  explain: [
    { say: "A jaw coupling joins two shafts with a soft part in the middle. Each hub has fingers, and they reach in between each other. The soft part, called the spider, sits in the gaps and takes up a little wobble." },
    { say: "jaws is how many fingers each hub has. Try other numbers.", point: "field:jaws.value" },
    { say: "pitch is the angle from one finger to the next of the same hub. The other hub's fingers are exactly half a pitch round, so they fall in the gaps.", point: "field:pitch.value" },
    { say: "The lower hub has a plate and fingers that reach up. This repeat makes one finger each time round, turned by i times the pitch.", point: "field:repeat#1.counter" },
    { say: "The upper hub is the same, but its fingers hang down. They are shifted half a pitch round, so they fit between the lower ones.", point: "group:upper hub" },
    { say: "The spider is a ring with a lobe, or bump, in every gap between two fingers. When a hub turns, a finger pushes a lobe, and the lobe pushes the next finger.", point: "group:spider" },
    { say: "This repeat makes the lobes. There are two for every jaw, one for each gap.", point: "field:repeat#3.counter" },
    { say: "clearance keeps every part a little way from the others, so they can be printed in place.", point: "field:clearance.value" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    set name=jaws value=3
    set name=clearance value=0.4
    set name=bore_r value=2.6
    set name=plate_r value=16
    set name=plate_t value=4
    set name=boss_r value=8
    set name=boss_h value=8
    # The fingers reach from inner_r to outer_r. The spider's thickness is also
    # how far the fingers reach out from the plates.
    set name=inner_r value=7
    set name=outer_r value=14
    set name=spider_t value=6
    # How far the hubs and the spider are turned together, in degrees.
    set name=turn value=0
    set name=pitch value="360 / jaws"
    # A finger is this wide as an angle (each is half the width).
    set name=finger_half value="pitch * 0.15"
    # The spider's lobes are narrowed by the clearance, as an angle at the
    # inside of the fingers.
    set name=lobe_margin value="clearance / inner_r * 180 / pi"
    set name=spider_z value="plate_t + clearance"
    set name=top_plate_z value="spider_z + spider_t + clearance"
    set name=reach value="spider_t + clearance"
      `,
    },
    {
      name: BUILD,
      text: `
    transform rz=turn
      subtract name="lower hub"
        union
          cylinder r=plate_r h=plate_t
          cylinder r=boss_r h=boss_h z="0 - boss_h"
          repeat times=jaws counter=i
            extrude offset="plate_t - 0.5" height="reach + 0.5"
              polygon
                point u="inner_r * cos(i * pitch - finger_half)" v="inner_r * sin(i * pitch - finger_half)"
                point u="outer_r * cos(i * pitch - finger_half)" v="outer_r * sin(i * pitch - finger_half)"
                point u="outer_r * cos(i * pitch + finger_half)" v="outer_r * sin(i * pitch + finger_half)"
                point u="inner_r * cos(i * pitch + finger_half)" v="inner_r * sin(i * pitch + finger_half)"
        cylinder r=bore_r h="boss_h + plate_t + 2" z="-1 - boss_h"
    transform rz=turn
      subtract name="upper hub"
        union
          cylinder r=plate_r h=plate_t z=top_plate_z
          cylinder r=boss_r h=boss_h z="top_plate_z + plate_t"
          repeat times=jaws counter=i
            # these fingers hang down from the upper plate, half a pitch round
            extrude offset="top_plate_z - reach" height="reach + 0.5"
              polygon
                point u="inner_r * cos((i + 0.5) * pitch - finger_half)" v="inner_r * sin((i + 0.5) * pitch - finger_half)"
                point u="outer_r * cos((i + 0.5) * pitch - finger_half)" v="outer_r * sin((i + 0.5) * pitch - finger_half)"
                point u="outer_r * cos((i + 0.5) * pitch + finger_half)" v="outer_r * sin((i + 0.5) * pitch + finger_half)"
                point u="inner_r * cos((i + 0.5) * pitch + finger_half)" v="inner_r * sin((i + 0.5) * pitch + finger_half)"
        cylinder r=bore_r h="boss_h + plate_t + 2" z="top_plate_z - 1"
    transform rz=turn
      union name=spider
        # a ring that holds the lobes together, clear of the fingers
        extrude offset=spider_z height=spider_t
          circle r="inner_r - clearance"
          circle r="bore_r + 1" hole
        # a lobe in each gap between a finger and the next, from inside the ring
        repeat times="2 * jaws" counter=k
          extrude offset=spider_z height=spider_t
            polygon
              point u="(inner_r - 2) * cos(k * pitch / 2 + finger_half + lobe_margin)" v="(inner_r - 2) * sin(k * pitch / 2 + finger_half + lobe_margin)"
              point u="outer_r * cos(k * pitch / 2 + finger_half + lobe_margin)" v="outer_r * sin(k * pitch / 2 + finger_half + lobe_margin)"
              point u="outer_r * cos((k + 1) * pitch / 2 - finger_half - lobe_margin)" v="outer_r * sin((k + 1) * pitch / 2 - finger_half - lobe_margin)"
              point u="(inner_r - 2) * cos((k + 1) * pitch / 2 - finger_half - lobe_margin)" v="(inner_r - 2) * sin((k + 1) * pitch / 2 - finger_half - lobe_margin)"
      `,
    },
  ],
};

/**
 * The "Flexible helical coupler" example: a coupler that bends. It is one
 * body, a cylinder with a 5 mm bore from each end and, between the bores, a
 * stack of thin slits, each cut in from one side and each turned `step` degrees
 * from the one below, which makes the cylinder bendable in every direction.
 * This is an approximation: a true helical coupler is one spiral cut, and the
 * stack of turned slits stands in for it, so that it is made of plain blocks.
 */
export const flexibleHelicalCoupler: ExampleSpec = {
  id: "flexible-helical-coupler",
  name: "Flexible helical coupler",
  description: "A cylinder with a bore each end and a stack of turned slits between them that let it bend (an approximation of a helical cut).",
  explain: [
    { say: "Most couplers are stiff. This one can bend, so it still works when two shafts are not lined up exactly. It does that with a cylinder that has many thin cuts across it." },
    { say: "Each cut goes in from one side and leaves only a thin web of plastic standing. A thin web can bend, like a spring. web says how much is left.", point: "field:web.value" },
    { say: "slits is how many cuts there are, and slit_h is how tall each is. slit_pitch is how far apart they start.", point: "field:slits.value" },
    { say: "Each cut is turned step degrees from the one below. Since they face different ways, the coupler can bend every way, not only one.", point: "field:step.value" },
    { say: "A real helical coupler has one long spiral cut. This one uses a stack of turned cuts to stand in for the spiral, so it can be made of plain blocks.", point: "field:slit_pitch.value" },
    { say: "This repeat makes the cuts. Counter i goes up by one each time, so each cut is one step higher and turned one step more.", point: "field:repeat#1.counter" },
    { say: "The coupler is a cylinder with a hole in each end for the shafts, and the cuts in between.", point: "group:coupler" },
    { say: "The two shafts are separate shapes, drawn part way inside the holes.", point: "group:lower shaft" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    # The shafts are 5 mm, and each bore is a clearance bigger.
    set name=shaft_d value=5
    set name=clearance value=0.1
    set name=outer_r value=9
    set name=bore_depth value=12
    set name=shaft_len value=18
    # The slits: how many, how tall each is, and how far apart they start (so
    # that a ring of solid is left between them). Each is cut in from one side
    # and leaves "web" mm of the cylinder's diameter standing; the slits turn
    # "step" degrees one after the other.
    set name=slits value=8
    set name=slit_h value=1.5
    set name=slit_pitch value=3
    set name=web value=11
    set name=step value=60
    # How far the coupler and the shafts are turned together, in degrees.
    set name=turn value=0
    set name=bore_r value="shaft_d / 2 + clearance"
    set name=slit_start value="bore_depth + 2"
    set name=total value="2 * slit_start + slits * slit_pitch"
    set name=cut_from value="web - outer_r"
      `,
    },
    {
      name: BUILD,
      text: `
    transform rz=turn
      subtract name=coupler
        cylinder r=outer_r h=total
        cylinder r=bore_r h="bore_depth + 1" z=-1
        cylinder r=bore_r h="bore_depth + 1" z="total - bore_depth"
        repeat times=slits counter=i
          transform z="slit_start + i * slit_pitch + (slit_pitch - slit_h) / 2" rz="i * step"
            box w="2 * outer_r + 2" d="outer_r + 1 - cut_from" h=slit_h y="(cut_from + outer_r + 1) / 2"
    transform rz=turn
      cylinder name="lower shaft" r="shaft_d / 2" h=shaft_len z="bore_depth - 1 - shaft_len"
    transform rz=turn
      cylinder name="upper shaft" r="shaft_d / 2" h=shaft_len z="total - bore_depth + 1"
      `,
    },
  ],
};
