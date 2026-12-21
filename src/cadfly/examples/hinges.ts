import { BUILD } from "blockspression/src/language/types";
import { tagScript } from "./clearanceTag";
import type { ExampleSpec } from "./types";

/**
 * Examples of hinges. Each one turns about the x axis, which is the line the
 * knuckles share, and each has a variable `open` in degrees that turns the
 * moving leaf, so the swing can be stepped through. Every one is printed in
 * place (or, for the snap-in hinge, pressed together after printing): the parts
 * are separate bodies with `gap` (0.4 mm to begin with) of clearance at every
 * surface that slides.
 */

/**
 * The "Piano hinge" example: a long hinge with many knuckles on one pin. The
 * knuckles alternate between the two leaves, and the pin belongs to the leaf
 * that has the two end knuckles, so there are an odd number of them. The other
 * leaf's knuckles have a hole that is `gap` bigger than the pin all round, and
 * every knuckle is `gap` from its neighbors along the pin. The leaves lie flat
 * on the bed when printed (`open` is 0) and can fold flat against each other
 * (180), because the leaves sit on the bottom of the knuckles.
 */
export const pianoHinge: ExampleSpec = {
  id: "piano-hinge",
  name: "Piano hinge",
  description: "A long hinge printed in place: many knuckles of two leaves alternate along one pin. Change open to swing it.",
  explain: [
    { say: "A piano hinge is a long hinge with many small rolls called knuckles on one pin. The knuckles of the two leaves take turns along the pin, like fingers locked together. It is named for the hinge on a piano lid." },
    { say: "open is how far the moving leaf is lifted, in degrees. At zero the leaves lie flat.", point: "field:open.value" },
    { say: "knuckles is how many rolls there are. It must be an odd number, so that the fixed leaf has a knuckle at both ends.", point: "field:knuckles.value" },
    { say: "gap is the space left at every spot where parts slide. It is what lets the hinge turn after it is printed.", point: "field:gap.value" },
    { say: "The fixed leaf has the pin and the even knuckles. A loop makes one knuckle and one bridge for each, stepping along by pitch.", point: "group:fixed leaf" },
    { say: "pitch is how far it is from the start of one knuckle to the start of the next. It is the knuckle's length plus the gap.", point: "field:pitch.value" },
    { say: "The moving leaf has the other knuckles. Each one has a hole through it that is a little bigger than the pin, by gap.", point: "group:moving leaf" },
    { say: "The moving leaf is turned about the line of the pin by open. The pin line is the center of the knuckles.", point: "block:transform#2" },
    { say: "reach is how far each plate starts from the pin's line. It keeps the plate clear of the other leaf's knuckles.", point: "field:reach.value" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    # How many knuckles (an odd number, so that the fixed leaf has both ends),
    # how long each is along the hinge, and how wide they are.
    set name=knuckles value=9
    set name=knuckle_len value=5
    set name=knuckle_r value=3.5
    set name=pin_r value=1.2
    # The clearance at every surface that slides.
    set name=gap value=0.4
    # How thick the leaves are, and how far each reaches from the pin.
    set name=thick value=1.8
    set name=leaf value=14
    # How far the moving leaf is lifted, in degrees.
    set name=open value=60
    # How far knuckle starts are apart, how long the whole hinge is, and how
    # far from the pin's line a leaf's plate begins (clear of the other
    # leaf's knuckles).
    set name=pitch value="knuckle_len + gap"
    set name=length value="knuckles * knuckle_len + (knuckles - 1) * gap"
    set name=reach value="knuckle_r + gap"
      `,
    },
    {
      name: BUILD,
      text: `
    # The pin's line is x, at the height of the knuckles' middle. The fixed
    # leaf is on the negative y side, with the pin and every even knuckle.
    transform z=knuckle_r
      union name="fixed leaf"
        repeat times="(knuckles + 1) / 2" counter=i
          extrude name=knuckle plane=YZ offset="2 * i * pitch" height=knuckle_len
            circle r=knuckle_r
          box name=bridge w=knuckle_len d="reach + 1" h=thick x="2 * i * pitch + knuckle_len / 2" y="-(reach + 1) / 2" z="-knuckle_r"
        extrude name=pin plane=YZ height=length
          circle r=pin_r
        box name=plate w=length d="leaf - reach" h=thick x="length / 2" y="-(reach + leaf) / 2" z="-knuckle_r"
    # The moving leaf is on the positive y side, with the odd knuckles, each
    # with a hole for the pin. It turns about the pin's line.
    transform z=knuckle_r rx=open
      union name="moving leaf"
        repeat times="(knuckles - 1) / 2" counter=i
          subtract name=knuckle
            union
              extrude plane=YZ offset="(2 * i + 1) * pitch" height=knuckle_len
                circle r=knuckle_r
              box name=bridge w=knuckle_len d="reach + 1" h=thick x="(2 * i + 1) * pitch + knuckle_len / 2" y="(reach + 1) / 2" z="-knuckle_r"
            extrude name=hole plane=YZ offset="(2 * i + 1) * pitch - 1" height="knuckle_len + 2"
              circle r="pin_r + gap"
        box name=plate w=length d="leaf - reach" h=thick x="length / 2" y="(reach + leaf) / 2" z="-knuckle_r"
      `,
    },
  ],
};

/**
 * The "Hinged box" example: a box and its lid, joined by knuckles along the
 * back edge and printed in place. The hinge line is at the top of the back
 * wall, `knuckle_r` plus `gap` behind it, so the lid, which is `gap` above the
 * box, turns up and away from the box and never touches it, however far it
 * opens (from 0, closed, to well past 110 degrees). The box's knuckles hold
 * the pin, and the lid's have holes `gap` bigger than the pin. Print it closed
 * with the lid on top.
 */
export const hingedBox: ExampleSpec = {
  id: "hinged-box",
  name: "Hinged box",
  description: "A box and lid printed in place with knuckles along the back edge: the lid clears the box at every open angle.",
  explain: [
    { say: "This is a box and its lid, joined by knuckles along the back edge, and printed as one. The lid turns up and away on a pin. Jewelry boxes and tool boxes do the same thing." },
    { say: "open is how far the lid is open, in degrees. Zero is closed.", point: "field:open.value" },
    { say: "The hinge line is a little behind the box and at the height of its top. That means the lid turns up and away from the box and never rubs on it.", point: "field:reach.value" },
    { say: "The box is an outside block with an inside block cut out. Its back edge has knuckles with a pin through them.", point: "group:box" },
    { say: "The knuckles fill the whole width of the box, with a gap between each. knuckle_len is worked out from the box's width.", point: "field:knuckle_len.value" },
    { say: "The lid is a flat plate a gap above the box. It has the other knuckles, and each of those has a hole a little bigger than the pin.", point: "group:lid" },
    { say: "The lid is turned about the hinge line by open.", point: "block:transform#2" },
    { say: "gap is the space left at every spot where parts slide. It is what lets the lid turn after printing.", point: "field:gap.value" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    # The box's outside size, and how thick its walls and the lid are.
    set name=box_w value=50
    set name=box_d value=36
    set name=box_h value=20
    set name=wall value=2
    set name=lid_t value=2.4
    # The hinge: how many knuckles (odd), how wide they are, the pin, and the
    # clearance.
    set name=knuckles value=5
    set name=knuckle_r value=4
    set name=pin_r value=1.5
    set name=gap value=0.4
    # How far the lid is open, in degrees.
    set name=open value=60
    # How far the box's back wall is from the hinge's line, how long each
    # knuckle is (they fill the width, with a gap between), and how far apart
    # they start.
    set name=reach value="knuckle_r + gap"
    set name=knuckle_len value="(box_w - (knuckles - 1) * gap) / knuckles"
    set name=pitch value="knuckle_len + gap"
      `,
    },
    {
      name: BUILD,
      text: `
    # The hinge's line is x, at the height of the box's top. The box is below
    # it, behind the line by reach, and the lid is gap above, and turns about
    # the line.
    transform z=box_h
      union name=box
        subtract name=shell
          box w=box_w d=box_d h=box_h x="box_w / 2" y="reach + box_d / 2" z="-box_h"
          box name=inside w="box_w - 2 * wall" d="box_d - 2 * wall" h=box_h x="box_w / 2" y="reach + box_d / 2" z="wall - box_h"
        repeat times="(knuckles + 1) / 2" counter=i
          extrude name=knuckle plane=YZ offset="2 * i * pitch" height=knuckle_len
            circle r=knuckle_r
          box name=bridge w=knuckle_len d="reach + 1.5" h=2.5 x="2 * i * pitch + knuckle_len / 2" y="(reach + 1.5) / 2" z=-2.5
        extrude name=pin plane=YZ height="box_w"
          circle r=pin_r
    transform z=box_h rx=open
      union name=lid
        box name=top w=box_w d=box_d h=lid_t x="box_w / 2" y="reach + box_d / 2" z=gap
        repeat times="(knuckles - 1) / 2" counter=i
          subtract name=knuckle
            union
              extrude plane=YZ offset="(2 * i + 1) * pitch" height=knuckle_len
                circle r=knuckle_r
              box name=bridge w=knuckle_len d="reach + 1" h=lid_t x="(2 * i + 1) * pitch + knuckle_len / 2" y="(reach + 1) / 2" z=gap
            extrude name=hole plane=YZ offset="(2 * i + 1) * pitch - 1" height="knuckle_len + 2"
              circle r="pin_r + gap"
      `,
    },
  ],
};

