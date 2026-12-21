import { BUILD } from "blockspression/src/language/types";
import type { ExampleSpec } from "./types";

/**
 * Examples of mechanisms: parts that move against each other, printed as
 * separate bodies with a clearance at every moving surface, so that the parts
 * turn freely once printed. Each has a variable (`turn`, `lift`) that poses
 * the moving parts, and the pose is worked out so that the parts keep their
 * clearance wherever the variable is set.
 */

/**
 * The "Ratchet and pawl" example: a wheel with sawtooth teeth and a pawl that
 * lets it turn one way only. The wheel, the pawl and the frame that carries
 * both pins are three separate bodies. `turn` turns the wheel forward (the way
 * the ramps of the teeth slope), and the pawl is posed to ride up each ramp and
 * drop behind the tooth. A negative `turn` turns the wheel backward: the pawl
 * stays where it was and the face of a tooth runs into it, so the check shows
 * the two overlapping in red. That is what blocks the wheel.
 */
export const ratchetAndPawl: ExampleSpec = {
  id: "ratchet-and-pawl",
  name: "Ratchet and pawl",
  description: "A ratchet wheel that turns one way only, held by a pawl. Turn above 0 is free; below 0 the pawl blocks it (Test, Highlight overlaps).",
  explain: [
    { say: "A ratchet lets a wheel turn one way and stops it from turning back. You hear it in a click-click sound. A bike's back wheel and a socket wrench use ratchets." },
    { say: "teeth is how many teeth the wheel has. Each tooth has one straight face and one slope, called a ramp.", point: "field:teeth.value" },
    { say: "The pawl is the little arm that catches the wheel. When the wheel turns forward, the ramp pushes the pawl up and over. Once the tooth is past, the pawl drops behind it.", point: "group:pawl" },
    { say: "The wheel is a polygon with two points for each tooth. A repeat makes them. The straight face is the line between the two points, and the ramp joins this tooth to the next.", point: "group:wheel" },
    { say: "turn is how far the wheel has gone forward, in degrees. Try a number above 0, and then below 0.", point: "field:turn.value" },
    { say: "When turn is below 0, the pawl stays where it was, and the face of a tooth hits it. The wheel cannot go back. Use the Test panel to highlight the overlap in red.", point: "field:ahead.value" },
    { say: "The code that works out the pawl's angle is the hard part. It finds the angle that puts the hook a gap away from the ramp.", point: "field:swing.value" },
    { say: "gap is the free space between the wheel, the pawl and the frame. It lets them move without rubbing.", point: "field:gap.value" },
    { say: "The frame is the floor with two pins. One is the wheel's axle, and the other holds the pawl. Pin heads keep the parts from falling off.", point: "group:frame" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    set name=teeth value=12
    set name=outer value=20
    set name=depth value=4
    set name=thick value=4
    set name=gap value=0.4
    set name=pin value=3
    # how far the wheel has turned forward, in degrees (try -5 to see the pawl block it)
    set name=turn value=0
    # -- the wheel: each tooth has a straight face that the pawl catches, and a ramp --
    set name=pitch value="360 / teeth"
    set name=root value="outer - depth"
    set name=base value=3
    # the wheel floats a gap above the frame
    set name=level value="base + gap"
    # -- the pawl: its pin is beside the wheel, and its arm hangs down from the pin
    # to a hook that rests just below the face of a tooth. Its tip is where the
    # hook points at the wheel --
    set name=arm value=20
    set name=armw value=4
    set name=pinx value="outer + 1.5 + armw / 2"
    set name=tipx0 value="root + gap"
    set name=tipy0 value="-gap"
    set name=piny value="arm + tipy0"
    # from the pin to the tip, while the pawl is at rest
    set name=vx value="tipx0 - pinx"
    set name=vy value="tipy0 - piny"
    # -- where the pawl is for this turn --
    # a negative turn does not move the pawl: it is held where it is, and the
    # wheel runs into it
    set name=ahead value="max(turn, 0) % pitch"
    # the tooth whose ramp is under the tip has its point (a) at this angle
    set name=pointAngle value="ahead - pitch"
    set name=ay value="outer * sin(pointAngle)"
    # once the point of the tooth has gone by the tip (ay above the tip's height),
    # the tip has dropped behind it and rests on the ramp of the tooth before
    set name=passed value="min(1, max(0, ceil(ay - tipy0)))"
    set name=pointAngle value="ahead - pitch - passed * pitch"
    # a is the point of the tooth, b where its ramp reaches the root
    set name=ax value="outer * cos(pointAngle)"
    set name=ay value="outer * sin(pointAngle)"
    set name=bx value="root * cos(pointAngle + pitch)"
    set name=by value="root * sin(pointAngle + pitch)"
    # how far right the ramp is for each step up
    set name=slope value="(bx - ax) / (by - ay)"
    # the angle of the pawl that puts the tip a gap from the ramp: two steps of
    # Newton's method on how far the tip is from that, as the pawl turns on its pin
    set name=miss0 value="tipx0 - (ax + (tipy0 - ay) * slope) - gap"
    set name=rate0 value="pi / 180 * ((0 - vy) - slope * vx)"
    set name=swing1 value="0 - miss0 / rate0"
    set name=tx1 value="pinx + vx * cos(swing1) - vy * sin(swing1)"
    set name=ty1 value="piny + vx * sin(swing1) + vy * cos(swing1)"
    set name=miss1 value="tx1 - (ax + (ty1 - ay) * slope) - gap"
    set name=rate1 value="pi / 180 * ((0 - vx * sin(swing1) - vy * cos(swing1)) - slope * (vx * cos(swing1) - vy * sin(swing1)))"
    set name=swing value="swing1 - miss1 / rate1"
    # the floor of the frame reaches 5 past the wheel, and 8 past the pawl's pin
    set name=left value="0 - outer - 5"
    set name=right value="pinx + armw / 2 + 8"
    set name=front value="0 - outer - 5"
    set name=back value="piny + 8"
      `,
    },
    {
      name: BUILD,
      text: `
    # -- the parts --
    union name=frame
      box w="right - left" d="back - front" h=base x="(left + right) / 2" y="(front + back) / 2"
      # the axle, and the pin of the pawl, each with a head that keeps the part on
      cylinder r=pin h="base + gap * 2 + thick + 1.5"
      cylinder r="pin + 2.5" h=1.5 z="base + gap * 2 + thick"
      cylinder r=pin h="base + gap * 2 + thick + 1.5" x=pinx y=piny
      cylinder r="pin + 2.5" h=1.5 z="base + gap * 2 + thick" x=pinx y=piny
    transform rz=turn
      extrude name=wheel height=thick offset=level
        polygon
          repeat times=teeth counter=i
            # a tooth is two points: the bottom and the top of its straight face; the
            # ramp is the line from the top of one face to the bottom of the next
            point u="root * cos(i * pitch)" v="root * sin(i * pitch)"
            point u="outer * cos(i * pitch)" v="outer * sin(i * pitch)"
        circle r="pin + gap" hole
    transform x=pinx y=piny rz=swing
      extrude name=pawl height=thick offset=level
        # drawn with the pin at the origin
        circle r="pin + 3"
        rectangle u=0 v="0 - arm / 2" w=armw h="arm + 1.2"
        # the hook: its flat top is the stop that the face of a tooth runs into
        polygon
          point u=vx v=vy
          point u="0 - armw / 2" v=vy
          point u="0 - armw / 2" v="vy - 1.2"
        circle r="pin + gap" hole
      `,
    },
  ],
};

/**
 * The "Trigger and sear" example: the trigger group of a toy blaster. A trigger
 * turns on a pin in a housing. Its forward arm ends in a nose that stands in a
 * notch in the underside of a plunger rod, and holds the rod back against the
 * spring that would push it forward (the spring is not drawn). Pulling the
 * trigger turns the nose down out of the notch, and the rod is let go. A thin
 * arm on the trigger reaches forward and down to a seat in the housing: it is the
 * return spring, printed in one with the trigger, and it presses on the seat (so
 * it flexes) when the trigger is pulled. The pin is the line the trigger turns about: it goes along y through
 * the origin. `pull` poses the trigger; the housing, the rod, the pin and the
 * trigger are four separate bodies.
 */
export const triggerAndSear: ExampleSpec = {
  id: "trigger-and-sear",
  name: "Trigger and sear",
  description: "A blaster trigger on a pin, its nose holding a rod in a notch until pull passes about 12 degrees. Set spring to 0, then step pull.",
  explain: [
    { say: "This is the trigger part of a toy blaster. A rod is held back by a spring that wants to push it forward. A small part of the trigger, called the nose, is holding the rod. Pull the trigger and the nose lets go." },
    { say: "pull is how far the trigger is pulled, in degrees. At 0 it is at rest. About 12 degrees is where the nose lets go of the rod.", point: "field:pull.value" },
    { say: "The trigger turns about the pin, which is the line through the middle of the hole. A transform tilts the whole trigger by the amount of pull.", point: "block:transform#1" },
    { say: "The trigger is drawn flat. It has a finger piece that hangs down, and a forward arm. The arm ends in a nose that stands in a notch.", point: "group:trigger" },
    { say: "The rod is a long round bar with a notch cut in its underside. As long as the nose is in the notch, the rod cannot slide forward.", point: "group:rod" },
    { say: "When the trigger is pulled, the nose swings down out of the notch. Then the rod is free. The spring that pushes the rod is not drawn.", point: "field:notch_x.value" },
    { say: "The thin arm on the trigger is a return spring. It bends against a seat in the housing, and pushes the trigger back to rest. spring turns it on or off.", point: "field:spring.value" },
    { say: "The housing is a box with a hollow middle, a hole for the pin and a hole for the rod. cutaway removes one side wall, so that you can see in.", point: "group:housing" },
    { say: "gap is the free space at every part that moves against another.", point: "field:gap.value" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    # how far the trigger is pulled, in degrees: 0 is at rest, the nose lets go of the rod at about 12
    set name=pull value=0
    # 1 draws the return spring (the arm and its seat), 0 leaves it out: the arm cannot bend here, so from a small pull it overlaps its seat, which is where it flexes
    set name=spring value=1
    # 1 cuts away the housing's side wall nearest the starting view (the y < 0 side), so that the parts can be seen (the other wall still holds the pin)
    set name=cutaway value=1
    set name=pin value=2
    # the clearance at every part that moves against another
    set name=gap value=0.3
    # how thick the trigger is, the housing's side walls, and the rod's radius
    set name=wide value=8
    set name=cheek value=3
    set name=rod value=4
    # the rod's centre is this high above the pin, and its notch (where the nose stands) is this far forward of it
    set name=rod_z value=8
    set name=notch_x value=14
    set name=notch_w value=5
    set name=inside value="wide + 2 * gap"
    set name=across value="inside + 2 * cheek"
      `,
    },
    {
      name: BUILD,
      text: `
    # the housing: a block with the middle cut out, open at the bottom for the trigger, a hole for the pin through its sides, and a hole for the rod through each end, and a seat for the spring
    union name=housing
      subtract name=block
        box w=55 d=across h=50 x=-2.5 z=-32
        box name=cavity w=51 d=inside h=47 x=-2.5 z=-33
        extrude name="pin hole" plane=XZ offset="-(across / 2 + 1)" height="across + 2"
          circle r="pin + gap"
        extrude name="rod hole" plane=YZ offset=-31 height=60
          circle u=0 v=rod_z r="rod + gap"
        repeat times=cutaway
          box name="near wall" w=70 d="cheek + 2" h=60 x=-2.5 y="-(inside / 2 + cheek / 2 + 1)" z=-38
      # the seat that the spring arm rests on, across the inside of the housing at its front
      repeat times=spring
        box name=seat w=16.5 d=inside h=4.5 x=14.75 z=-18
    # the plunger rod, with a notch cut in its underside for the nose (a plane XZ shape is
    # extruded toward -y, so its offset is minus the y it starts at)
    subtract name=rod
      extrude plane=YZ offset=-26 height=70
        circle u=0 v=rod_z r=rod
      box name=notch w=notch_w d="rod * 3" h=4 x=notch_x z="rod_z - rod - 0.5"
    extrude name=pin plane=XZ offset="-across / 2" height=across
      circle r=pin
    # the trigger, drawn flat with the pin at the origin and turned about it
    transform ry=pull
      extrude name=trigger plane=XZ offset="-wide / 2" height=wide
        circle r="pin + gap + 1.5"
        # the finger piece, hanging down and a little back
        polygon
          point u=-5 v=-3
          point u=5 v=-3
          point u=2 v=-38
          point u=-6 v=-38
        # the forward arm, with the nose at its end standing in the notch
        polygon
          point u=0 v=-1.5
          point u="notch_x + 1.5" v=-1.5
          point u="notch_x + 1.5" v="rod_z - 1"
          point u="notch_x - 1.5" v="rod_z - 1"
          point u="notch_x - 1.5" v=3
          point u=0 v=3
        # the return spring: a thin arm that reaches forward and down to rest on the seat
        repeat times=spring
          polygon
            point u=3 v=-3
            point u=16 v=-11.7
            point u=16 v=-13.2
            point u=3 v=-4.5
        circle r="pin + gap" hole
      `,
    },
  ],
};

