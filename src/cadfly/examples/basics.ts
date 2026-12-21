import { BUILD } from "blockspression/src/language/types";
import type { ExampleSpec } from "./types";

/**
 * The basic examples: a few blocks each, for learning how shapes are put together, moved, combined, repeated and reused.
 */

/**
 * The "Step stool" example: nothing but boxes. A union joins the seat and four
 * legs; the seat's z lifts it onto the legs, and each leg's x and y put it in
 * a corner.
 */
export const stepStool: ExampleSpec = {
  id: "step-stool",
  name: "Step stool",
  description: "A union joins a seat and four legs, all boxes: the seat's z lifts it onto the legs, and each leg's x and y put it in a corner.",
  explain: [
    { say: "A step stool is a flat seat on four legs. Every part is a box, and a union block joins them into one solid." },
    { say: "The union block takes all the shapes inside it and makes one shape.", point: "block:union#1" },
    { say: "The seat is a wide, flat box. Its z is 26, which lifts it up to the top of the legs.", point: "block:seat" },
    { say: "Each leg is a thin tall box. The x and y of a leg slide it sideways to its own corner. The four legs only differ in x and y.", point: "block:box#2" },
  ],
  build: `
    union name="step stool"
      box name=seat w=40 d=30 h=4 z=26
      box name=leg w=4 d=4 h=26 x=-16 y=-11
      box name=leg w=4 d=4 h=26 x=16 y=-11
      box name=leg w=4 d=4 h=26 x=-16 y=11
      box name=leg w=4 d=4 h=26 x=16 y=11
  `,
};

/**
 * The "Pencil pot" example: a bigger cylinder with a smaller one subtracted
 * from it. The smaller one starts a little above the bottom, so the pot has a
 * floor, and runs past the top, so the pot is open.
 */
export const pencilPot: ExampleSpec = {
  id: "pencil-pot",
  name: "Pencil pot",
  description: "A smaller cylinder subtracted from a bigger one, starting a little above the bottom so the pot has a floor.",
  explain: [
    { say: "A pencil pot is a thick can with a hole scooped out of the top. This example makes the can, then cuts the hole." },
    { say: "The subtract block starts with the first shape and cuts away the shapes after it.", point: "block:subtract#1" },
    { say: "The pot is a wide cylinder, which is a round can.", point: "block:pot" },
    { say: "The inside is a thinner cylinder. Its z is 4, so it starts a little above the bottom and leaves a floor. It is as tall as the pot, so it sticks out the top, and the pot is open.", point: "block:inside" },
  ],
  build: `
    subtract name="pencil pot"
      cylinder name=pot r=20 h=45
      cylinder name=inside r=17 h=45 z=4
  `,
};

/**
 * The "Snowman with a hat" example: three spheres, each raised by its z so it
 * sinks a little into the one below; coal eyes and buttons sunk a little into
 * the balls so they stay part of the snowman; a cone for a nose that a
 * transform turns to point forward; and a hat of two cylinders, one on the
 * other by their z. All of it is joined by a union.
 */
export const snowmanWithHat: ExampleSpec = {
  id: "snowman-with-a-hat",
  name: "Snowman with a hat",
  description: "Balls stacked with z, coal eyes and buttons, a hat of two cylinders, and a cone nose turned to point forward by a transform.",
  explain: [
    { say: "This snowman is made of many simple shapes joined with one union block." },
    { say: "The body, middle and head are three balls. Each one is moved up by z so it sinks a little into the ball below. That way they join instead of just touching.", point: "block:body" },
    { say: "The eyes and buttons are tiny balls, pushed a little into the snow, so they stay part of the snowman.", point: "block:left_eye" },
    { say: "The nose is a cone. It starts standing up, so a transform block turns it to point forward. It is a cylinder with a top of 0, so it ends in a point.", point: "block:transform#1" },
    { say: "The hat is two cylinders. The brim is flat and wide, and the crown sits on top of it.", point: "block:brim" },
  ],
  build: `
    union name=snowman
      sphere name=body r=12
      sphere name=middle r=8 z=22
      sphere name=head r=5 z=36
      # the face is on the front of the head (the front is toward negative y);
      # each coal sits a little inside the head, so it joins
      sphere name=left_eye r=0.8 x=-1.8 y=-4.3 z=41.7
      sphere name=right_eye r=0.8 x=1.8 y=-4.3 z=41.7
      # a cone (a cylinder with a top radius of 0), turned by rx=90 to point
      # forward, with its wide end inside the head
      transform y=-3 z=41 rx=90
        cylinder name=nose r=1.2 top=0 h=6
      # three buttons down the front of the middle ball
      sphere name=top_button r=1 y=-7 z=32
      sphere name=middle_button r=1 y=-7.6 z=29
      sphere name=bottom_button r=1 y=-7 z=26
      # the hat: a flat brim on top of the head, and a taller crown on the brim
      cylinder name=brim r=7 h=1 z=44
      cylinder name=crown r=4 h=6 z=45
  `,
};