/**
 * The "Hinge with a stop" example: a three-knuckle hinge printed in place
 * whose leaves stop against each other. Each leaf has a wedge on its top face
 * whose slanted face lies in a plane through the pin's line; the two faces
 * meet, flat against each other, when the leaves are `max_open` degrees from
 * flat. Below that angle the leaves swing freely, and past it they collide.
 * `max_open` may be anything from about 10 to 170.
 */
export const hingeWithStop: ExampleSpec = {
  id: "hinge-with-stop",
  name: "Hinge with a stop",
  description: "A hinge printed in place whose leaves meet flat against wedge stops at max_open degrees: free below it, blocked past it.",
  explain: [
    { say: "This hinge opens freely up to a set angle, and then it stops. Something with a stop, like a laptop screen, will not fall backward. Each leaf has a wedge, and the wedges meet and block the swing." },
    { say: "max_open is the angle where the hinge stops. It can be changed to any angle from about 10 to 170.", point: "field:max_open.value" },
    { say: "open is how far the hinge is open right now. Below max_open it moves freely, and past it the wedges collide.", point: "field:open.value" },
    { say: "lean is how steep the wedge's slanted face is. It is worked out from max_open, so that the two faces lie flat against each other at exactly that angle.", point: "field:lean.value" },
    { say: "The fixed leaf has the pin, the knuckles and a wedge. The wedge is a slanted block along the leaf.", point: "group:fixed leaf" },
    { say: "The wedge's slanted face is drawn with a tangent, which is a way to get a height from an angle.", point: "block:stop" },
    { say: "The moving leaf has knuckles with holes a little bigger than the pin, and its own wedge facing the other one.", point: "group:moving leaf" },
    { say: "stop_from is how far the wedge starts from the pin's line, and stop_w is how wide it is.", point: "field:stop_from.value" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    # How far the hinge may open before it stops, in degrees.
    set name=max_open value=90
    # How many knuckles (odd), their length and radius, the pin, and the
    # clearance.
    set name=knuckles value=3
    set name=knuckle_len value=8
    set name=knuckle_r value=4
    set name=pin_r value=1.5
    set name=gap value=0.4
    # How thick the leaves are, and how far each reaches from the pin.
    set name=thick value=2.5
    set name=leaf value=20
    # How far the moving leaf is lifted, in degrees.
    set name=open value=45
    set name=pitch value="knuckle_len + gap"
    set name=length value="knuckles * knuckle_len + (knuckles - 1) * gap"
    set name=reach value="knuckle_r + gap"
    # The stops: how wide each wedge is, where it starts from the pin, how
    # high its slanted face leans (the angle above the leaf that the face
    # makes with the pin's line, which is half of what the leaves do not open),
    # and the top of the leaf's face.
    set name=stop_w value=3
    set name=stop_from value="reach + 0.6"
    set name=lean value="(180 - max_open) / 2"
    set name=face_z value="thick - knuckle_r"
      `,
    },
    {
      name: BUILD,
      text: `
    # The pin's line is x, at the height of the knuckles' middle.
    transform z=knuckle_r
      union name="fixed leaf"
        repeat times="(knuckles + 1) / 2" counter=i
          extrude name=knuckle plane=YZ offset="2 * i * pitch" height=knuckle_len
            circle r=knuckle_r
          box name=bridge w=knuckle_len d="reach + 1" h=thick x="2 * i * pitch + knuckle_len / 2" y="-(reach + 1) / 2" z="-knuckle_r"
        extrude name=pin plane=YZ height=length
          circle r=pin_r
        box name=plate w=length d="leaf - reach" h=thick x="length / 2" y="-(reach + leaf) / 2" z="-knuckle_r"
        extrude name=stop plane=YZ height=length
          polygon
            point u="-stop_from" v="face_z - 0.5"
            point u="-stop_from" v="stop_from * tan(lean)"
            point u="-(stop_from + stop_w)" v="(stop_from + stop_w) * tan(lean)"
            point u="-(stop_from + stop_w)" v="face_z - 0.5"
    transform z=knuckle_r rx=open
      union name="moving leaf"
        repeat times="(knuckles - 1) / 2" counter=i
          subtract name=knuckle
            union
              extrude plane=YZ offset="(2 * i + 1) * pitch" height=knuckle_len
                circle r=knuckle_r
              box name=bridge w=knuckle_len d="reach + 1" h=thick x="(2 * i + 1) * pitch + knuckle_len / 2" y="(reach + 1) / 2" z="-knuckle_r"
            extrude name=hole plane=YZ offset="(2 * i + 1) * pitch - 1" height="knuckle_len + 2"
              circle r="pin_r + gap"
        box name=plate w=length d="leaf - reach" h=thick x="length / 2" y="(reach + leaf) / 2" z="-knuckle_r"
        extrude name=stop plane=YZ height=length
          polygon
            point u=stop_from v="face_z - 0.5"
            point u="stop_from + stop_w" v="face_z - 0.5"
            point u="stop_from + stop_w" v="(stop_from + stop_w) * tan(lean)"
            point u=stop_from v="stop_from * tan(lean)"
      `,
    },
  ],
};

/**
 * The "Snap-in pin hinge" example: two leaves with knuckles, and a separate
 * pin that is pressed in after printing. Every knuckle has a hole `fit` bigger
 * than the pin. The pin has a head at one end, and at the other a barb that is
 * wider than the hole, with a slit that lets its two halves squeeze together
 * as it is pushed through; after the last knuckle they spring out and hold the
 * pin. `apart` pulls the pin out (in mm; 0 is pressed home), and `open`
 * swings the leaf. The leaves print flat and the pin prints on its side or
 * standing up, whichever suits the printer. `clearances` lays out four hinges
 * in a row whose holes are `fit_step` apart, with one pin, so the fit that
 * suits the printer can be chosen: the fixed leaf of each is marked with 1 to
 * 4 pits, and `tag` makes the pits.
 */
export const snapInPinHinge: ExampleSpec = {
  id: "snap-in-pin-hinge",
  name: "Snap-in pin hinge",
  description: "Two leaves and a barbed snap-in pin: apart pulls it out, and clearances prints four hole fits in a row to try.",
  explain: [
    { say: "This hinge has two leaves and a separate pin that is pushed in after printing. The pin has a barb that snaps open behind the last knuckle and holds it in place." },
    { say: "apart is how far the pin is pulled out. At zero it is pushed all the way in. open swings the leaf.", point: "field:apart.value" },
    { say: "fit is how much room each knuckle's hole has around the pin. A tight fit holds well but is hard to push in, and a loose one is easy but wobbly.", point: "field:fit.value" },
    { say: "The fixed leaf has the even knuckles, and the moving leaf has the odd ones. Every knuckle has a hole for the pin.", point: "group:fixed leaf" },
    { say: "The pin has a head at one end, a long shaft and a barb at the other end. The barb is wider than the hole.", point: "group:pin" },
    { say: "The barb has a slit down the middle. As it is pushed through a hole, the two halves squeeze together. After the last knuckle they spring apart and the pin stays.", point: "block:slit" },
    { say: "clearances lets you print four hinges in a row, each with a slightly looser hole. That way you can find which fit works on your printer.", point: "field:clearances.value" },
    { say: "fit_step is how much looser each hinge in the row is than the one before.", point: "field:fit_step.value" },
    { say: "The fixed leaves are marked with pits underneath, one to four, so you can tell which fit is which. A small script makes the pits.", point: "block:use#1" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    # How far the pin is pulled out (mm), and how far the leaf is open (degrees).
    set name=apart value=0
    set name=open value=40
    # The knuckles: how many (more than one), how long, how wide, and how thick
    # the leaves are and how far they reach.
    set name=knuckles value=5
    set name=knuckle_len value=6
    set name=knuckle_r value=4.5
    set name=thick value=2.5
    set name=leaf value=16
    # The pin's radius, how much room each hole has round it, and the gap that
    # keeps the knuckles apart along the pin.
    set name=pin_r value=2
    set name=fit value=0.15
    set name=gap value=0.4
    # The pin's head: how much wider than the pin and how thick. The barb: how
    # much wider than the pin at its widest, and how long. The slit that
    # squeezes: its width.
    set name=head_extra value=2
    set name=head_len value=2
    set name=barb_extra value=0.9
    set name=barb_len value=3
    set name=slit_w value=1.2
    set name=pitch value="knuckle_len + gap"
    set name=length value="knuckles * knuckle_len + (knuckles - 1) * gap"
    set name=reach value="knuckle_r + gap"
    # A row to choose the fit from: with clearances at 1 (and apart and open
    # ignored) there are four hinges in a row, laid flat to print, whose holes are
    # fit_step less than fit, fit, and then fit_step and 2 * fit_step more than
    # the pin (the pin does not depend on the fit), and one pin, lying on its side,
    # that fits all of them. The fixed leaves have 1, 2, 3 and 4 pits in the
    # underside to say which is which, the first being the tightest. Leave it at 0
    # for the one hinge.
    set name=clearances value=0
    set name=fit_step value=0.1
    set name=row value="min(clearances, 1)"
    # how far apart the hinges in a row are
    set name=row_pitch value="length + 12"
      `,
    },
    {
      name: BUILD,
      text: `
    # The pin's line is x, at the height of the knuckles' middle. One leaf has
    # the even knuckles, on the negative y side, and the other the odd ones.
    repeat times="1 + 3 * row" counter=copy
      # each hinge's fit is fit_step more than the one before (a row starts one step
      # below fit), and its pits count the copies
      set name=shift value="row * (copy - 1) * fit_step"
      transform x="row * copy * row_pitch" z=knuckle_r
        subtract name="fixed leaf"
          union
            repeat times="(knuckles + 1) / 2" counter=i
              subtract name=knuckle
                union
                  extrude plane=YZ offset="2 * i * pitch" height=knuckle_len
                    circle r=knuckle_r
                  box name=bridge w=knuckle_len d="reach + 1" h=thick x="2 * i * pitch + knuckle_len / 2" y="-(reach + 1) / 2" z="-knuckle_r"
                extrude name=hole plane=YZ offset="2 * i * pitch - 1" height="knuckle_len + 2"
                  circle r="pin_r + fit + shift"
            box name=plate w=length d="leaf - reach" h=thick x="length / 2" y="-(reach + leaf) / 2" z="-knuckle_r"
          transform x="length / 2" y="-(reach + leaf) / 2" z="0 - knuckle_r"
            use name=tag values="row * (copy + 1)"
    repeat times="1 + 3 * row" counter=copy
      set name=shift value="row * (copy - 1) * fit_step"
      transform x="row * copy * row_pitch" z=knuckle_r rx="open * (1 - row)"
        union name="moving leaf"
          repeat times="(knuckles - 1) / 2" counter=i
            subtract name=knuckle
              union
                extrude plane=YZ offset="(2 * i + 1) * pitch" height=knuckle_len
                  circle r=knuckle_r
                box name=bridge w=knuckle_len d="reach + 1" h=thick x="(2 * i + 1) * pitch + knuckle_len / 2" y="(reach + 1) / 2" z="-knuckle_r"
              extrude name=hole plane=YZ offset="(2 * i + 1) * pitch - 1" height="knuckle_len + 2"
                circle r="pin_r + fit + shift"
          box name=plate w=length d="leaf - reach" h=thick x="length / 2" y="(reach + leaf) / 2" z="-knuckle_r"
    # The pin: a head (outside the first knuckle), a shaft, and a cone-shaped
    # barb beyond the last knuckle whose wide end faces the knuckle. It is split
    # by a slit down the middle. The shaft reaches half a mm into the head and the
    # barb so that they are one body, and the head and the barb are 0.2 mm from
    # the ends of the hinge when it is pressed home.
    # (in a row the pin lies on its side in front of the hinges, with its head on the bed)
    transform x="0 - apart * (1 - row)" y="0 - row * (reach + leaf + 8)" z="knuckle_r - row * (knuckle_r - pin_r - head_extra)"
      subtract name=pin
        union
          transform x="-0.2 - head_len" ry=90
            cylinder name=head r="pin_r + head_extra" h=head_len
          transform x=-0.7 ry=90
            cylinder name=shaft r=pin_r h="length + 1.4"
          transform x="length + 0.2" ry=90
            cylinder name=barb r="pin_r + barb_extra" top="pin_r - 0.5" h=barb_len
        box name=slit w="barb_len + 4" d=slit_w h="2 * pin_r + 2 * barb_extra + 2" x="length + 0.2 + barb_len - (barb_len + 4) / 2" z="-pin_r - barb_extra - 1"
      `,
    },
    tagScript,
  ],
};

