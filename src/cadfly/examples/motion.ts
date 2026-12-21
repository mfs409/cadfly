import { BUILD } from "blockspression/src/language/types";
import type { ExampleSpec } from "./types";

/**
 * Examples of motion: mechanisms that turn a steady push into a different
 * kind of movement, and boxes whose parts slide or swing. Every moving part is
 * a separate body, with `gap` (0.4 mm to begin with) of room at every surface
 * that slides or turns, so that the parts come off the printer free to move.
 * Each has a variable (`crank`, `open`, `lift`, `turn`, `ring1`, `pull`,
 * `slide`) that puts the moving parts in a pose; where a part has to be
 * somewhere that depends on the pose, the example works out where from the
 * lengths, with sqrt, sin and cos, so the parts stay joined at every pose.
 */

/**
 * The "Crank and slider" example: a crank turns on an axle, a connecting rod
 * joins the crank's pin to a slider, and the slider runs in a guide. The
 * slider's place along the guide comes from the law of cosines on the triangle
 * of the axle, the crank's pin and the slider's pin, so the rod is exactly
 * `rod_len` long at every angle. `crank` is the crank's angle in degrees
 * (0 points along the guide). `crank_slider_bar` makes one bar.
 */
export const crankSlider: ExampleSpec = {
  id: "crank-slider",
  name: "Crank and slider",
  description: "A crank, connecting rod and slider in a guide, printed in place. Set crank (degrees) and the slider goes where the rod puts it.",
  explain: [
    { say: "A crank and slider turns a spinning motion into a back and forth motion. This is how a piston pushes the wheels of an old steam train. Here a crank spins, a rod pushes, and a slider moves along a track." },
    { say: "crank is the one control. It is the angle of the crank in degrees. Everything else follows from it.", point: "field:crank.value" },
    { say: "The crank's length and the rod's length are measured from pin to pin. The rod has to be longer than the crank, or the crank could not go all the way around.", point: "field:rod_len.value" },
    { say: "The end of the crank moves on a circle. Its place comes from the crank's length times the cosine and the sine of the angle. Those two are just a way to turn an angle into a spot on the page.", point: "field:bx.value" },
    { say: "The rod has a fixed length, so the slider has to sit exactly one rod away from the crank's end. The slider's place along the track comes from this rule, and it uses a square root to find it.", point: "field:sx.value" },
    { say: "The base holds the floor, two rails that keep the slider in line, and the axle the crank spins on.", point: "group:frame" },
    { say: "The crank is a bar with a pin on its end. It has a hole for the axle, a little bigger than the axle so that it can spin.", point: "group:crank" },
    { say: "The rod is a second bar. It has a hole at each end, one for the crank's pin and one for the slider's pin.", point: "group:rod" },
    { say: "The slider is a block with a pin. It sits between the two rails. The gap around every part is what lets them move after printing.", point: "group:slider" },
    { say: "Both bars are drawn by one script, which makes a flat bar with a round end at each point.", point: "script:crank_slider_bar" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        # The crank's length and the rod's length, both from pin to pin. The rod
        # must be longer than the crank, or the crank could not turn all the way
        # round.
        set name=crank_len value=15
        set name=rod_len value=45
        # The pins have radius pin, and every hole is gap bigger. A bar's ends have
        # radius end, the crank, rod and slider are thick thick, and a pin head
        # is head thick.
        set name=pin value=2.5
        set name=gap value=0.4
        set name=end value=6
        set name=thick value=4
        set name=head value=1
        set name=base_t value=3
        set name=slider_l value=16
        set name=slider_w value=10
        set name=rail value=4
        # The crank's angle in degrees. 0 points along the guide, away from the
        # axle.
        set name=crank value=0
        # Layers, from the ground up: the base, then the crank and the slider side
        # by side, then the rod above them, then the heads of the pins. Each is a
        # gap above the one before. The top of the crank has a round recess that
        # the head of the axle sits in, so that the rod can pass over the axle.
        set name=low value="base_t + gap"
        set name=mid value="low + thick"
        set name=rod_low value="mid + gap"
        set name=cap value="rod_low + thick + gap"
        set name=recess value="head + 2 * gap"
        # The crank's pin is at B. The slider's pin is on the axis of the guide,
        # at a distance s from the axle. In the triangle of the axle, B and the
        # slider's pin, the sides are crank_len, rod_len and s, and the angle
        # between crank_len and s is the crank's angle, so by the law of cosines
        # rod_len^2 = crank_len^2 + s^2 - 2 * crank_len * s * cos(crank). The
        # side that is longer than the crank is s = crank_len * cos(crank) +
        # sqrt(rod_len^2 - (crank_len * sin(crank))^2).
        set name=bx value="crank_len * cos(crank)"
        set name=by value="crank_len * sin(crank)"
        set name=sx value="bx + sqrt(rod_len * rod_len - by * by)"
        set name=x_end value="crank_len + rod_len + slider_l / 2 + 6"
        set name=rail_start value="crank_len + end + 2"
      `,
    },
    {
      name: BUILD,
      text: `
        # Print it as it is drawn, flat. The crank and slider are a gap above the
        # floor, the rod a gap above them, and the pin heads a gap above the rod.
        union name=frame
          # the floor, with the guide's two rails (as high as the slider) and the
          # axle that the crank turns on
          box w="x_end + crank_len + end + 3" d="2 * (crank_len + end + 3)" h=base_t x="(x_end - crank_len - end - 3) / 2"
          box name="rail 1" w="x_end - 2 - rail_start" d=rail h=mid x="(x_end - 2 + rail_start) / 2" y="slider_w / 2 + gap + rail / 2"
          box name="rail 2" w="x_end - 2 - rail_start" d=rail h=mid x="(x_end - 2 + rail_start) / 2" y="-(slider_w / 2 + gap + rail / 2)"
          cylinder name=axle r=pin h="mid - recess + gap + head - base_t + 0.5" z="base_t - 0.5"
          cylinder name="axle head" r="pin + 1.5" h=head z="mid - recess + gap"
        subtract name=crank
          union
            use name=crank_slider_bar values="0, 0, bx, by, end, low, thick"
            cylinder name="crank pin" r=pin h="cap + head - low" x=bx y=by z=low
            cylinder name="crank pin head" r="pin + 1.5" h=head x=bx y=by z=cap
          cylinder name=hole r="pin + gap" h="thick + 2" z="low - 1"
          cylinder name=recess r="pin + 1.5 + gap" h="recess + 1" z="mid - recess"
        subtract name=rod
          use name=crank_slider_bar values="bx, by, sx, 0, end, rod_low, thick"
          cylinder name="hole at crank" r="pin + gap" h="thick + 2" x=bx y=by z="rod_low - 1"
          cylinder name="hole at slider" r="pin + gap" h="thick + 2" x=sx z="rod_low - 1"
        union name=slider
          box name=block w=slider_l d=slider_w h=thick x=sx z=low
          cylinder name="slider pin" r=pin h="cap + head - low" x=sx z=low
          cylinder name="slider pin head" r="pin + 1.5" h=head x=sx z=cap
      `,
    },
    {
      name: "crank_slider_bar",
      inputs: "x1, y1, x2, y2, end, z, thick",
      text: `
        # A bar from the point x1, y1 to the point x2, y2, with a round end of
        # radius end at each, thick thick, its bottom at height z. The corners
        # are a distance end to either side of each end, square to the bar.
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
 * The "Scotch yoke" example: a crank turns on an axle, and a pin on the crank
 * rides in an up and down slot of a yoke. The slot lets the pin move across it
 * freely while pushing the yoke along, so the yoke goes to and fro by exactly
 * the crank's length times the cosine of its angle. The yoke lies over the
 * crank, and two guide pins of the base run in two short slots in its tail, so
 * that it can only slide, and cannot turn. `crank` is the crank's angle in
 * degrees.
 */
export const scotchYoke: ExampleSpec = {
  id: "scotch-yoke",
  name: "Scotch yoke",
  description: "A crank pin rides in the slot of a yoke, which slides to and fro by the crank's length times cos(crank). Set crank (degrees).",
  explain: [
    { say: "A Scotch yoke turns spinning into back and forth motion. A pin on a crank rides in an up and down slot, and the slot pushes the yoke sideways. Some old engines and pumps use one." },
    { say: "crank is the angle of the crank in degrees. It is the one control.", point: "field:crank.value" },
    { say: "crank_len is how far the pin is from the middle of the axle. It also decides how far the yoke travels.", point: "field:crank_len.value" },
    { say: "The pin goes around in a circle. Its place comes from the cosine and sine of the angle. The sideways part is bx.", point: "field:bx.value" },
    { say: "The yoke is a flat plate with a tall slot. The pin slides up and down in the slot, but pushes the plate sideways. So the plate moves exactly as far as bx.", point: "block:yoke" },
    { say: "The yoke is moved along by exactly bx. The up and down part of the pin's motion does not move it at all.", point: "block:transform#1" },
    { say: "Two guide pins on the base go through two short slots in the yoke. They let it slide but stop it from turning.", point: "block:guide pin 1" },
    { say: "The crank is a bar with a round end at each side, a hole for the axle and a pin that goes up into the slot.", point: "block:crank pin" },
    { say: "The yoke is a little higher than the crank, and the crank a little higher than the base. The gaps let each part move freely.", point: "field:yoke_low.value" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        # The crank's length is how far the pin is from the axle. The axle, the
        # pin and the guide pins have radius axle, pin and guide, every hole or
        # slot is gap wider than what goes in it, and the yoke's walls are wall
        # thick.
        set name=crank_len value=12
        set name=axle value=3
        set name=pin value=3
        set name=guide value=2
        set name=gap value=0.4
        set name=wall value=5
        set name=thick value=4
        set name=end value=6
        set name=head value=1
        set name=base_t value=3
        # Where the guide pins are: how far along from the axle, and how far to
        # each side of the line of travel.
        set name=guide_x value=26
        set name=guide_y value=7
        # The crank's angle in degrees (0 has the pin furthest from the yoke's tail).
        set name=crank value=0
        # Layers from the ground up: the crank, a gap above the ground (with a round
        # recess in its top for the head of the axle), and the yoke a gap above the
        # crank, with the heads of the guide pins a gap above that.
        set name=low value="base_t + gap"
        set name=mid value="low + thick"
        set name=yoke_low value="mid + gap"
        set name=yoke_top value="yoke_low + thick"
        set name=recess value="head + 2 * gap"
        # The pin is at bx, by. The yoke's slot runs up and down, so the yoke only
        # follows the pin's x: the slot's middle is at x = bx.
        set name=bx value="crank_len * cos(crank)"
        set name=by value="crank_len * sin(crank)"
        # The yoke is drawn with the middle of its up and down slot at 0, and
        # reaches from left to right. The slot is as long as the pin goes, plus a
        # gap at each end, and each guide slot is as long as the yoke moves, plus
        # the guide pin's width and a gap.
        set name=left value="-(pin + gap + wall)"
        set name=right value="guide_x + crank_len + guide + gap + wall"
        set name=half_h value="crank_len + pin + gap + wall"
      `,
    },
    {
      name: BUILD,
      text: `
        # Print it as it is drawn, flat. The crank's pin is as long as the yoke is
        # thick, and the yoke floats a gap above the crank.
        union name=frame
          box w="right - left + 2 * crank_len + 6" d="2 * half_h + 6" h=base_t x="(left + right) / 2" y=0
          cylinder name=axle r=axle h="mid - recess + gap + head - base_t + 0.5" z="base_t - 0.5"
          cylinder name="axle head" r="axle + 1.5" h=head z="mid - recess + gap"
          cylinder name="guide pin 1" r=guide h="yoke_top + gap + head - base_t + 0.5" x=guide_x y=guide_y z="base_t - 0.5"
          cylinder name="guide head 1" r="guide + 1.5" h=head x=guide_x y=guide_y z="yoke_top + gap"
          cylinder name="guide pin 2" r=guide h="yoke_top + gap + head - base_t + 0.5" x=guide_x y="-guide_y" z="base_t - 0.5"
          cylinder name="guide head 2" r="guide + 1.5" h=head x=guide_x y="-guide_y" z="yoke_top + gap"
        subtract name=crank
          union
            extrude name=arm height=thick offset=low
              polygon
                point u="-by / crank_len * end" v="bx / crank_len * end"
                point u="bx - by / crank_len * end" v="by + bx / crank_len * end"
                point u="bx + by / crank_len * end" v="by - bx / crank_len * end"
                point u="by / crank_len * end" v="-bx / crank_len * end"
              circle r=end
              circle u=bx v=by r=end
            cylinder name="crank pin" r=pin h="yoke_top - low" x=bx y=by z=low
          cylinder name=hole r="axle + gap" h="thick + 2" z="low - 1"
          cylinder name=recess r="axle + 1.5 + gap" h="recess + 1" z="mid - recess"
        # the yoke's middle follows the pin
        transform x=bx
          extrude name=yoke offset=yoke_low height=thick
            rectangle u="(left + right) / 2" w="right - left" h="2 * half_h" corner=3
            rectangle w="2 * (pin + gap)" h="2 * (crank_len + pin + gap)" corner="pin + gap" hole
            rectangle u=guide_x v=guide_y w="2 * (crank_len + guide + gap)" h="2 * (guide + gap)" corner="guide + gap" hole
            rectangle u=guide_x v="-guide_y" w="2 * (crank_len + guide + gap)" h="2 * (guide + gap)" corner="guide + gap" hole
      `,
    },
  ],
};

/**
 * The "Pantograph" example: two scissor cells side by side, a lazy-tongs. Four
 * bars of the same length cross in pairs, and the bars of one cell are joined
 * to those of the next at the ends. The bars lie in two layers, and every pin
 * belongs to a bar of the lower layer, goes through a hole of a bar of the
 * upper layer, and has a head. `open` is the angle of each bar to the line the
 * cells lie along, in degrees (from about 15 to 75): a small angle is a long
 * thin frame and a big angle a short fat one. The cells are 2 * half *
 * cos(open) wide each, and the pins are 2 * half * sin(open) apart across.
 * `pantograph_bar` makes one bar.
 */
export const pantograph: ExampleSpec = {
  id: "pantograph",
  name: "Pantograph",
  description: "Four bars in two crossing cells, joined by seven pins, printed in place. Set open (degrees) and the whole frame stretches.",
  explain: [
    { say: "A pantograph is a frame of crossing bars that stretches and squeezes, like a folding gate. People use them to copy drawings, or to hold a lamp on the end of an arm." },
    { say: "open is the angle of each bar to the long direction of the frame. A small angle makes a long, thin frame, and a big angle makes a short, fat one.", point: "field:open.value" },
    { say: "half is half the length of a bar, from pin to pin. All four bars are the same length.", point: "field:half.value" },
    { say: "w is how wide one cell is, and h is how far the pins are apart across. Both come from the cosine and sine of the angle.", point: "field:w.value" },
    { say: "Each bar is made by one script that draws a flat bar with a round end at each point. The build calls it four times, once for each bar.", point: "block:use#1" },
    { say: "Two bars cross in the middle and make an X. A pin goes through the middle of the X, so the two bars turn about each other.", point: "group:bar 1" },
    { say: "The second bar has holes a little bigger than the pins. That gap is what lets the parts turn after printing.", point: "group:bar 2" },
    { say: "The third and fourth bars are a second X beside the first. They share a joint pin with the first X, so the two cells move together.", point: "group:bar 3" },
    { say: "The bars are in two layers. low_b is how high the upper layer floats above the lower one.", point: "field:low_b.value" },
    { say: "The bar script is here. It finds the direction of the bar and then steps sideways from each end to make the corners.", point: "script:pantograph_bar" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        # Each bar is 2 * half long from pin to pin, with a pin in the middle.
        # The bars of a cell cross at their middles. The angle of a bar to the
        # line of the cells is open.
        set name=half value=22
        set name=pin value=2
        set name=gap value=0.4
        set name=thick value=3.5
        set name=end value=5
        set name=head value=1.2
        set name=open value=45
        # How wide a cell is, and how far apart its pins are across.
        set name=w value="2 * half * cos(open)"
        set name=h value="half * sin(open)"
        # The lower layer of bars (1 and 3) lies on the ground, and the upper
        # layer (2 and 4) is a gap above it. The pins reach through the upper
        # layer and have heads a gap above it.
        set name=low_b value="thick + gap"
        set name=cap value="low_b + thick + gap"
      `,
    },
    {
      name: BUILD,
      text: `
        # Print it as it is drawn, flat, with the bars of the upper layer floating
        # a gap above the lower ones.
        union name="bar 1"
          use name=pantograph_bar values="0, -h, w, h, end, 0, thick"
          cylinder name="middle pin" r=pin h="cap + head - thick / 2" x="w / 2" z="thick / 2"
          cylinder name="middle pin head" r="pin + 1.5" h=head x="w / 2" z=cap
          cylinder name="joint pin" r=pin h="cap + head - thick / 2" x=w y=h z="thick / 2"
          cylinder name="joint pin head" r="pin + 1.5" h=head x=w y=h z=cap
        subtract name="bar 2"
          use name=pantograph_bar values="0, h, w, -h, end, low_b, thick"
          cylinder name="hole at middle" r="pin + gap" h="thick + 2" x="w / 2" z="low_b - 1"
          cylinder name="hole at joint" r="pin + gap" h="thick + 2" x=w y="-h" z="low_b - 1"
        union name="bar 3"
          use name=pantograph_bar values="w, -h, 2 * w, h, end, 0, thick"
          cylinder name="middle pin" r=pin h="cap + head - thick / 2" x="3 * w / 2" z="thick / 2"
          cylinder name="middle pin head" r="pin + 1.5" h=head x="3 * w / 2" z=cap
          cylinder name="joint pin" r=pin h="cap + head - thick / 2" x=w y="-h" z="thick / 2"
          cylinder name="joint pin head" r="pin + 1.5" h=head x=w y="-h" z=cap
        subtract name="bar 4"
          use name=pantograph_bar values="w, h, 2 * w, -h, end, low_b, thick"
          cylinder name="hole at middle" r="pin + gap" h="thick + 2" x="3 * w / 2" z="low_b - 1"
          cylinder name="hole at joint" r="pin + gap" h="thick + 2" x=w y=h z="low_b - 1"
      `,
    },
    {
      name: "pantograph_bar",
      inputs: "x1, y1, x2, y2, end, z, thick",
      text: `
        # A bar from the point x1, y1 to the point x2, y2, with a round end of
        # radius end at each, thick thick, its bottom at height z.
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
 * The "Scissor lift" example: a platform that goes up and down on two stacked
 * X-shaped pairs of bars. The bars lie in a vertical plane. The lower pair
 * is pinned to a post of the base at its left foot and rests on the base's
 * floor with its right foot; the upper pair is pinned to a lug of the platform
 * at its right end and carries the platform on its left end, which slides
 * under the platform. `lift` is the angle of the bars to the horizontal in
 * degrees (from about 20 to 70): the platform is 4 * half * sin(lift) above
 * the feet. `lift_bar` makes one bar.
 */
export const scissorLift: ExampleSpec = {
  id: "scissor-lift",
  name: "Scissor lift",
  description: "A platform on two stacked X-shaped pairs of bars, joined by pins and printed in place. Set lift (degrees) to raise or lower it.",
  explain: [
    { say: "A scissor lift raises a platform by squeezing X-shaped pairs of bars. Car jacks and the lifts that raise workers use the same idea. Here the platform goes up and down as the angle changes." },
    { say: "lift is the angle of the bars to the flat ground, in degrees. A big angle raises the platform higher.", point: "field:lift.value" },
    { say: "half is half the length of a bar. The height of each X comes from half and the sine of the angle, and its width from half and the cosine.", point: "field:h.value" },
    { say: "The base has a floor and a post. The lower bars are pinned to the post at one foot, and rest on the floor with the other foot, so that foot can slide.", point: "group:base" },
    { say: "There are two Xs stacked on top of each other. Each bar has a pin in the middle that goes through the bar crossing it, and a pin at the end that joins it to the next X.", point: "group:bar 1" },
    { say: "The second bar of each X has holes a little bigger than the pins, so the bars can turn on each other.", point: "group:bar 2" },
    { say: "The platform sits on the top. It has a lug with a pin that holds one of the top bars. The other end of the top bars slides under the plate.", point: "group:platform" },
    { say: "The whole lift is turned to stand up, and moved up by lift_z so that it rests on the floor of the base.", point: "field:lift_z.value" },
    { say: "The bars lie in layers. These variables say how high each layer is, with a gap between so that the layers do not stick together.", point: "field:a_low.value" },
    { say: "One script draws every bar. It makes a flat bar with a round end at each point.", point: "script:lift_bar" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        # Each bar is 2 * half long from pin to pin. The angle of the bars to the
        # horizontal is lift, so the platform is 4 * half * sin(lift) above the
        # feet.
        set name=half value=22
        set name=pin value=2.5
        set name=gap value=0.4
        set name=thick value=4
        set name=post_t value=4
        set name=end value=6
        set name=head value=1.2
        set name=floor_t value=4
        # The lowest angle the lift is meant to go to: the floor is long enough
        # for the feet at that angle.
        set name=lowest value=20
        set name=lift value=45
        # w is how far apart the ends of a bar are across, and h is half how far
        # they are apart up.
        set name=w value="2 * half * cos(lift)"
        set name=h value="half * sin(lift)"
        set name=w_max value="2 * half * cos(lowest)"
        # The bars are drawn standing in the x and y plane, with the lift's
        # height up y and the layers going back in z (the whole is turned
        # upright at the end). The layers are: the post and lug (z from 0), then
        # the lower bars a gap behind, then the upper bars a gap behind those. The
        # pins from the post and lug go through the lower bars and have heads; the
        # pins of the lower bars go through the upper bars.
        set name=a_low value="post_t + gap"
        set name=a_top value="a_low + thick"
        set name=b_low value="a_top + gap"
        set name=b_top value="b_low + thick"
        set name=cap_a value="a_top + gap"
        set name=cap value="b_top + gap"
        set name=depth value="b_top + post_t"
        set name=floor_top value="-end - gap"
        # how far up the whole is lifted when it is turned upright, so that the
        # bottom of the floor is on the ground
        set name=lift_z value="end + gap + floor_t"
      `,
    },
    {
      name: BUILD,
      text: `
        transform rx=90 z=lift_z
          union name=base
            box name=floor w="w_max + 24" d=floor_t h=depth x="w_max / 2" y="floor_top - floor_t / 2"
            box name=post w="2 * end" d="end + gap + 0.5" h=post_t y="(floor_top - 0.5) / 2"
            cylinder name="post top" r=end h=post_t
            cylinder name="post pin" r=pin h="cap_a + head - post_t + 0.5" z="post_t - 0.5"
            cylinder name="post pin head" r="pin + 1.5" h=head z=cap_a
        transform rx=90 z=lift_z
          subtract name="bar 1"
            union
              use name=lift_bar values="0, 0, w, 2 * h, end, a_low, thick"
              cylinder name="middle pin" r=pin h="cap + head - a_low - thick / 2" x="w / 2" y=h z="a_low + thick / 2"
              cylinder name="middle pin head" r="pin + 1.5" h=head x="w / 2" y=h z=cap
              cylinder name="joint pin" r=pin h="cap + head - a_low - thick / 2" x=w y="2 * h" z="a_low + thick / 2"
              cylinder name="joint pin head" r="pin + 1.5" h=head x=w y="2 * h" z=cap
            cylinder name="hole at post" r="pin + gap" h="thick + 2" z="a_low - 1"
        transform rx=90 z=lift_z
          subtract name="bar 2"
            use name=lift_bar values="w, 0, 0, 2 * h, end, b_low, thick"
            cylinder name="hole at middle" r="pin + gap" h="thick + 2" x="w / 2" y=h z="b_low - 1"
            cylinder name="hole at joint" r="pin + gap" h="thick + 2" y="2 * h" z="b_low - 1"
        transform rx=90 z=lift_z
          subtract name="bar 3"
            union
              use name=lift_bar values="0, 2 * h, w, 4 * h, end, a_low, thick"
              cylinder name="middle pin" r=pin h="cap + head - a_low - thick / 2" x="w / 2" y="3 * h" z="a_low + thick / 2"
              cylinder name="middle pin head" r="pin + 1.5" h=head x="w / 2" y="3 * h" z=cap
              cylinder name="joint pin" r=pin h="cap + head - a_low - thick / 2" y="2 * h" z="a_low + thick / 2"
              cylinder name="joint pin head" r="pin + 1.5" h=head y="2 * h" z=cap
            cylinder name="hole at lug" r="pin + gap" h="thick + 2" x=w y="4 * h" z="a_low - 1"
        transform rx=90 z=lift_z
          subtract name="bar 4"
            use name=lift_bar values="w, 2 * h, 0, 4 * h, end, b_low, thick"
            cylinder name="hole at middle" r="pin + gap" h="thick + 2" x="w / 2" y="3 * h" z="b_low - 1"
            cylinder name="hole at joint" r="pin + gap" h="thick + 2" x=w y="2 * h" z="b_low - 1"
        transform rx=90 z=lift_z
          union name=platform
            box name=plate w="w_max + 24" d=3 h=depth x="w_max / 2" y="4 * h + end + gap + 1.5"
            box name=lug w="2 * end" d="end + gap + 0.5" h=post_t x=w y="4 * h + (end + gap + 0.5) / 2"
            cylinder name="lug end" r=end h=post_t x=w y="4 * h"
            cylinder name="lug pin" r=pin h="cap_a + head - post_t + 0.5" x=w y="4 * h" z="post_t - 0.5"
            cylinder name="lug pin head" r="pin + 1.5" h=head x=w y="4 * h" z=cap_a
      `,
    },
    {
      name: "lift_bar",
      inputs: "x1, y1, x2, y2, end, z, thick",
      text: `
        # A bar from the point x1, y1 to the point x2, y2, with a round end of
        # radius end at each, thick thick, its back at depth z.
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
 * The "Lead screw" example: a threaded rod that turns in two bearing blocks,
 * and a nut that cannot turn (it runs between two rails) so it travels along
 * the rod instead. The thread is made without any spiral blocks: a shape with
 * two lobes is extruded with a twist, which makes a two-start thread whose
 * lead (`lead`, the distance the nut travels for one turn of the rod) is
 * twice the distance between neighboring crests. The nut's hole is the same
 * shape a gap bigger, twisted the same way. `turn` is the rod's angle in
 * degrees: the nut is at `lead * turn / 360` along the rod. The rod has a
 * collar at each end that holds it in its bearings.
 */
export const leadScrew: ExampleSpec = {
  id: "lead-screw",
  name: "Lead screw",
  description: "A threaded rod turns in two bearings, and a nut held between rails travels along it. Set turn (degrees): the nut moves lead per turn.",
  explain: [
    { say: "A lead screw turns a spinning rod into a straight push. The thread is like a spiral staircase, and a nut on it moves along as the rod turns. 3D printers use them to move their parts." },
    { say: "turn is how far the rod has turned, in degrees. The nut moves along as it changes.", point: "field:turn.value" },
    { say: "lead is how far the nut travels for one full turn of the rod. A bigger lead makes it go faster but with less pushing power.", point: "field:lead.value" },
    { say: "The thread is a round shape with bumps. To draw it, a loop goes around the circle one step at a time. At each step the radius goes up and down with a cosine, and that makes the bumps.", point: "field:radius.value" },
    { say: "steps is how many points make the outline. More points make the thread smoother.", point: "field:steps.value" },
    { say: "The thread shape is stretched along the rod, and twisted as it goes. The twist is what turns bumps into a spiral.", point: "block:thread" },
    { say: "The nut has a hole with the same bumpy outline, a little bigger by gap, and with the same twist. So it fits the thread and can screw along it.", point: "group:nut" },
    { say: "hole_start is where the nut's hole begins. It moves along by lead for each full turn, which keeps the nut matched to the thread at every angle.", point: "field:hole_start.value" },
    { say: "The rod is held by two bearings, which are blocks with round holes that its smooth ends turn in. The collars at the ends stop it from sliding out.", point: "group:base" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        # The thread: a core of radius core with crests depth higher, and a lead
        # of lead (the distance the nut moves for one turn). A thread of two
        # lobes comes back to itself after half a turn, so the crests are half
        # a lead apart.
        set name=core value=4.5
        set name=depth value=1.6
        set name=lead value=8
        set name=gap value=0.4
        set name=steps value=72
        set name=thread_len value=50
        # The journals (the plain ends of the rod, which turn in the bearings)
        # have radius journal, and the collars radius collar and length collar_len.
        set name=journal value=3
        set name=collar value=6
        set name=collar_len value=3
        set name=bearing_w value=8
        # The nut is nut_w square and nut_len long.
        set name=nut_w value=14
        set name=nut_len value=10
        set name=rail value=4
        set name=plate_t value=3
        # The rod's angle in degrees. The nut is at lead * turn / 360 along it.
        set name=turn value=0
        # The rod's axis is at height axis_z; the nut's bottom is a gap above the
        # plate, and the rails are a gap away from the nut's sides.
        set name=axis_z value="plate_t + gap + nut_w / 2"
        # Where the thread starts and ends along the rod (x), where the second
        # bearing is, and where the collars are.
        set name=thread_start value="bearing_w + gap"
        set name=thread_end value="thread_start + thread_len"
        set name=bearing_b value="thread_end + gap"
        set name=collar_b value="bearing_b + bearing_w + gap"
        # The nut's hole starts a lead and a bit before it, and moves along with
        # the turn. Its hole is twisted the opposite way to turn's (a negative
        # twist) so that a turn the positive way brings the nut along +x: the
        # turned thread, at any height, has its lobes at turn plus its twist
        # there, and the nut's hole must have its lobes in the same place, so
        # it is moved until they are, by the lead for each full turn.
        set name=hole_start value="thread_start + lead + lead * turn / 360"
      `,
    },
    {
      name: BUILD,
      text: `
        # Print it as it is drawn. The rod lies on its side a gap above the plate, so
        # the thread needs supports under it that come out through the gap.
        subtract name=base
          union
            box name=plate w="collar_b + collar_len + 24" d="2 * (nut_w / 2 + gap + rail)" h=plate_t x="(collar_b + collar_len) / 2"
            box name="bearing A" w=bearing_w d="2 * (nut_w / 2 + gap + rail)" h="axis_z + nut_w / 2" x="bearing_w / 2"
            box name="bearing B" w=bearing_w d="2 * (nut_w / 2 + gap + rail)" h="axis_z + nut_w / 2" x="bearing_b + bearing_w / 2"
            box name="rail 1" w="bearing_b - bearing_w" d=rail h=axis_z x="(bearing_b + bearing_w) / 2" y="nut_w / 2 + gap + rail / 2"
            box name="rail 2" w="bearing_b - bearing_w" d=rail h=axis_z x="(bearing_b + bearing_w) / 2" y="-(nut_w / 2 + gap + rail / 2)"
          # the hole through both bearings that the rod's journals turn in
          transform ry=90 z=axis_z
            cylinder name="bearing hole" r="journal + gap" h="collar_b + 1" z="-1"
        transform ry=90 z=axis_z
          transform rz=turn
            union name=rod
              cylinder name="left collar" r=collar h=collar_len z="-gap - collar_len"
              cylinder name="left journal" r=journal h="thread_start + collar_len + gap + 0.5" z="-gap - collar_len"
              extrude name=thread offset=thread_start height=thread_len twist="-360 * thread_len / lead"
                polygon
                  repeat times=steps counter=i
                    set name=angle value="i * 360 / steps"
                    set name=radius value="core + depth * (1 + cos(2 * angle)) / 2"
                    point u="radius * cos(angle)" v="radius * sin(angle)"
              cylinder name="right journal" r=journal h="collar_b + collar_len - thread_end + 0.5" z="thread_end - 0.5"
              cylinder name="right collar" r=collar h=collar_len z=collar_b
        transform ry=90 z=axis_z
          subtract name=nut
            box w=nut_w d=nut_w h=nut_len z="hole_start + 1"
            extrude offset=hole_start height="nut_len + 2" twist="-360 * (nut_len + 2) / lead"
              polygon
                repeat times=steps counter=i
                  set name=angle value="i * 360 / steps"
                  set name=radius value="core + gap + depth * (1 + cos(2 * angle)) / 2"
                  point u="radius * cos(angle)" v="radius * sin(angle)"
      `,
    },
  ],
};

/**
 * The "Gimbal" example: three flat rings, one inside the next, printed in
 * place. The middle ring turns inside the outer one on two pins along x, and
 * the inner ring turns inside the middle one on two pins along y, so the inner
 * ring can point in any direction the two turns allow. Every pin goes into a
 * blind hole with `gap` of room all round and at its tip, and the rings are
 * `ring_gap` apart. `ring1` turns the middle ring about the x pins (degrees)
 * and `ring2` turns the inner ring about its own pins, which turn with the
 * middle ring.
 */
export const gimbal: ExampleSpec = {
  id: "gimbal",
  name: "Gimbal",
  description: "Three nested rings on pins, printed in place with 0.4 mm gaps. Set ring1 and ring2 (degrees) to tilt the middle and inner rings.",
  explain: [
    { say: "A gimbal is a set of rings, one inside the next, that each turn on their own pins. It keeps an object level even when the outside tilts. Compasses, cameras and spacecraft use them." },
    { say: "ring1 tilts the middle ring, and ring2 tilts the inner ring. Both are angles in degrees.", point: "field:ring1.value" },
    { say: "The outer ring does not move. It has two holes in its inside for the middle ring's pins.", point: "group:outer ring" },
    { say: "The middle ring has two pins that stick out and go into the outer ring's holes. That is what lets it turn. The holes are a little bigger than the pins, by gap.", point: "group:middle ring" },
    { say: "The middle ring also has two holes on its inside, at right angles to its pins. They hold the inner ring.", point: "block:hole +y" },
    { say: "The inner ring has pins that go into those holes. Its pins are at right angles to the middle ring's pins, so it can tilt a different way.", point: "group:inner ring" },
    { say: "The inner ring is turned by ring1 as well as ring2. That is because it rides inside the middle ring and goes along when it tilts.", point: "field:ring2.value" },
    { say: "ring_gap is the space between neighboring rings. Each ring is smaller than the last by that space and the thickness of its wall.", point: "field:ring_gap.value" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    # How thick every ring is (up), how wide the wall of a ring is, and how far
    # apart the rings are. The space between rings is more than gap, because a
    # ring that is tipped over is a little wider than it is flat.
    set name=thick value=6
    set name=wall value=4
    set name=gap value=0.4
    set name=ring_gap value=0.8
    # The pins have radius pin. Each goes into a hole that is deep into the
    # wall of the ring outside it, and stops a gap short of the bottom.
    set name=pin value=1.5
    set name=deep value=2.5
    # The inside radius of the outer ring, and from it the radii of the rest.
    set name=outer_in value=28
    set name=middle_out value="outer_in - ring_gap"
    set name=middle_in value="middle_out - wall"
    set name=inner_out value="middle_in - ring_gap"
    set name=inner_in value=14
    # How long a pin is, from the ring that carries it to the tip.
    set name=pin_len value="ring_gap + deep - gap"
    # The pose, in degrees: ring1 tips the middle ring about the x axis, and
    # ring2 tips the inner ring about its y pins.
    set name=ring1 value=0
    set name=ring2 value=0
      `,
    },
    {
      name: BUILD,
      text: `
    # Print it as it is drawn, flat. The rings are drawn centered on the middle
    # of the ring thickness, and then lifted by half of it.
    transform z="thick / 2"
      subtract name="outer ring"
        extrude offset="-thick / 2" height=thick
          circle r="outer_in + wall"
          circle r=outer_in hole
        # a hole for each of the middle ring's pins, on the x axis
        transform ry=90
          cylinder name="hole +x" r="pin + gap" h="deep + 1" z="outer_in - 1"
        transform ry=-90
          cylinder name="hole -x" r="pin + gap" h="deep + 1" z="outer_in - 1"
    transform rx=ring1 z="thick / 2"
      subtract name="middle ring"
        union
          extrude offset="-thick / 2" height=thick
            circle r=middle_out
            circle r=middle_in hole
          # the pins, out of the ring along the x axis, each a little inside the ring
          transform ry=90
            cylinder name="pin +x" r=pin h="pin_len + 0.5" z="middle_out - 0.5"
          transform ry=-90
            cylinder name="pin -x" r=pin h="pin_len + 0.5" z="middle_out - 0.5"
        # a hole for each of the inner ring's pins, on the y axis
        transform rx=-90
          cylinder name="hole +y" r="pin + gap" h="deep + 1" z="middle_in - 1"
        transform rx=90
          cylinder name="hole -y" r="pin + gap" h="deep + 1" z="middle_in - 1"
    transform rx=ring1 z="thick / 2"
      transform ry=ring2
        union name="inner ring"
          extrude offset="-thick / 2" height=thick
            circle r=inner_out
            circle r=inner_in hole
          # the pins, out of the ring along the y axis
          transform rx=-90
            cylinder name="pin +y" r=pin h="pin_len + 0.5" z="inner_out - 0.5"
          transform rx=90
            cylinder name="pin -y" r=pin h="pin_len + 0.5" z="inner_out - 0.5"
      `,
    },
  ],
};

/**
 * The "Drawer slide" example: a drawer in a housing, held by two dovetail
 * rails. Each side wall of the housing has a dovetail groove, and each side of
 * the drawer has a matching dovetail tongue, which is wider at its tip than
 * where it leaves the drawer, so the drawer cannot come out sideways or lift.
 * The grooves are closed at the front by a block (`stop_len` long), which the
 * tongues run into when the drawer has been pulled `travel` mm. `pull` is how
 * far the drawer is pulled out, in mm (0 to `travel`; any more and the tongue
 * overlaps the stop).
 */
export const drawerSlide: ExampleSpec = {
  id: "drawer-slide",
  name: "Drawer slide",
  description: "A drawer in a housing, held by dovetail tongues in grooves with a stop at the front, printed in place. Set pull (mm) to open it.",
  explain: [
    { say: "A drawer slide lets a drawer move in and out of a box and keeps it from falling out. This one uses a dovetail, which is a groove and a tongue that are wider at the tip, so they lock together." },
    { say: "pull is how far the drawer is pulled out, in millimeters. It goes from 0 up to travel.", point: "field:pull.value" },
    { say: "The housing is a box with the middle cut out. Two slanted grooves are cut into its side walls.", point: "group:housing" },
    { say: "A groove is wider at its far end than at its start. That is what makes it a dovetail, and what keeps the tongue from coming out sideways.", point: "block:groove right" },
    { say: "The groove stops short of the front by stop_len. That leaves a block that the tongue runs into, so the drawer cannot come all the way out.", point: "field:stop_len.value" },
    { say: "The drawer is a tray with a front panel and a slot for a finger. It is moved back and forth by pull.", point: "group:drawer" },
    { say: "The tongues are the same shape as the grooves but smaller by gap. That little gap is what lets the drawer slide.", point: "block:tongue right" },
    { say: "slope is how fast the tongue gets wider as it goes out. The tongue's sizes are worked out from it.", point: "field:slope.value" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    # The inside of the housing: wi wide, hi tall and depth deep. The walls are
    # wall thick at the sides, floor_t at the bottom, top_t at the top and
    # back_t at the back. The drawer has a front (lip_t thick) and walls
    # tray_wall thick.
    set name=wi value=40
    set name=hi value=24
    set name=depth value=50
    set name=wall value=5
    set name=floor_t value=4
    set name=top_t value=4
    set name=back_t value=4
    set name=lip_t value=3
    set name=tray_wall value=2.5
    set name=gap value=0.4
    # The groove is ga above and below the middle where it opens in the side of
    # the housing, and gb at the bottom of the groove, dd further into the wall.
    set name=ga value=3.5
    set name=gb value=5.5
    set name=dd value=3
    # How far the drawer can be pulled out, and how long the stop is at the
    # front of each groove.
    set name=travel value=25
    set name=stop_len value=4
    # How far the drawer is pulled out, in mm.
    set name=pull value=0
    # The slope of the sides of the dovetail, and how much to take off the
    # tongue's height so that it is a gap from the groove square to its side.
    set name=slope value="(gb - ga) / dd"
    set name=side_gap value="gap * sqrt(1 + slope * slope)"
    set name=outer_h value="floor_t + hi + top_t"
    set name=mid_z value="floor_t + hi / 2"
    # the tongue is drawn from a little inside the drawer's side to a gap from
    # the bottom of the groove, and from where the stop ends (plus a gap, and the
    # travel) to a little short of the back
    set name=tongue_x0 value="wi / 2 - gap - 1"
    set name=tongue_x1 value="wi / 2 + dd - gap"
    set name=tongue_h0 value="ga + slope * (tongue_x0 - wi / 2) - side_gap"
    set name=tongue_h1 value="ga + slope * (tongue_x1 - wi / 2) - side_gap"
    set name=tongue_from value="stop_len + gap + travel"
    set name=tongue_to value="depth - 2 * gap"
      `,
    },
    {
      name: BUILD,
      text: `
    # Print it as it is drawn. The front of the housing is at y = 0 and the drawer
    # comes out toward negative y. The drawer's tongues need supports under
    # them where they leave the drawer.
    subtract name=housing
      box name=shell w="wi + 2 * wall" d="depth + back_t" h=outer_h y="(depth + back_t) / 2"
      box name=inside w=wi d="depth + 1" h=hi y="(depth - 1) / 2" z=floor_t
      # the two grooves, from the stop to the back wall
      extrude name="groove right" plane=XZ offset="-depth" height="depth - stop_len"
        polygon
          point u="wi / 2 - 0.5" v="mid_z - (ga - slope * 0.5)"
          point u="wi / 2 + dd" v="mid_z - gb"
          point u="wi / 2 + dd" v="mid_z + gb"
          point u="wi / 2 - 0.5" v="mid_z + (ga - slope * 0.5)"
      extrude name="groove left" plane=XZ offset="-depth" height="depth - stop_len"
        polygon
          point u="-(wi / 2 - 0.5)" v="mid_z - (ga - slope * 0.5)"
          point u="-(wi / 2 + dd)" v="mid_z - gb"
          point u="-(wi / 2 + dd)" v="mid_z + gb"
          point u="-(wi / 2 - 0.5)" v="mid_z + (ga - slope * 0.5)"
    transform y="-pull"
      union name=drawer
        subtract name=tray
          union
            # the body reaches a mm into the front, so that the two are one body
            box name=body w="wi - 2 * gap" d="depth + 1" h="hi - 2 * gap" y="(depth - 2 * gap - 1) / 2" z="floor_t + gap"
            box name=front w="wi + 2 * wall" d=lip_t h=outer_h y="-gap - lip_t / 2"
          box name=pocket w="wi - 2 * gap - 2 * tray_wall" d="depth - tray_wall" h=hi y="(depth - tray_wall - 2 * gap) / 2" z="floor_t + gap + tray_wall"
          box name="finger slot" w=16 d="lip_t + 2" h=8 y="-gap - lip_t / 2" z="mid_z - 4"
        extrude name="tongue right" plane=XZ offset="-tongue_to" height="tongue_to - tongue_from"
          polygon
            point u=tongue_x0 v="mid_z - tongue_h0"
            point u=tongue_x1 v="mid_z - tongue_h1"
            point u=tongue_x1 v="mid_z + tongue_h1"
            point u=tongue_x0 v="mid_z + tongue_h0"
        extrude name="tongue left" plane=XZ offset="-tongue_to" height="tongue_to - tongue_from"
          polygon
            point u="-tongue_x0" v="mid_z - tongue_h0"
            point u="-tongue_x1" v="mid_z - tongue_h1"
            point u="-tongue_x1" v="mid_z + tongue_h1"
            point u="-tongue_x0" v="mid_z + tongue_h0"
      `,
    },
  ],
};

/**
 * The "Sliding lid box" example: a box whose lid slides out along two grooves
 * cut into the inside of its side walls, near the top. The front wall is
 * cut down to the bottom of the grooves so the lid can slide over it and out;
 * the back wall is full height and stops the lid. The lid has a knob to push
 * it by. `slide` is how far the lid is slid toward the front, in mm (0 is
 * closed, and it stays in its grooves up to 30).
 */
export const slidingLidBox: ExampleSpec = {
  id: "sliding-lid-box",
  name: "Sliding lid box",
  description: "A box with a lid that slides out along grooves in the side walls, printed in place with 0.4 mm gaps. Set slide (mm) to open it.",
  explain: [
    { say: "This is a box with a lid that slides out along grooves, like a pencil box or a box of chalk. The lid can be pushed open and slid shut again." },
    { say: "slide is how far the lid is slid toward the front, in millimeters. Zero is closed.", point: "field:slide.value" },
    { say: "The box is a big block with the middle cut out. That leaves the walls and the floor.", point: "group:box" },
    { say: "A groove is cut into the inside of each side wall, near the top. The lid slides in these grooves. groove_h is how tall they are.", point: "field:groove_h.value" },
    { say: "The front wall is cut lower, down to the bottom of the grooves. That lets the lid slide out over it.", point: "block:front cut" },
    { say: "The back wall is full height, so it stops the lid.", point: "block:shell" },
    { say: "The lid is a flat plate that fits in the grooves, with a gap all around so that it can slide. It has a round knob to push by.", point: "group:lid" },
    { say: "The lid is moved by slide, and nothing else about it changes.", point: "block:transform#1" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    # The box is width wide (across), length long (the way the lid slides)
    # and height tall. Its walls are wall thick, and its floor floor_t.
    set name=width value=60
    set name=length value=44
    set name=height value=28
    set name=wall value=4
    set name=floor_t value=3
    set name=gap value=0.4
    # The lid is lid_t thick, and runs in grooves groove_in into the walls,
    # lip below the top of the box. A groove is the lid's thickness and a gap
    # either side tall.
    set name=lid_t value=2.4
    set name=groove_in value=2.5
    set name=lip value=1.2
    set name=tab value=6
    # How far the lid is slid toward the front, in mm.
    set name=slide value=0
    # The grooves: tall, and from the bottom (groove_z) up.
    set name=groove_h value="lid_t + 2 * gap"
    set name=groove_z value="height - lip - groove_h"
    set name=half_in value="width / 2 - wall"
      `,
    },
    {
      name: BUILD,
      text: `
    # Print it as it is drawn. The front of the box is at y = 0. The lid lies a
    # gap above the bottom of its grooves, and the front wall's top.
    subtract name=box
      box name=shell w=width d=length h=height y="length / 2"
      box name=inside w="2 * half_in" d="length - 2 * wall" h=height y="length / 2" z=floor_t
      # the grooves in the side walls, from the front to the back wall
      box name="groove right" w="groove_in + 0.5" d="length - wall + 1" h=groove_h x="half_in + (groove_in - 0.5) / 2" y="(length - wall - 1) / 2" z=groove_z
      box name="groove left" w="groove_in + 0.5" d="length - wall + 1" h=groove_h x="-(half_in + (groove_in - 0.5) / 2)" y="(length - wall - 1) / 2" z=groove_z
      # the front wall cut down to the bottom of the grooves
      box name="front cut" w="2 * (half_in + groove_in)" d="wall + 1" h=height y="(wall - 1) / 2" z=groove_z
    transform y="-slide"
      union name=lid
        box name=plate w="2 * (half_in + groove_in - gap)" d="length - wall - gap + tab" h=lid_t y="(length - wall - gap - tab) / 2" z="groove_z + gap"
        cylinder name=knob r=3 h=1.5 y="3 - tab" z="groove_z + gap + lid_t"
      `,
    },
  ],
};

/**
 * The "One-way clutch" example: a freewheel. A hub with sawtooth teeth turns
 * freely one way inside a housing, and is stopped from turning the other way
 * by `pawls` pawls, each on a pin of the housing, resting on the teeth. The
 * pawls are posed to ride up each tooth and drop behind it. This is an
 * approximation of a real clutch: the pawls are stiff and have no spring (the
 * pose stands in for it), and the pawls and the teeth have a gap between them,
 * so what it shows is that a pawl is in the way of a tooth running backward,
 * not the way the load is carried. `turn` is how far the hub has turned
 * forward, in degrees; a negative turn is backward, the pawls stay where they
 * were and a tooth runs into one (Test, Highlight overlaps). The number of
 * teeth must divide by the number of pawls, so that all the pawls are posed
 * alike.
 */
export const oneWayClutch: ExampleSpec = {
  id: "one-way-clutch",
  name: "One-way clutch",
  description: "A freewheel: a toothed hub turns one way in a housing, and three pawls stop it going back. Turn above 0 is free; below 0 it jams.",
  explain: [
    { say: "A one-way clutch lets something turn one way but not the other. A bike wheel uses one when you stop pedaling and the wheel keeps going. Here a toothed wheel turns freely forward, and little arms catch it if it goes backward." },
    { say: "turn is how far the toothed hub has turned, in degrees. A negative turn goes backward, and then a tooth runs into an arm.", point: "field:turn.value" },
    { say: "teeth is how many teeth the hub has, and pawls is how many arms catch it. The teeth must divide evenly by the arms, so that every arm sits in the same way.", point: "field:teeth.value" },
    { say: "Each tooth has a flat face on one side and a slope on the other. The loop draws two points for each tooth, and goes all the way around.", point: "block:repeat#2" },
    { say: "The hub is the toothed wheel. It turns by the amount in turn.", point: "block:hub" },
    { say: "A pawl is an arm on a pin, with a hook at the end that rests on a tooth. The hook's flat top is what a tooth's flat face runs into.", point: "block:pawl" },
    { say: "The arms are not springs here. Instead, the program works out the angle each arm should be at to rest on the slope. That angle is swing.", point: "field:swing.value" },
    { say: "The housing holds the arms on pins. A loop makes a pin for each arm, turned around the middle by an equal amount.", point: "group:housing" },
    { say: "This is only an approximation of a real clutch. The arms are stiff and have a gap to the teeth, but it shows how an arm gets in the way of a tooth going backward.", point: "field:gap.value" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    set name=teeth value=12
    set name=pawls value=3
    set name=outer value=20
    set name=depth value=4
    set name=thick value=4
    set name=gap value=0.4
    set name=pin value=3
    # how far the hub has turned forward, in degrees (try -5 to see a pawl block it)
    set name=turn value=0
    # -- the hub: each tooth has a straight face that a pawl catches, and a ramp --
    set name=pitch value="360 / teeth"
    set name=root value="outer - depth"
    set name=base value=3
    # the hub floats a gap above the housing's floor
    set name=level value="base + gap"
    # -- a pawl: its pin is beside the hub, and its arm hangs down from the pin to
    # a hook that rests just below the face of a tooth. The pawl drawn is the one
    # on the x axis; the others are turned round the hub to where they are --
    set name=arm value=20
    set name=armw value=4
    set name=pinx value="outer + 1.5 + armw / 2"
    set name=tipx0 value="root + gap"
    set name=tipy0 value="-gap"
    set name=piny value="arm + tipy0"
    # from the pin to the tip, while the pawl is at rest
    set name=vx value="tipx0 - pinx"
    set name=vy value="tipy0 - piny"
    # -- where the pawls are for this turn --
    # a negative turn does not move the pawls: they are held where they are, and
    # the hub runs into them
    set name=ahead value="max(turn, 0) % pitch"
    # the tooth whose ramp is under the tip has its point (a) at this angle
    set name=point_angle value="ahead - pitch"
    set name=ay value="outer * sin(point_angle)"
    # once the point of the tooth has gone by the tip (ay above the tip's height),
    # the tip has dropped behind it and rests on the ramp of the tooth before
    set name=passed value="min(1, max(0, ceil(ay - tipy0)))"
    set name=point_angle value="ahead - pitch - passed * pitch"
    # a is the point of the tooth, b where its ramp reaches the root
    set name=ax value="outer * cos(point_angle)"
    set name=ay value="outer * sin(point_angle)"
    set name=bx value="root * cos(point_angle + pitch)"
    set name=by value="root * sin(point_angle + pitch)"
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
    # the housing's wall is a ring outside the pawls
    set name=wall_in value=40
    set name=wall_out value=44
    set name=top value="level + thick"
      `,
    },
    {
      name: BUILD,
      text: `
    union name=housing
      cylinder name=floor r=wall_out h=base
      extrude name=wall height=top
        circle r=wall_out
        circle r=wall_in hole
      # the hub's axle, and a pin for each pawl, each with a head that keeps the
      # part on
      cylinder name=axle r=pin h="base + gap * 2 + thick + 1.5"
      cylinder name="axle head" r="pin + 2.5" h=1.5 z="base + gap * 2 + thick"
      repeat times=pawls counter=k
        transform rz="k * 360 / pawls"
          cylinder name="pawl pin" r=pin h="base + gap * 2 + thick + 1.5" x=pinx y=piny
          cylinder name="pawl pin head" r="pin + 2.5" h=1.5 x=pinx y=piny z="base + gap * 2 + thick"
    transform rz=turn
      extrude name=hub height=thick offset=level
        polygon
          repeat times=teeth counter=i
            # a tooth is two points: the bottom and the top of its straight face; the
            # ramp is the line from the top of one face to the bottom of the next
            point u="root * cos(i * pitch)" v="root * sin(i * pitch)"
            point u="outer * cos(i * pitch)" v="outer * sin(i * pitch)"
        circle r="pin + gap" hole
    union name=pawls
      repeat times=pawls counter=k
        transform rz="k * 360 / pawls"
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
 * The "Flexure box" example: a box with a lid that hinges on a thin strip,
 * all printed as one piece. A round pivot runs along the back of the box, and
 * the strip is a thin arm that leaves the pivot and joins the lid, so that the
 * strip is the only thing that has to flex; it is 0.6 mm thick (`strip_t`), a
 * few layers of print. This is an approximation: the real strip would bend,
 * and here it is drawn as a straight arm that swings with the lid about the
 * hinge line, so the lid and box stay joined at every pose. `open` is the
 * angle the lid has swung up about the hinge line, in degrees (0 is closed,
 * 90 stands straight up and 180 lies flat behind the box). Print it with the
 * lid open flat (180) so that the strip is not stretched, and in a plastic that
 * bends without cracking.
 */
export const flexureBox: ExampleSpec = {
  id: "flexure-box",
  name: "Flexure box",
  description: "A box and lid printed as one piece, joined by a thin strip along the back. Set open (degrees) to swing the lid about the hinge line.",
  explain: [
    { say: "A flexure is a thin strip that bends, so it works as a hinge without any moving parts. This is a box with a lid joined by a thin strip, all printed as one piece." },
    { say: "open is how far the lid is swung up, in degrees. Zero is closed. The box prints best with it at 180, so that the strip lies flat.", point: "field:open.value" },
    { say: "strip_t is how thick the strip is. It is only a few layers of print, thin enough to bend.", point: "field:strip_t.value" },
    { say: "The box is an outside block with an inside block cut away. That leaves walls and a floor.", point: "group:shell" },
    { say: "A post at the back of the box holds a round pivot along its length. The hinge line runs along it.", point: "block:post" },
    { say: "The strip is a thin arm that leaves the pivot. In real life it would bend. Here it is drawn straight and swung with the lid, so the lid and box stay joined at every angle.", point: "block:strip" },
    { say: "The lid is turned about the hinge line by open. Its place is worked out from hinge_y and hinge_z.", point: "block:lid" },
    { say: "hinge_y and hinge_z say where the hinge line is. It is a little behind the box and a little above its top.", point: "field:hinge_y.value" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    # The box is width wide, depth deep (front to back) and height tall, with
    # walls and a floor thick.
    set name=width value=50
    set name=depth value=40
    set name=height value=25
    set name=wall value=2.5
    set name=gap value=0.4
    # The lid is lid_t thick, sits a gap above the box, and has a tab that sticks
    # out in front of it.
    set name=lid_t value=3
    set name=tab value=6
    # The hinge line is along x, behind the box. The pivot is a round bar of
    # radius pivot. The strip is strip_t thick and strip_w wide, and leaves the
    # pivot to join the lid, which is lid_back from the hinge line.
    set name=pivot value=1.5
    set name=strip_t value=0.6
    set name=strip_w value=30
    set name=lid_back value=3.5
    # How far the lid has swung up about the hinge line, in degrees.
    set name=open value=0
    # Where the hinge line is: a little behind the back of the box, at the middle
    # of the lid's thickness.
    set name=hinge_y value="depth + 1"
    set name=hinge_z value="height + gap + lid_t / 2"
    # The strip reaches lap into the lid, so that the lid and the rest are one body.
    set name=lap value=0.5
      `,
    },
    {
      name: BUILD,
      text: `
    # Print it with open at 180, flat, so that the strip lies flat.
    union name="box and lid"
      subtract name=shell
        box name=outside w=width d=depth h=height y="depth / 2"
        box name=inside w="width - 2 * wall" d="depth - 2 * wall" h=height y="depth / 2" z=wall
      # the post that holds the pivot, up from the back wall
      box name=post w=width d="2 * pivot" h=hinge_z y=hinge_y
      transform y=hinge_y z=hinge_z ry=90
        cylinder name=pivot r=pivot h=width z="-width / 2"
      # the strip: an arm from the pivot toward the lid, turned with the lid
      transform y=hinge_y z=hinge_z rx="-open"
        box name=strip w=strip_w d="lid_back + lap" h=strip_t y="-(lid_back + lap) / 2" z="-strip_t / 2"
      # the lid, turned about the hinge line
      transform y=hinge_y z=hinge_z rx="-open"
        box name=lid w=width d="hinge_y + tab - lid_back" h=lid_t y="-(hinge_y + tab + lid_back) / 2" z="-lid_t / 2"
      `,
    },
  ],
};