/**
 * The "Bracket" example: a plate with a screw hole subtracted from it and a
 * wall standing on its back edge, joined into one part.
 */
export const bracket: ExampleSpec = {
  id: "bracket",
  name: "Bracket",
  description: "A plate with a screw hole subtracted, a wall standing on it, and the whole thing set on the ground.",
  explain: [
    { say: "A bracket is a flat plate with a wall standing on it, used to hold things. Here the plate has a hole for a screw." },
    { say: "thick is how thick the plate and the wall are. Both use it, so they match.", point: "field:thick.value" },
    { say: "The subtract block cuts the screw hole out of the plate. The screw is a thin cylinder that goes all the way through.", point: "block:subtract#1" },
    { say: "The wall stands on top of the plate, using z, and is pushed to the back edge of the plate, using y. The union block joins it to the plate.", point: "block:wall" },
  ],
  build: `
    set name=thick value=5
    union name=bracket
      subtract name=base
        box name=plate w=40 d=30 h=thick
        cylinder name=screw r=3 h=20 y=5
      # flush with the back edge of the plate (y = -15) and standing on top of
      # it
      box name=wall w=40 d=thick h=30 y="thick / 2 - 15" z=thick
  `,
};

/**
 * The "Plate with holes" example: a rectangle with a hole near each corner, all
 * sized from variables at the top, so changing one number reshapes the plate.
 */
export const plateWithHoles: ExampleSpec = {
  id: "plate-with-holes",
  name: "Plate with holes",
  description: "Change width, depth, hole or edge at the top and the whole plate follows.",
  explain: [
    { say: "This is a flat plate with a hole near each corner. All the sizes come from the variables at the top, so changing one number reshapes the plate." },
    { say: "width and depth are how big the plate is.", point: "field:width.value" },
    { say: "edge is how far each hole is from the nearest sides. hole is how big each hole is.", point: "field:edge.value" },
    { say: "The plate is a rectangle, drawn flat first. The extrude block then stretches it up to make it thick.", point: "block:plate" },
    { say: "Each circle has the word hole ticked, so it cuts a hole instead of adding a shape. Its place is worked out from the width, depth and edge. That is why the holes follow when you change them.", point: "block:circle#1" },
  ],
  build: `
    set name=width value=60
    set name=depth value=40
    set name=hole value=3
    set name=edge value=8
    extrude name=plate height=4
      rectangle w=width h=depth
      # the plate is drawn about its middle, so a hole is \`edge\` in from each side:
      # half the width (or the depth) from the middle, less \`edge\`
      circle u="width / 2 - edge" v="depth / 2 - edge" r=hole hole
      circle u="edge - width / 2" v="depth / 2 - edge" r=hole hole
      circle u="width / 2 - edge" v="edge - depth / 2" r=hole hole
      circle u="edge - width / 2" v="edge - depth / 2" r=hole hole
  `,
};

/**
 * The "Row of holes" example: a repeat block makes each hole of a row, spaced
 * by a gap.
 */