/**
 * The "Cam and follower" example: an egg-shaped plate cam on an axle, and a
 * follower that slides up and down in a guide and rides on the cam. The edge
 * of the cam is a polygon whose points come from a repeat, one for each few
 * degrees, with the radius growing and shrinking once round. The cam, the
 * follower and the frame (base, wall, axle and guide) are three separate bodies.
 * `turn` turns the cam, and the follower's height is the radius of the cam
 * under it, plus the gap.
 */
export const camAndFollower: ExampleSpec = {
  id: "cam-and-follower",
  name: "Cam and follower",
  description: "An egg-shaped cam on an axle pushes a follower up and down. A repeat makes the points of the cam's edge; turn poses both.",
  explain: [
    { say: "A cam is a wheel that is not round. As it turns, it pushes a part called the follower up and down. Car engines use cams to open and close their valves." },
    { say: "smallest is the cam's radius at its lowest, and rise is how much bigger it gets at its highest. So the follower goes up and down by rise.", point: "field:rise.value" },
    { say: "This repeat makes the edge of the cam. It makes steps points, one at each few degrees round the circle.", point: "field:repeatPoint#1.counter" },
    { say: "For each point, the radius is worked out from the angle. It makes an egg shape, longest at 0 degrees and shortest at 180 degrees.", point: "field:radius.value" },
    { say: "turn is how far the cam has turned. The cam rotates by that angle.", point: "field:turn.value" },
    { say: "The follower's foot stays on the edge of the cam. foot works out how high that is for this turn. It is the cam's radius at the top, plus gap.", point: "field:foot.value" },
    { say: "The follower is a rod with a pointed foot. A knob on its top keeps it from falling out of the guide.", point: "group:follower" },
    { say: "The guide is a block with a slot in it, a little wider than the rod. The rod can only slide up and down.", point: "group:guide" },
    { say: "The frame is the base, the wall behind the cam, the axle, and the guide. The cam, the follower and the frame are three separate shapes.", point: "group:frame" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    set name=smallest value=14
    set name=rise value=8
    set name=thick value=6
    set name=gap value=0.4
    set name=axle value=3
    set name=steps value=90
    # how far the cam has turned, in degrees: the follower rises and falls once in a turn
    set name=turn value=0
    # -- measurements --
    set name=biggest value="smallest + rise"
    # the follower is a rod this wide, with a pointed foot
    set name=rod value=4
    set name=wall value=4
    set name=slab value=4
    # the guide is above the cam, and the follower's knob is above that
    set name=guideBottom value="biggest + gap + 2"
    set name=guideHeight value=8
    set name=reach value=19
    # everything is drawn with the axle along z and the follower going up along y,
    # and then each part is stood up: turned a quarter turn about x and put on the ground
    set name=ground value="biggest + gap + slab"
    # the follower's foot is at the radius of the cam that is under it (the cam
    # edge at 90 - turn degrees round), a gap above it
    set name=foot value="smallest + rise * (1 + sin(turn)) / 2 + gap"
    set name=footHeight value="rod / 2 * tan(60)"
    set name=side value="2 * biggest + 16"
    set name=roomZ value="wall + gap * 2 + thick + 1.5 + 6"
      `,
    },
    {
      name: BUILD,
      text: `
    transform rx=90 z=ground
      union name=frame
        box w=side d=slab h=roomZ z="0 - wall" y="0 - biggest - gap - slab / 2"
        # the wall behind the cam, up to the top of the guide
        box w=side d="biggest + gap + slab + guideBottom + guideHeight" h=wall z="0 - wall" y="(guideBottom + guideHeight - biggest - gap - slab) / 2"
        # the axle, with a head in front of the cam
        cylinder r=axle z="1 - wall" h="wall - 1 + gap * 2 + thick + 1.5"
        cylinder r="axle + 2.5" h=1.5 z="gap * 2 + thick"
        # the guide has a slot a gap wider than the follower all round
        subtract name=guide
          box w="rod + 10" d=guideHeight h="wall + thick + gap * 2 + 3" z="0 - wall" y="guideBottom + guideHeight / 2"
          box w="rod + gap * 2" d="guideHeight + 2" h="thick + gap * 2" y="guideBottom + guideHeight / 2"
    transform rx=90 z=ground
      transform rz=turn
        extrude name=cam height=thick offset=gap
          polygon
            repeat times=steps counter=i
              # the edge is longest at 0 degrees and shortest at 180: the radius
              # goes up and down once round
              set name=angle value="i * 360 / steps"
              set name=radius value="smallest + rise * (1 + cos(angle)) / 2"
              point u="radius * cos(angle)" v="radius * sin(angle)"
          circle r="axle + gap" hole
    transform rx=90 z=ground
      union name=follower
        extrude height=thick offset=gap
          polygon
            point u="0 - rod / 2" v="foot + footHeight"
            point u="rod / 2" v="foot + footHeight"
            point u=0 v=foot
        box w=rod d="reach - footHeight + 1" h=thick z=gap y="foot + footHeight - 1 + (reach - footHeight + 1) / 2"
        # the knob on top keeps the follower from falling out of the guide
        box w="rod + 8" d=3 h=thick z=gap y="foot + reach + 1.5"
      `,
    },
  ],
};

/**
 * The "Bolt and nut" example: a bolt and a nut that is printed screwed on to
 * it, with a clearance all round the thread, so that it turns freely once
 * printed. The thread is made without any spiral blocks: a shape with two lobes
 * is extruded with a twist, so that the lobes spiral up the bolt as a
 * double-start thread. The nut's hole is the same two-lobe shape, a gap bigger,
 * twisted the same way at the same height. `turn` screws the nut: it turns and
 * rises together, by the lead of the thread for each full turn.
 */
export const boltAndNut: ExampleSpec = {
  id: "bolt-and-nut",
  name: "Bolt and nut",
  description: "A bolt and nut with a gap in the thread, made by extruding a two-lobed shape with a twist. Turn screws the nut along the bolt.",
  explain: [
    { say: "A bolt has a spiral ridge, called a thread, round it. A nut has a matching spiral in its hole. Turning the nut makes it climb along the bolt. This nut is printed on the bolt and can still turn." },
    { say: "pitch is how far it is from one ridge to the next, along the bolt. depth is how tall the ridges are.", point: "field:pitch.value" },
    { say: "The thread has no spiral block. Instead, a shape with two bumps is stretched up while it is twisted. The bumps wind up the bolt and look like a thread.", point: "field:steps.value" },
    { say: "This repeat makes the shape with two bumps. For each angle round, the radius goes up and down twice in one turn, because of the 2 in 2 times angle.", point: "field:repeatPoint#2.counter" },
    { say: "The twist says how much the shape turns while it goes up. Twisting the shape one whole turn lifts it two pitches, so lead is two times pitch.", point: "field:lead.value" },
    { say: "The nut's hole is the same shape, a little bigger by gap, and it is twisted the same way at the same height. So the hole follows the bolt's thread.", point: "field:gap.value" },
    { say: "phase works out how far round the lobes have turned at the bottom of the nut's hole, so the hole matches the bolt there.", point: "field:phase.value" },
    { say: "turn screws the nut on. It turns, and it also rises by one lead for each full turn.", point: "field:turn.value" },
    { say: "The bolt has a six-sided head, so that it can be held with a wrench.", point: "group:bolt" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    set name=core value=4.5
    set name=depth value=1.6
    # the distance along the bolt from one crest to the next
    set name=pitch value=4
    set name=gap value=0.5
    set name=headHeight value=5
    set name=length value=26
    set name=nutHeight value=7
    set name=steps value=72
    # how far the nut has been screwed on, in degrees: it rises one lead for a full turn
    set name=turn value=0
    # a shape with two lobes comes back to itself after half a turn, so a full
    # turn of twist rises two pitches
    set name=lead value="2 * pitch"
    # where the thread starts (a little inside the head), and where the nut starts
    set name=start value="headHeight - 0.5"
    set name=nutStart value="headHeight + 2"
    # how far the lobes have turned at the bottom of the nut's hole, which begins 1 below it
    set name=phase value="360 * (nutStart - 1 - start) / lead"
      `,
    },
    {
      name: BUILD,
      text: `
    union name=bolt
      extrude height=headHeight
        polygon
          repeat times=6 counter=i
            # the head is a hexagon
            point u="9 * cos(i * 60)" v="9 * sin(i * 60)"
      extrude offset=start height=length twist="360 * length / lead"
        polygon
          repeat times=steps counter=i
            # the radius grows and shrinks twice in a turn: that is the thread
            set name=angle value="i * 360 / steps"
            set name=radius value="core + depth * (1 + cos(2 * angle)) / 2"
            point u="radius * cos(angle)" v="radius * sin(angle)"
    transform rz=turn z="turn / 360 * lead"
      subtract name=nut
        extrude offset=nutStart height=nutHeight
          polygon
            repeat times=6 counter=i
              point u="9 * cos(i * 60)" v="9 * sin(i * 60)"
        # the hole is the bolt's shape, a gap bigger, turned to match the bolt at
        # the height where it starts, and a little taller than the nut
        extrude offset="nutStart - 1" height="nutHeight + 2" twist="360 * (nutHeight + 2) / lead"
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
 * The "Ball bearing" example: a bearing that prints in one go, in place. The
 * inner ring and the outer ring each have a round groove, and a ring of balls
 * sits in the two grooves, a gap away from them all round. The two rings and
 * the balls are all separate bodies, so the rings turn once the balls have been
 * freed. `balls` says how many balls there are, and `turn` turns the inner
 * ring (the balls go round at half that, as they do in a real bearing).
 */
export const ballBearing: ExampleSpec = {
  id: "ball-bearing",
  name: "Ball bearing",
  description: "Inner ring, outer ring and a ring of balls, all separate with a gap so that it prints in place. Change balls; turn spins it.",
  explain: [
    { say: "A bearing lets one part spin inside another without much rubbing. Small balls roll between two rings, so nothing has to slide. You find bearings in skateboard wheels and bike hubs. This one is printed in one go, with the balls already inside." },
    { say: "balls is how many balls there are. Try changing it.", point: "field:balls.value" },
    { say: "The inner ring has a round groove cut in its outside. The outer ring has a matching groove in its inside. The balls sit in the two grooves.", point: "group:inner ring" },
    { say: "The groove is a ball's radius and a gap wide, centered on a circle half way between the rings. That circle is track.", point: "field:track.value" },
    { say: "The groove is made by revolve, which spins a small circle once round the middle to cut a ring shaped channel.", point: "block:revolve#1" },
    { say: "The outer ring has the same groove.", point: "group:outer ring" },
    { say: "This repeat puts the balls evenly round the track. Counter i gives each one its place, and 360 divided by balls is the angle between them.", point: "field:repeat#1.counter" },
    { say: "gap is the small free space round every ball. It lets the rings turn once the balls are loose.", point: "field:gap.value" },
    { say: "turn spins the inner ring. The balls move at half that speed, just like in a real bearing.", point: "field:turn.value" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    set name=balls value=8
    set name=ball value=2.6
    set name=gap value=0.4
    set name=bore value=4
    set name=thick value=8
    # how far the inner ring has turned, in degrees
    set name=turn value=0
    # the rings: the inner ring is from bore to inner, the outer ring from outer to
    # rim; the balls go round on a circle half way between the two
    set name=inner value=9
    set name=outer value=13
    set name=rim value=18
    set name=track value="(inner + outer) / 2"
    # each groove is a ball's radius and a gap wide, centered on the balls
    set name=groove value="ball + gap"
      `,
    },
    {
      name: BUILD,
      text: `
    transform rz=turn
      subtract name="inner ring"
        extrude height=thick
          circle r=inner
          circle r=bore hole
        revolve angle=360
          circle u=track v="thick / 2" r=groove
        # a notch, to see the ring turn
        box w=3 d=2 h=2 x="(bore + inner) / 2" z="thick - 1.5"
    subtract name="outer ring"
      extrude height=thick
        circle r=rim
        circle r=outer hole
      revolve angle=360
        circle u=track v="thick / 2" r=groove
    union name=balls
      repeat times=balls counter=i
        # the balls go round at half the speed of the inner ring
        set name=angle value="i * 360 / balls + turn / 2"
        sphere r=ball x="track * cos(angle)" y="track * sin(angle)" z="thick / 2 - ball"
      `,
    },
  ],
};