/**
 * The "Flat-printing folding hinge" example: two panels that are printed flat
 * and fold up, joined by a thin row of knuckles that is a true hinge, printed
 * in place. The panels lie on the bed and the hinge's line is `gap` above
 * their top face, so the knuckles are only a little taller than the panels,
 * and when the panels fold the whole way (`open` of 180) they lie face to face
 * with two gaps between them, and never touch on the way.
 */
export const foldingFlatHinge: ExampleSpec = {
  id: "folding-flat-hinge",
  name: "Flat-printing folding hinge",
  description: "Two panels printed flat joined by a thin row of knuckles on a pin: they fold from flat through 180 degrees without touching.",
  explain: [
    { say: "This is a hinge that is printed lying flat, and then folds up. The panels fold face to face, like a book closing. The knuckles on a pin are only a little taller than the panels, so it prints easily." },
    { say: "open is how far the panels are folded in degrees. Zero is flat, and 180 is face to face.", point: "field:open.value" },
    { say: "axis is where the hinge's line is: just a gap above the panels' top face. That lets a panel that has turned all the way over rest a gap from the other, without touching.", point: "field:axis.value" },
    { say: "The fixed panel has the pin and its knuckles. Each knuckle has a bridge that joins it down to the panel.", point: "group:fixed panel" },
    { say: "The moving panel has the other knuckles, each with a hole a little bigger than the pin, by gap.", point: "group:moving panel" },
    { say: "The moving panel is turned about the hinge line by open.", point: "block:transform#2" },
    { say: "The panels never touch on the way, because the turning line is above them and the gaps are on both sides.", point: "field:gap.value" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    # How far the panels are folded, in degrees (0 is flat, 180 is face to face).
    set name=open value=90
    # The panels: thickness and how far each reaches from the hinge's line.
    set name=panel_t value=3
    set name=panel_w value=25
    # The knuckles: how many (odd), how long, how wide, and the pin and the
    # clearance.
    set name=knuckles value=5
    set name=knuckle_len value=6
    set name=knuckle_r value=2.6
    set name=pin_r value=1
    set name=gap value=0.4
    set name=pitch value="knuckle_len + gap"
    set name=length value="knuckles * knuckle_len + (knuckles - 1) * gap"
    set name=reach value="knuckle_r + gap"
    # The hinge's line is x, gap above the panels' top face, so that a panel
    # that has turned all the way over is gap above that face too, on the other
    # side of the line. Below the line the panels run from the bed (-axis) up to
    # a gap short of it.
    set name=axis value="panel_t + gap"
      `,
    },
    {
      name: BUILD,
      text: `
    transform z=axis
      union name="fixed panel"
        repeat times="(knuckles + 1) / 2" counter=i
          extrude name=knuckle plane=YZ offset="2 * i * pitch" height=knuckle_len
            circle r=knuckle_r
          box name=bridge w=knuckle_len d="reach + 1" h=axis x="2 * i * pitch + knuckle_len / 2" y="-(reach + 1) / 2" z="-axis"
        extrude name=pin plane=YZ height=length
          circle r=pin_r
        box name=panel w=length d="panel_w - reach" h=panel_t x="length / 2" y="-(reach + panel_w) / 2" z="-axis"
    transform z=axis rx=open
      union name="moving panel"
        repeat times="(knuckles - 1) / 2" counter=i
          subtract name=knuckle
            union
              extrude plane=YZ offset="(2 * i + 1) * pitch" height=knuckle_len
                circle r=knuckle_r
              box name=bridge w=knuckle_len d="reach + 1" h=axis x="(2 * i + 1) * pitch + knuckle_len / 2" y="(reach + 1) / 2" z="-axis"
            extrude name=hole plane=YZ offset="(2 * i + 1) * pitch - 1" height="knuckle_len + 2"
              circle r="pin_r + gap"
        box name=panel w=length d="panel_w - reach" h=panel_t x="length / 2" y="(reach + panel_w) / 2" z="-axis"
      `,
    },
  ],
};

/**
 * The "Action figure elbow or knee" example: a joint between an upper limb and
 * a lower limb, both round, printed in place. The upper limb ends in a fork:
 * two cheeks, joined by a pin. The lower limb ends in a tongue between the
 * cheeks, with a hole that is `gap` bigger than the pin. The ends are round
 * about the pin, so the limbs turn without catching. The limbs are straight
 * when `open` is 0, and they bend one way, like an elbow or a knee, until the
 * slanted faces cut into the inside of the two limbs meet at `max_bend`
 * degrees. Flat shoulders `gap` apart on the outside stop the joint from
 * bending backwards: a negative `open` collides almost at once. Print it
 * standing up, upper limb on top: the round limbs print cleanly that way, the
 * joint's gaps are flat and short enough to bridge, and the slanted faces lean
 * only a little from vertical.
 */
export const figureElbow: ExampleSpec = {
  id: "figure-elbow",
  name: "Action figure elbow or knee",
  description: "A print-in-place elbow or knee for action figures: round limbs, a fork and tongue on a pin, bending one way to max_bend.",
  explain: [
    { say: "This is an elbow or a knee for an action figure. It is printed in place, so the arm or leg bends as soon as it comes off the printer. The two limbs are round, and join with a pin." },
    { say: "open is how far the joint is bent, in degrees. Zero is straight.", point: "field:open.value" },
    { say: "max_bend is the most it can bend before the two limbs meet. That is the stop that makes it bend like an elbow, and not like a bendy toy.", point: "field:max_bend.value" },
    { say: "The upper limb ends in a fork. It has two round cheeks with a slot between them.", point: "group:upper limb" },
    { say: "A pin goes across the slot and into both cheeks. pin_reach is how far it goes into each side, so that it is held.", point: "field:pin_reach.value" },
    { say: "The lower limb ends in a flat tongue that fits in the slot. It has a hole a little bigger than the pin, by gap. That gap is why it turns.", point: "group:lower limb" },
    { say: "Both ends are round around the pin, so that the limbs turn without catching.", point: "field:end_r.value" },
    { say: "Each limb has a slanted face cut on the inside of the bend. The two faces meet at max_bend. half is half of that angle, because each face takes half.", point: "field:half.value" },
    { say: "The lower limb is turned about the pin's line by open.", point: "block:transform#2" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
    # How far the joint is bent, in degrees (0 is straight), and the most it
    # can bend before the limbs meet.
    set name=open value=60
    set name=max_bend value=150
    # The limbs: how wide, and how long each is (the upper one ends in a
    # rounded tip).
    set name=limb_r value=5
    set name=limb_len value=22
    # The joint: the pin, the clearance, the tongue's thickness, and the radius
    # of the round ends about the pin.
    set name=pin_r value=1.2
    set name=gap value=0.4
    set name=tongue_t value=4
    set name=end_r value=3
    # How much of the pin sticks into each cheek, so that it is held in them.
    set name=pin_reach value="limb_r - 0.6"
    # The slanted faces: each is this many degrees from the straight line of
    # its limb on the inside of the bend, and the size to cut with.
    set name=half value="max_bend / 2"
    set name=big value="limb_r + 1"
      `,
    },
    {
      name: BUILD,
      text: `
    # The pin's line is x, at the height where the lower limb ends. The upper
    # limb is above it, and starts gap / 2 above the line; the lower limb is
    # below it, and starts gap / 2 below.
    transform z=limb_len
      union name="upper limb"
        subtract name=body
          union
            subtract name=upper
              cylinder name=limb r=limb_r h="limb_len - gap / 2" z="gap / 2"
              # the slanted face on the inside of the bend (the +y side)
              extrude name=slant plane=YZ offset="-big" height="2 * big"
                polygon
                  point u=0 v="-big"
                  point u=big v="-big"
                  point u=big v="big * tan(half)"
                  point u=0 v=0
            sphere name=tip r=limb_r z="limb_len - limb_r"
            # the round cheeks: a disc about the pin that is also inside the limb
            intersect name=cheeks
              extrude plane=YZ offset="-big" height="2 * big"
                circle r=end_r
              cylinder r=limb_r h="2 * end_r" z="-end_r"
          # the slot for the tongue, which is a gap wider than it
          extrude name=slot plane=YZ offset="-(tongue_t / 2 + gap)" height="tongue_t + 2 * gap"
            circle r="end_r + gap"
        extrude name=pin plane=YZ offset="-pin_reach" height="2 * pin_reach"
          circle r=pin_r
    transform z=limb_len rx=open
      subtract name="lower limb"
        union
          subtract name=lower
            cylinder name=limb r=limb_r h="limb_len - gap / 2" z="-limb_len"
            extrude name=slant plane=YZ offset="-big" height="2 * big"
              polygon
                point u=0 v=0
                point u=big v="-big * tan(half)"
                point u=big v=big
                point u=0 v=big
          # the tongue, between the cheeks
          intersect name=tongue
            extrude plane=YZ offset="-tongue_t / 2" height=tongue_t
              circle r=end_r
            cylinder r=limb_r h="2 * end_r" z="-end_r"
        # room for the cheeks' round ends, outside the tongue
        extrude name="room right" plane=YZ offset="tongue_t / 2" height="big"
          circle r="end_r + gap"
        extrude name="room left" plane=YZ offset="-big - tongue_t / 2" height="big"
          circle r="end_r + gap"
        extrude name=hole plane=YZ offset="-big" height="2 * big"
          circle r="pin_r + gap"
      `,
    },
  ],
};