export const rowOfHoles: ExampleSpec = {
  id: "row-of-holes",
  name: "Row of holes",
  description: "A repeat block makes the holes; change holes or gap at the top.",
  explain: [
    { say: "This is a bar with a row of holes in it. One repeat block makes all the holes, so you only draw one." },
    { say: "holes is how many holes there are, and gap is how far apart they are.", point: "field:holes.value" },
    { say: "The repeat block runs the blocks inside it again and again. It runs holes times.", point: "block:repeat#1" },
    { say: "The counter i is a number that goes up by one each time round, starting at 0. The first hole is number 0, the next is 1, and so on.", point: "field:repeat#1.counter" },
    { say: "Each hole is moved along x by its number times gap. The bar is made just long enough for all of them. The subtract block cuts every hole out of it.", point: "block:hole" },
  ],
  build: `
    set name=holes value=5
    set name=gap value=12
    subtract name=strip
      box name=bar w="holes * gap + gap" d=20 h=4
      repeat times=holes counter=i
        # the first hole is half a gap in from the left end, and each next one
        # a gap further along
        cylinder name=hole r=3 h=10 x="(i - (holes - 1) / 2) * gap"
  `,
};

/**
 * The "Ring of posts" example: a repeat block turns each post a little further
 * round the middle.
 */
export const ringOfPosts: ExampleSpec = {
  id: "ring-of-posts",
  name: "Ring of posts",
  description: "A repeat block turns each post a little further round the middle.",
  explain: [
    { say: "This is a round disc with a ring of posts standing on it. One repeat block places every post." },
    { say: "count is how many posts there are, and radius is how far they stand from the middle.", point: "field:count.value" },
    { say: "The repeat block does its work count times. The counter i is 0 for the first post, 1 for the second, and so on.", point: "field:repeat#1.counter" },
    { say: "Every post is made at the same place, out at x = radius. The transform block then turns it around the middle. The turn is i times 360 divided by count, so each post is one equal step further round.", point: "block:transform#1" },
  ],
  build: `
    set name=count value=8
    set name=radius value=20
    union name=ring
      cylinder name=disc r="radius + 4" h=2
      repeat times=count counter=i
        # a post out at x = radius, sunk a little into the disc, turned round
        # the middle by a whole number of steps
        transform rz="i * 360 / count"
          cylinder name=post r=2 h=10 x=radius z=1
  `,
};

/**
 * The "Stairs" example: a repeat block builds each step, using its counter `i`
 * for how high and how far along the step is.
 */
export const stairs: ExampleSpec = {
  id: "stairs",
  name: "Stairs",
  description: "A repeat block builds each step; the counter i says how high it is.",
  explain: [
    { say: "Stairs are a row of boxes. Each box is a little taller and a little further along than the one before. One repeat block builds them all." },
    { say: "steps is how many steps there are. rise is how much taller each step gets. run is how deep each step is.", point: "field:steps.value" },
    { say: "The repeat block builds one step each time round, steps times. The counter i is the number of the step, starting at 0.", point: "block:repeat#1" },
    { say: "The height is rise times i + 1, so the first step is one rise tall, and the next is two. The y is i times run, so each step starts further along.", point: "block:step" },
  ],
  build: `
    set name=steps value=6
    set name=rise value=10
    set name=run value=25
    union name=stairs
      repeat times=steps counter=i
        # step number i is as high as its number says, and one step further
        # along than the last
        box name=step w=60 d=run h="rise * (i + 1)" y="i * run"
  `,
};

/**
 * The "Airplane" example: a tapered body along y, a fin, and only the right
 * wing and tailplane, each swept back by a turn. A mirror with both on adds the
 * left ones, so the plane is the same on both sides. The wing and tailplane
 * start inside the body, so everything is one body.
 */