/**
 * The "Bayonet lock" example: a lid that locks on to a base with a quarter
 * turn. The base is a post with two pegs; the lid is a cap with two L-shaped
 * slots cut in the inside of its wall. Each slot goes up from the rim (where
 * a peg goes in) and then bends round (where the peg slides a quarter turn
 * and is held under the roof of the slot). `lift` raises the lid and `turn`
 * turns it. The lid goes down at 0 turn and then turns to lock; at a quarter
 * turn it cannot be lifted off, and in between the pegs run into the slots.
 */
export const bayonetLock: ExampleSpec = {
  id: "bayonet-lock",
  name: "Bayonet lock",
  description: "A lid with L-shaped slots and a base with pegs that lock with a quarter turn: lower it with lift, then turn it to 90.",
  explain: [
    { say: "A bayonet lock holds a lid on with a quarter turn. You push the lid down, then twist it. Pegs on the base slide into L-shaped slots in the lid. You may know it from some bulbs and camera lenses." },
    { say: "The base is a post with two pegs sticking out, one on each side.", point: "group:base" },
    { say: "This repeat makes the two pegs. The counter k is 0 for the first peg and 1 for the second, and turns the second half a turn round.", point: "field:repeat#1.counter" },
    { say: "The lid has two L-shaped slots in its inside wall. Each goes straight up from the rim, and then bends round the wall.", point: "group:lid" },
    { say: "The part of the slot that goes straight up is where a peg goes in.", point: "block:box#1" },
    { say: "The part that bends round is a thin slice of a circle. The points of it come from this repeat, one every few degrees, over a quarter turn.", point: "field:repeatPoint#1.counter" },
    { say: "twist is how far round the lid turns to lock. A quarter turn is 90 degrees.", point: "field:twist.value" },
    { say: "lift raises the lid, and turn turns it. To lock it, lower it to 0 with turn at 0. Then turn it up to 90.", point: "field:lift.value" },
    { say: "At a quarter turn the peg is under the roof of the slot, so the lid cannot be pulled off. In between, the pegs run into the slots.", point: "field:turn.value" },
    { say: "gap keeps room around the pegs, so the lid can turn once printed.", point: "field:gap.value" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    set name=post value=10
    set name=gap value=0.4
    set name=wall value=4
    set name=cavity value=18
    set name=roof value=3
    set name=flange value=3
    set name=peg value=1.6
    # how high the pegs are above the bottom edge of the lid when it is locked down
    set name=pegHeight value=8
    # how far round the lid turns to lock, in degrees
    set name=twist value=90
    # how far the lid is lifted (mm), and how far it is turned (degrees): to
    # lock it, lower it to 0 with turn 0, and then turn it
    set name=lift value=0
    set name=turn value=0
    # -- measurements --
    set name=lidInside value="post + gap"
    set name=lidOutside value="lidInside + wall"
    # the slots are cut in 2.5 deep from the inside of the wall
    set name=slotDepth value=2.5
    set name=slotOuter value="lidInside + slotDepth"
    # the lid, when it is down, is a gap above the flange
    set name=lidBottom value="flange + gap"
    set name=pegZ value="lidBottom + pegHeight"
    set name=pegLength value="slotOuter - gap"
    set name=slotHalf value="peg + gap"
    # the angle the slot is wider than the peg's path, so that the peg is a gap from its end
    set name=margin value="slotHalf / lidInside * 180 / pi * 1.1"
    set name=arc value=36
      `,
    },
    {
      name: BUILD,
      text: `
    union name=base
      cylinder r="post + 6" h=flange
      # the post stops a gap below the roof of the lid
      cylinder r=post h="lidBottom + cavity - gap"
      repeat times=2 counter=k
        # a peg points out from the post, on each side
        transform ry=90 rz="180 * k" z=pegZ
          cylinder r=peg h=pegLength
    transform rz=turn z="lidBottom + lift"
      subtract name=lid
        cylinder r=lidOutside h="cavity + roof"
        cylinder r=lidInside z=-1 h="cavity + 1"
        # the slot's way in: straight up from the rim, on each side
        box w="2 * slotOuter" d="2 * slotHalf" z=-1 h="pegHeight + slotHalf + 1"
        repeat times=2 counter=k
          # the slot's way round: from the way in, a quarter turn the way the lid turns
          extrude offset="pegHeight - slotHalf" height="2 * slotHalf"
            polygon
              point u=0 v=0
              repeat times="arc + 1" counter=i
                set name=angle value="180 * k + margin - i * (twist + 2 * margin) / arc"
                point u="slotOuter * cos(angle)" v="slotOuter * sin(angle)"
      `,
    },
  ],
};