export const airplane: ExampleSpec = {
  id: "airplane",
  name: "Airplane",
  description: "Only the right wing and tailplane are built, swept back; mirror, with both on, adds the left ones, and all of it joins the body.",
  explain: [
    { say: "This airplane has a body, a fin, wings and a tail wing. You only build the right wing and tail wing, and a mirror makes the left ones." },
    { say: "The body is a cylinder that is wide at the tail and narrow at the nose. A transform block turns it on its side so it lies along y.", point: "block:transform#1" },
    { say: "The fin is a thin box standing up at the tail.", point: "block:fin" },
    { say: "The mirror block copies what is inside it to the other side. Because both is ticked, it keeps the original too. So the plane is the same on both sides.", point: "block:mirror#1" },
    { say: "The wing is a long flat box. It starts at the middle, inside the body, and a transform turns it so it sweeps back. span is how wide the wings are.", point: "block:wing" },
  ],
  build: `
    set name=span value=40
    union name=airplane
      # the body lies along y, with its nose toward negative y: the cylinder is
      # turned to lie down, wide at the tail and narrow at the nose
      transform y=22 z=5 rx=90
        cylinder name=body r=4 top=2 h=44
      # the fin stands on the middle, at the tail
      box name=fin w=1 d=8 h=8 y=18 z=7
      mirror axis=x both
        # only the right-hand side is built: the mirror makes the left
        # each starts at the middle (inside the body) and is turned back
        transform y=-3 z=4.2 rz=20
          box name=wing w=span d=9 h=1.5 x="span / 2"
        transform y=18 z=4.5 rz=15
          box name=tailplane w=14 d=5 h=1 x=7
  `,
};

/**
 * The "Align" example: one align block holding a plate (the anchor, which stays
 * where it is) and three pieces, each set off to a different place. Every piece
 * slides along x until its center matches the plate's; none moves in y or z.
 */
export const align: ExampleSpec = {
  id: "align",
  name: "Align",
  description: "The first shape inside stays; the others slide along one axis (x) to match its center. Try at min or max, or on y or z.",
  explain: [
    { say: "The align block lines shapes up with each other. The first shape stays where it is, and the others slide to match it." },
    { say: "The plate is first, so it is the anchor. It does not move.", point: "block:plate" },
    { say: "The axis is x, and at is center. So each of the other shapes slides left or right until its middle is in line with the middle of the plate.", point: "block:lineUp#1" },
    { say: "The post, the block and the slab started in different places. They only move along x. They stay where they were in y and z.", point: "block:post" },
  ],
  build: `
    lineUp axis=x at=center
      box name=plate w=60 d=40 h=4
      box name=post w=8 d=8 h=20 x=30 y=-35
      box name=block w=14 d=14 h=12 x=-30 y=35
      box name=slab w=6 d=20 h=16 x=45 y=55
  `,
};

/**
 * The "Place against" example: one place against block holding a base (the
 * anchor) and three pegs, each floating at a different height and place. Every
 * peg drops (or rises) on its own until it touches the top of the base; none
 * moves in x or y, and the pegs do not stack on each other.
 */
export const placeAgainst: ExampleSpec = {
  id: "place-against",
  name: "Place against",
  description: "The base stays; each peg moves along z until it touches the top of the base, wherever it started. Try side low, or on x or y.",
  explain: [
    { say: "The place against block moves shapes until they touch another shape. The first shape stays, and the others float to it." },
    { say: "The base is first, so it is the anchor and it does not move.", point: "block:base" },
    { say: "The axis is z, which is up and down, and the side is high, which is the top of the base. So each peg moves up or down until it touches the top.", point: "block:placeAgainst#1" },
    { say: "The pegs started at different heights, but they all end up sitting on the base. They do not move sideways, and they do not touch each other.", point: "block:peg 1" },
  ],
  build: `
    placeAgainst axis=z side=high
      box name=base w=60 d=40 h=6
      cylinder name="peg 1" r=4 h=14 x=-20 y=-10 z=30
      cylinder name="peg 2" r=3 h=20 y=10 z=-15
      cylinder name="peg 3" r=5 h=8 x=20 y=-5 z=12
  `,
};

/**
 * The "Spines on a curve" example: a stand on block holding a curved wing (the
 * cap of a big ball) and a repeat of spines that start flat above it. Each
 * spine comes down along z to the wing and is tipped to point away from it.
 */
export const spinesOnACurve: ExampleSpec = {
  id: "spines-on-a-curve",
  name: "Spines on a curve",
  description: "A row of spines each stand on a curved wing and lean to point away from it. Change spines, or the radius of the curve.",
  explain: [
    { say: "A row of spines starts in a straight line, up in the air. The stand on block moves each spine down until it rests on a curved surface." },
    { say: "spines is how many spines there are, and curve is how big the ball is that the curved surface comes from. A bigger ball is flatter.", point: "field:curve.value" },
    { say: "The wing is the curved surface. It is the top of a big ball, cut off by a box.", point: "block:wing" },
    { say: "The repeat block makes the spines in a straight row, all at the same height.", point: "block:repeat#1" },
    { say: "The stand on block slides each spine down along z until it touches the wing. It also leans each one to point away from the surface, and sinks it in a little so it joins.", point: "block:standOn#1" },
  ],
  build: `
    set name=spines value=9
    set name=curve value=120
    # the spines start in a straight row above the wing; the block stands each one on it
    # (a sphere sits on its z, so z = 20 - 2 * curve puts the top of the ball at 20)
    standOn axis=z side=high sink=1
      intersect name=wing
        sphere r=curve z="20 - 2 * curve"
        box w=150 d=50 h=30 z=0
      repeat times=spines counter=i
        cylinder name=spine r=1.5 h=18 x="-60 + i * 120 / (spines - 1)" z=40
  `,
};

/**
 * The "Label on a dome" example: a stand on block with bend to fit holds a dome
 * and a label (a plate with raised letters, in one piece). The label starts
 * flat above the dome, and is bent until it lies on it.
 */
export const labelOnADome: ExampleSpec = {
  id: "label-on-a-dome",
  name: "Label on a dome",
  description: "A plate with raised letters is bent to lie on a dome. Untick bend to fit to see it only tipped, with its edges in the air.",
  explain: [
    { say: "This makes a name plate with raised letters and bends it to fit on a dome, like a sticker on a ball." },
    { say: "The dome is the top of a big ball, cut off by a box.", point: "block:dome" },
    { say: "The label is a flat plate with letters on top. The union block joins them as one piece.", point: "block:label" },
    { say: "The stand on block lowers the label onto the dome. With bend ticked, it also bends the label so all of it lies on the curve, not just the middle.", point: "block:standOn#1" },
    { say: "To bend it, the label is cut into small pieces. edge is how big the pieces are. Smaller pieces give a smoother bend, but take longer.", point: "block:standOn#1" },
  ],
  build: `
    # bend to fit cuts the label into small pieces, so the smaller edge is, the smoother it is (and the slower)
    standOn bend edge=0.8 sink=0.4
      intersect name=dome
        sphere r=40 z=-40
        box w=90 d=90 h=45 z=0
      union name=label
        extrude name=plate height=1.5
          rectangle w=44 h=14 corner=3
        extrude name=letters offset=1.5 height=1
          text text=HELLO font=bold size=8
  `,
};

/**
 * The "Cup" example: a polygon of points revolved all the way around the
 * axis.
 */
export const cup: ExampleSpec = {
  id: "cup",
  name: "Cup",
  description: "A polygon revolved all the way around.",
  explain: [
    { say: "A cup is round, so this example draws half of its side view and spins it all the way around." },
    { say: "radius is how wide the cup is, and wall is how thick its side and bottom are.", point: "field:radius.value" },
    { say: "The polygon is a flat outline of the cup's side, drawn as a list of points. Each point has a u (how far from the middle) and a v (how high).", point: "block:polygon#1" },
    { say: "The outline goes out along the bottom, up the outside, across the rim, down the inside and back to the middle. The gap between the inside and outside lines is the wall.", point: "block:point#1" },
    { say: "The revolve block spins the outline around the middle line. The shape it sweeps out is the cup.", point: "block:cup" },
  ],
  build: `
    set name=radius value=15
    set name=wall value=2
    revolve name=cup
      polygon
        point u=0 v=0
        point u=radius v=0
        point u=radius v=30
        point u="radius - wall" v=30
        point u="radius - wall" v=wall
        point u=0 v=wall
  `,
};

/**
 * The "Open box" example: a box whose edges are rounded, then hollowed with
 * the top left open.
 */
export const openBox: ExampleSpec = {
  id: "open-box",
  name: "Open box",
  description: "shell hollows a box and leaves the top open; round takes the edges off.",
  explain: [
    { say: "This box is hollow and has no lid. It starts as a solid box. Then its edges are rounded and the inside is scooped out." },
    { say: "The box is a plain solid box.", point: "block:box" },
    { say: "The round block softens all the edges of the box so they are not sharp.", point: "block:round#1" },
    { say: "The shell block hollows out the box. open is top, so the top is left open like a tray. wall is how thick the sides are.", point: "field:wall.value" },
  ],
  build: `
    set name=wall value=2
    # the box's edges are rounded first, then it is hollowed out with the top
    # left open
    shell thickness=wall open=top
      round radius=1.5
        box name=box w=50 d=35 h=25
  `,
};

/**
 * The "Table with legs" example: a leg is a script, made once and
 * used four times. The leg's height is a global, since the leg cannot see the
 * variables of `build`.
 */
export const tableWithLegs: ExampleSpec = {
  id: "table-with-legs",
  name: "Table with legs",
  description: "A leg is a script, made once and used four times; legH, its height, is a global script so the leg can see it.",
  explain: [
    { say: "A table has one top and four identical legs. The leg is drawn only once, as a script, and used four times." },
    { say: "legH is how tall the legs are. It is in the global script, because a script can only see its own variables and the globals.", point: "field:legH.value" },
    { say: "The table top is a flat box. Its z is legH, so it sits on top of the legs.", point: "block:top" },
    { say: "A use block runs a script. Each of these four runs the leg script, and gives it a different corner as x and y.", point: "block:use#1" },
    { say: "The leg script is a thin tall box. It draws the leg at the x and y it was given. Edit it once and all four legs change.", point: "script:leg" },
  ],
  scripts: [
    {
      text: `
        set name=legH value=40
      `,
    },
    {
      name: BUILD,
      text: `
        set name=topW value=100
        set name=topD value=60
        set name=topT value=5
        set name=inset value=5
        union name=table
          box name=top w=topW d=topD h=topT z=legH
          use name=leg values="topW / 2 - inset, topD / 2 - inset"
          use name=leg values="inset - topW / 2, topD / 2 - inset"
          use name=leg values="topW / 2 - inset, inset - topD / 2"
          use name=leg values="inset - topW / 2, inset - topD / 2"
      `,
    },
    {
      name: "leg",
      inputs: "x, y",
      text: `
        # a script: written once, used four times with a different corner each time
        box name=leg w=5 d=5 h=legH x=x y=y
      `,
    },
  ],
};

/**
 * The "Tree" example: a branch (a script) that uses itself, smaller each time,
 * until its count runs out.
 */
export const tree: ExampleSpec = {
  id: "tree",
  name: "Tree",
  description: "A branch uses itself, smaller each time, until n runs out: the if is how it stops.",
  explain: [
    { say: "This tree is made by a script that uses itself. A branch is a trunk with two smaller branches on top, and each of those does the same, again and again." },
    { say: "The build script starts with one branch. It gives the length 30 and the number 4.", point: "block:use#1" },
    { say: "The branch script draws a trunk as long as len. Its width is one tenth of its length, so short branches are thin.", point: "script:branch" },
    { say: "Then it makes two more branches on top. Each is 0.7 times as long, and each one is leaning away to one side. The n tells them how many more times to do this, and it goes down by one each time.", point: "block:use#2" },
    { say: "The if block is how it stops. It only makes more branches while n is bigger than 1. Without it, the tree would never stop growing.", point: "block:if#1" },
  ],
  scripts: [
    {
      name: BUILD,
      text: `
        use name=branch values="30, 4"
      `,
    },
    {
      name: "branch",
      inputs: "len, n",
      text: `
        # a branch is a trunk with two smaller branches on top, until there are
        # none left: the if is the way it stops
        cylinder name=trunk r="len / 10" h=len
        if condition="n > 1"
          transform z=len
            transform ry=25
              use name=branch values="len * 0.7, n - 1"
            transform ry=-25
              use name=branch values="len * 0.7, n - 1"
      `,
    },
  ],
};
