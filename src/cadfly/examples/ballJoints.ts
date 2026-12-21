import { BUILD } from "blockspression/src/language/types";
import { tagScript } from "./clearanceTag";
import type { ExampleSpec } from "./types";

/**
 * Ball and socket joints made of two parts that are printed apart and pushed
 * together afterwards: a mount that clicks onto a ball on a post, and a joint
 * whose socket stops the post at a set angle. In both, the socket's opening is
 * a cone that widens away from the cavity's rim, and six long slits cut the
 * socket into flaps that bend outward to let the ball in. `flex` bends the
 * flaps (mm at the rim), and the posed parts show the joint snapped on
 * (`apart` is 0) or lifted off (`apart` is more).
 */

/**
 * The "Ball stud mount" example: a ball on a post standing on a base plate,
 * and a second plate with a socket that clicks over the ball, like the mounts
 * of cameras, phones and robot limbs. The socket's opening is narrower than
 * the ball, so the six flaps of its socket have to bend apart to let the ball
 * in: `flex` bends them (mm at the rim, about 0.95 lets the ball pass). The
 * opening widens as a cone from the cavity's rim, so the post leans on that
 * rim and can tilt 35 degrees or more every way. `tilt` turns the socket plate
 * about the ball's middle, and `apart` lifts it off along the post.
 * `clearances` lays the parts out to print as one stud and a row of four
 * sockets with gaps `gap_step` apart, each marked with 1 to 4 pits, so the gap
 * that suits the printer can be chosen. `stud_part` makes the plate with the
 * ball, `socket_shell` makes the socket without slits, `socket_part` makes the
 * socket plate with the ball's middle at the origin, from an upper body and six
 * flaps, and `tag` makes the pits.
 */
export const ballStudMount: ExampleSpec = {
  id: "ball-stud-mount",
  name: "Ball stud mount",
  description: "A ball on a post and a six-flap socket plate that clicks over it: flex bends, tilt turns, apart lifts, clearances prints four gaps.",
  explain: [
    { say: "A ball stud mount is a ball on a post that clicks into a socket. Camera mounts, phone holders and robot arms use this kind of joint, because the socket can tilt and turn on the ball. This one prints in two parts: the stud with its ball, and a plate with a socket." },
    { say: "ball_r is how big the ball is, and gap is the room between the ball and the inside of the socket. If the gap is too small the parts stick together. If it is too big, the joint is loose.", point: "field:gap.value" },
    { say: "The opening of the socket is narrower than the ball. That is what holds the ball in. The opening is set from ball_r, so it grows when the ball grows.", point: "field:opening.value" },
    { say: "Six slits cut the socket into flaps. The number is slits, and each slit is slit_w wide. The flaps can bend outward to let the ball in, and then they spring back.", point: "field:slits.value" },
    { say: "flex bends the flaps apart, tilt tips the socket, and apart lifts it off the post. They are only for looking at the joint, and they do not change the shapes you print. Leave flex at 0 for a joint at rest.", point: "field:flex.value" },
    { say: "clearances lays the parts out to print: one stud and a row of four sockets with slightly different gaps. Try each one on your printer and keep the one that fits. Leave it at 0 to see the single joint.", point: "field:clearances.value" },
    { say: "The stud comes from the script stud_part. It is a round plate with four screw holes, a post, and a ball on top.", point: "script:stud_part" },
    { say: "socket_shell makes the cup of the socket with no slits. The cavity inside is a sphere, and the opening widens like a cone so the post can lean without catching.", point: "script:socket_shell" },
    { say: "socket_part takes that cup and cuts it into six flaps, with a plate on top. A repeat block makes the flaps one at a time, each turned a bit more around the axis.", point: "script:socket_part" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        set name=ball_r value=7
        set name=neck_r value=2.5
        set name=gap value=0.3
        # thin walls, so the flaps can bend
        set name=wall value=2
        # the opening is narrower than the ball, so the rim has to flex to let it in
        # (by ball_r minus the opening: 0.84 mm)
        set name=opening value="ball_r * 0.88"
        # six slits, slit_w wide, run from the rim up to slit_depth above the ball's
        # middle, so the flaps are long
        set name=slits value=6
        set name=slit_w value=1
        set name=slit_depth value=7
        # the opening widens as a cone this many degrees from the axis
        set name=cone_angle value=60
        set name=plate_t value=3
        set name=post value=16
        # the pose: flex bends the flaps outward (mm at the rim, 0 is at rest, about
        # 0.95 is the least that lets the ball through, so use 1 or more), tilt turns
        # the socket plate about the ball's middle, and apart lifts it off along the
        # post (0 is snapped on)
        set name=flex value=0
        set name=tilt value=0
        set name=apart value=0
        set name=plate_w value="2 * (ball_r + gap + wall) + 10"
        # a row to choose the clearance from: with clearances at 1 (and the pose
        # above ignored) there is one stud and a row of four sockets, laid flat to
        # print, whose gap is gap_step less than gap, gap, and then gap_step and
        # 2 * gap_step more (the stud does not depend on the gap). The sockets have
        # 1, 2, 3 and 4 pits in the flat face that lies on the bed, the first being
        # the smallest gap. Leave it at 0 for the one joint.
        set name=clearances value=0
        set name=gap_step value=0.1
        set name=row value="min(clearances, 1)"
        # how far apart the sockets in a row are
        set name=pitch value="plate_w + 6"
      `,
    },
    {
      name: BUILD,
      text: `
        transform x="0 - row * pitch"
          use name=stud_part values="ball_r, neck_r, plate_t, post, plate_w"
        repeat times="1 + 3 * row" counter=copy
          # each socket's gap is gap_step more than the one before (a row starts one
          # step below gap), and its pits count the copies. What is worked out from
          # the gap (the plate, the opening, the slot) is worked out again for each,
          # so a socket is the one that its gap alone would make.
          set name=shift value="row * (copy - 1) * gap_step"
          # the socket is drawn with the ball's middle at the origin, turned, and
          # then moved up to where the ball is (or, in a row, turned over so its plate
          # lies on the bed)
          transform rx="180 * row" ry="tilt * (1 - row)" x="row * copy * pitch" z="(plate_t + post + apart) * (1 - row) + row * (ball_r + gap + shift + wall + plate_t)"
            use name=socket_part values="ball_r, gap + shift, wall, opening, slits, slit_w, slit_depth, cone_angle, flex * (1 - row), plate_t, plate_w + 2 * shift, row * (copy + 1)"
      `,
    },
    {
      name: "stud_part",
      inputs: "ball_r, neck_r, plate_t, post, plate_w",
      text: `
        # A round base plate plate_w across with four mounting holes, and a post
        # of radius neck_r that carries a ball of radius ball_r, whose middle is
        # post above the plate.
        subtract name=stud
          union
            cylinder name=base r="plate_w / 2" h=plate_t
            cylinder name=post r=neck_r h="plate_t + post"
            sphere name=ball r=ball_r z="plate_t + post - ball_r"
          repeat times=4 counter=i
            cylinder name="mounting hole" r=1.6 h="plate_t + 2" z=-1 x="plate_w / 3 * cos(45 + 90 * i)" y="plate_w / 3 * sin(45 + 90 * i)"
      `,
    },
    {
      name: "socket_shell",
      inputs: "cavity, wall, opening, cone_angle",
      text: `
        # A socket without slits, with the cavity's middle at the origin and the
        # opening below it. The outside is a cylinder wall thick from the middle up,
        # and a cone below that narrows to the rim, so the wall is thinner there.
        # The cavity is a sphere. The opening is a cone from the cavity's rim (where
        # the sphere is opening wide) that widens downward by cone_angle from the
        # axis, so the post leans on the rim and nothing else.
        set name=outer value="cavity + wall"
        # the rim is this far below the middle, and the socket ends a lip below it
        set name=rim value="sqrt(cavity * cavity - opening * opening)"
        set name=lip value=1
        set name=bottom value="rim + lip"
        set name=mouth value="opening + (bottom - rim) * tan(cone_angle)"
        subtract name="socket shell"
          union name=outside
            cylinder name=taper r="min(outer, mouth + 0.8)" top=outer h=bottom z="0 - bottom"
            cylinder name=upper r=outer h=outer
          sphere name=cavity r=cavity z="0 - cavity"
          # it starts a little above the rim, narrower, inside the cavity
          cylinder name=countersink r="mouth + tan(cone_angle)" top="opening - 0.3 * tan(cone_angle)" h="lip + 1.3" z="0 - bottom - 1"
      `,
    },
    {
      name: "socket_part",
      inputs: "ball_r, gap, wall, opening, slits, slit_w, slit_depth, cone_angle, flex, plate_t, plate_w, n",
      text: `
        # A plate plate_w across with four mounting holes, and under it a socket
        # for a ball of radius ball_r with its middle at the origin. The cavity is
        # bigger than the ball by gap. Above the slits the socket and plate are one
        # body, and below them it is slits flaps, each turned outward about a line
        # across the axis at the top of its slits (square to the flap), by the
        # angle that moves the rim out by flex. Turned that way, no part of the
        # cavity moves toward the ball. Each flap reaches a little above the slits
        # into the upper body, so they stay joined whatever the angle. The plate's
        # top has n pits (none if n is 0) that say which copy of a row it is.
        set name=cavity value="ball_r + gap"
        set name=outer value="cavity + wall"
        set name=rim value="sqrt(cavity * cavity - opening * opening)"
        set name=hinge value=1.5
        # the flap is this long, from the foot of its slit to the rim
        set name=flap_length value="slit_depth + rim"
        # the angle (degrees) that moves the rim by flex, for a small angle
        set name=bend value="flex / flap_length * 180 / pi"
        # the flex that lets the ball in (the rim also drops as a flap turns, so it
        # takes about 12 % more than the opening is narrower), with a little to spare
        set name=snap value="1.2 * (ball_r - opening)"
        # a flap bent by flex is stretched by about 1.5 * wall * flex / flap_length^2
        # (the share of its length) at its foot: for snap that is 0.026, under the
        # 3 % that PLA and PETG take
        set name=strain value="1.5 * wall * snap / (flap_length * flap_length)"
        # the first slit is turned off the axes, so none lies in the plane the joint
        # tilts in
        set name=slit_turn value=15
        # half the angle one flap takes up, and how far its edges are moved over to
        # leave a slit_w slit
        set name=half value="180 / slits"
        set name=apex value="slit_w / 2 / sin(half)"
        subtract name="socket part"
          union
            intersect name="upper body"
              use name=socket_shell values="cavity, wall, opening, cone_angle"
              cylinder name=above r="outer + 1" h="outer + 1 - slit_depth" z=slit_depth
            box name=plate w=plate_w d=plate_w h="plate_t + 0.5" z="outer - 0.5"
            repeat times=slits counter=i
              transform rz="slit_turn + half + 2 * half * i"
                transform ry="0 - bend" z=slit_depth
                  transform z="0 - slit_depth"
                    intersect name=flap
                      use name=socket_shell values="cavity, wall, opening, cone_angle"
                      extrude name=wedge offset="0 - outer - 2" height="outer + 2 + slit_depth + hinge"
                        polygon
                          point u=apex v=0
                          point u="apex + 3 * outer * cos(half)" v="3 * outer * sin(half)"
                          point u="apex + 3 * outer * cos(half)" v="0 - 3 * outer * sin(half)"
          repeat times=4 counter=i
            cylinder name="mounting hole" r=1.6 h="plate_t + 2" z="outer - 1" x="(plate_w / 2 - 4) * sqrt(2) * cos(45 + 90 * i)" y="(plate_w / 2 - 4) * sqrt(2) * sin(45 + 90 * i)"
          transform z="outer + plate_t"
            use name=tag values=n
      `,
    },
    tagScript,
  ],
};

/**
 * The "Limited ball joint" example: a ball on a post that clicks into a
 * socket, whose opening is cut so that the post leans freely up to `max_tilt`
 * degrees, in every direction, and then meets the socket's edge and stops.
 * The edge is the cavity's rim, at the angle from the post that is `max_tilt`
 * plus the angle the post's own width takes up, as seen from the ball's
 * middle, and the opening widens as a cone below it so nothing else is in the
 * way. Because the rim is that narrow, six long flaps (slits from the rim up
 * to `slit_depth` past the ball's middle) bend outward to let the ball in:
 * `flex` bends them (mm at the rim, about 1.7 lets the ball pass at the
 * default `max_tilt`). `tilt` turns the post and ball about the ball's middle,
 * and `apart` lifts the socket off. `clearances` lays the parts out to print
 * as one stud and a row of four sockets with gaps `gap_step` apart, each marked
 * with 1 to 4 pits, so the gap that suits the printer can be chosen.
 * `stud_part` makes the foot, post and ball with the ball's middle at the
 * origin, `socket_shell` makes the socket without slits, `socket_part` makes
 * the socket from an upper body and the six flaps, and `tag` makes the pits.
 */
export const limitedBallJoint: ExampleSpec = {
  id: "limited-ball-joint",
  name: "Limited ball joint",
  description: "A snap-together ball and six-flap socket that stops the post at max_tilt: flex, tilt, apart; clearances prints four gaps to try.",
  explain: [
    { say: "A limited ball joint lets the post lean in any direction, but only up to a set angle. Then it stops. This is useful for a joint that should not bend too far, like a toy robot's neck. Like a normal ball joint, the ball clicks into the socket." },
    { say: "max_tilt is the most the post may lean, measured in degrees. Change it and the socket is redrawn to stop the post at the new angle.", point: "field:max_tilt.value" },
    { say: "The post stops where it touches the edge of the opening. A few steps of arithmetic work out how wide the opening must be so that the edge is touched at max_tilt. The answer is the variable opening.", point: "field:opening.value" },
    { say: "The opening must stay narrower than the ball, so the ball cannot come out. That means max_tilt cannot be made too large.", point: "field:opening.value" },
    { say: "Six slits cut the socket into flaps that bend out to let the ball in. slits says how many, and slit_depth says how far up they go.", point: "field:slit_depth.value" },
    { say: "flex bends the flaps, tilt leans the post, and apart lifts the socket off. These only show the joint in a different pose.", point: "field:tilt.value" },
    { say: "clearances prints one stud and four sockets with slightly different gaps, so you can find the gap that fits your printer.", point: "field:clearances.value" },
    { say: "The stud comes from stud_part: a foot, a post and a ball with its middle at the origin. The socket comes from socket_part, which makes the upper body and six flaps with socket_shell.", point: "script:stud_part" },
    { say: "In build, a repeat block makes each socket for the row. It works out a new opening for each gap, so every socket still stops the post at the same angle.", point: "block:repeat#1" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        set name=ball_r value=8
        set name=neck_r value=3
        set name=gap value=0.3
        # thin walls, so the flaps can bend
        set name=wall value=2
        # how far the post leans, in every direction, before it meets the socket's
        # edge (the opening that makes this must stay narrower than the ball, so
        # this cannot be too large)
        set name=max_tilt value=30
        set name=foot_t value=3
        set name=post value=16
        # six slits, slit_w wide, run from the rim up to slit_depth above the ball's
        # middle, so the flaps are long
        set name=slits value=6
        set name=slit_w value=1
        set name=slit_depth value=8.5
        # the opening widens as a cone this many degrees from the axis
        set name=cone_angle value=60
        # the pose: flex bends the flaps outward (mm at the rim, 0 is at rest, about
        # 1.7 is the least that lets the ball through, so use 1.8 or more), tilt
        # leans the post about the ball's middle, and apart lifts the socket off (0
        # is snapped on)
        set name=flex value=0
        set name=tilt value=0
        set name=apart value=0
        # the ball's middle is this high when the post stands up
        set name=center value="foot_t + post"
        # the socket's edge: the cavity (radius ball_r + gap) has its rim at the angle
        # beta from straight down, where beta is max_tilt plus the angle (neck_r /
        # cavity is its sine) that the post's width takes up; the opening is the
        # rim's radius
        set name=cavity value="ball_r + gap"
        set name=sin_post value="neck_r / cavity"
        set name=cos_post value="sqrt(1 - sin_post * sin_post)"
        set name=sin_beta value="sin(max_tilt) * cos_post + cos(max_tilt) * sin_post"
        set name=opening value="cavity * sin_beta"
        # a row to choose the clearance from: with clearances at 1 (and the pose
        # above ignored) there is one stud and a row of four sockets, laid flat to
        # print, whose gap is gap_step less than gap, gap, and then gap_step and
        # 2 * gap_step more (the stud does not depend on the gap). The sockets have
        # 1, 2, 3 and 4 pits in the flat face that lies on the bed, the first being
        # the smallest gap. Leave it at 0 for the one joint.
        set name=clearances value=0
        set name=gap_step value=0.1
        set name=row value="min(clearances, 1)"
        # how far apart the sockets in a row are
        set name=pitch value="2 * (cavity + wall) + 8"
      `,
    },
    {
      name: BUILD,
      text: `
        # the stud is drawn with the ball's middle at the origin, leaned, and then
        # moved up to where it stands (or, in a row, set down with its foot on the bed)
        transform ry="tilt * (1 - row)" x="0 - row * pitch" z="center * (1 - row) + row * (post + foot_t)"
          use name=stud_part values="ball_r, neck_r, foot_t, post"
        repeat times="1 + 3 * row" counter=copy
          # each socket's gap is gap_step more than the one before (a row starts one
          # step below gap), and its pits count the copies. What is worked out from
          # the gap (the plate, the opening, the slot) is worked out again for each,
          # so a socket is the one that its gap alone would make.
          set name=shift value="row * (copy - 1) * gap_step"
          # the opening that stops the post at max_tilt, worked out again for this
          # socket's cavity (it is the opening above when shift is 0)
          set name=here value="cavity + shift"
          set name=opening_here value="opening + here * (sin(max_tilt) * sqrt(1 - neck_r * neck_r / (here * here)) + cos(max_tilt) * neck_r / here) - cavity * (sin(max_tilt) * cos_post + cos(max_tilt) * sin_post)"
          # in a row the socket is turned over so its flat top lies on the bed
          transform rx="180 * row" x="row * copy * pitch" z="(center + apart) * (1 - row) + row * (cavity + shift + wall)"
            use name=socket_part values="here, wall, opening_here, slits, slit_w, slit_depth, cone_angle, flex * (1 - row), ball_r, row * (copy + 1)"
      `,
    },
    {
      name: "stud_part",
      inputs: "ball_r, neck_r, foot_t, post",
      text: `
        # A ball of radius ball_r with its middle at the origin, on a post of
        # radius neck_r that stands on a round foot, post below the ball.
        union name="stud part"
          sphere name=ball r=ball_r z="0 - ball_r"
          cylinder name=post r=neck_r h="post + 1" z="0 - post"
          cylinder name=foot r="ball_r + 4" h=foot_t z="0 - post - foot_t"
      `,
    },
    {
      name: "socket_shell",
      inputs: "cavity, wall, opening, cone_angle",
      text: `
        # A socket without slits, with the cavity's middle at the origin and the
        # opening below it. The outside is a cylinder wall thick from the middle up,
        # and a cone below that narrows to the rim, so the wall is thinner there.
        # The cavity is a sphere. The opening is a cone from the cavity's rim (where
        # the sphere is opening wide) that widens downward by cone_angle from the
        # axis, so the post leans on the rim and nothing else.
        set name=outer value="cavity + wall"
        # the rim is this far below the middle, and the socket ends a lip below it
        set name=rim value="sqrt(cavity * cavity - opening * opening)"
        set name=lip value=1
        set name=bottom value="rim + lip"
        set name=mouth value="opening + (bottom - rim) * tan(cone_angle)"
        subtract name="socket shell"
          union name=outside
            cylinder name=taper r="min(outer, mouth + 0.8)" top=outer h=bottom z="0 - bottom"
            cylinder name=upper r=outer h=outer
          sphere name=cavity r=cavity z="0 - cavity"
          # it starts a little above the rim, narrower, inside the cavity
          cylinder name=countersink r="mouth + tan(cone_angle)" top="opening - 0.3 * tan(cone_angle)" h="lip + 1.3" z="0 - bottom - 1"
      `,
    },
    {
      name: "socket_part",
      inputs: "cavity, wall, opening, slits, slit_w, slit_depth, cone_angle, flex, ball_r, n",
      text: `
        # A socket whose cavity has radius cavity and its middle at the origin, with
        # the opening below it, narrower than the ball: its rim is where the post
        # stops. Above the slits the socket is one body, and below them it is slits
        # flaps, each turned outward about a line across the axis at the top of its
        # slits (square to the flap), by the angle that moves the rim out by flex.
        # Turned that way, no part of the cavity moves toward the ball. Each flap
        # reaches a little above the slits into the upper body, so they stay joined
        # whatever the angle.
        set name=outer value="cavity + wall"
        set name=rim value="sqrt(cavity * cavity - opening * opening)"
        set name=hinge value=1.5
        # the flap is this long, from the foot of its slit to the rim
        set name=flap_length value="slit_depth + rim"
        # the angle (degrees) that moves the rim by flex, for a small angle
        set name=bend value="flex / flap_length * 180 / pi"
        # the flex that lets the ball in (the rim also drops as a flap turns, so it
        # takes about 12 % more than the opening is narrower), with a little to spare
        set name=snap value="1.2 * (ball_r - opening)"
        # a flap bent by flex is stretched by about 1.5 * wall * flex / flap_length^2
        # (the share of its length) at its foot: for snap that is 0.029, under the
        # 3 % that PLA and PETG take at the default max_tilt (a smaller one needs a
        # smaller opening and so more flex)
        set name=strain value="1.5 * wall * snap / (flap_length * flap_length)"
        # the first slit is turned off the axes, so none lies in the plane the post
        # leans in
        set name=slit_turn value=15
        # half the angle one flap takes up, and how far its edges are moved over to
        # leave a slit_w slit
        set name=half value="180 / slits"
        set name=apex value="slit_w / 2 / sin(half)"
        union name="socket part"
          subtract name="upper body"
            intersect name=top
              use name=socket_shell values="cavity, wall, opening, cone_angle"
              cylinder name=above r="outer + 1" h="outer + 1 - slit_depth" z=slit_depth
            transform z=outer
              use name=tag values=n
          repeat times=slits counter=i
            transform rz="slit_turn + half + 2 * half * i"
              transform ry="0 - bend" z=slit_depth
                transform z="0 - slit_depth"
                  intersect name=flap
                    use name=socket_shell values="cavity, wall, opening, cone_angle"
                    extrude name=wedge offset="0 - outer - 2" height="outer + 2 + slit_depth + hinge"
                      polygon
                        point u=apex v=0
                        point u="apex + 3 * outer * cos(half)" v="3 * outer * sin(half)"
                        point u="apex + 3 * outer * cos(half)" v="0 - 3 * outer * sin(half)"
      `,
    },
    tagScript,
  ],
};

/**
 * The "C-shaped ball socket" example: a ball on a post, and a plate with a
 * socket that is open down one side, like a letter C seen from above. The ball
 * is pushed in sideways through the slot (which is narrower than the ball), so
 * the socket's two arms have to bend apart: `flex` bends them (mm at the
 * socket's outer edge, about 2 lets the ball pass, and 2.4 does with room to spare). Once it is in, the post
 * leans freely out through the slot, up to `max_tilt` degrees from straight
 * down, which is more than a quarter turn, and the other way it leans about
 * 40 degrees before it meets the rim of the opening below the ball. Only two
 * arms hold the ball in, so the grip is weaker than a closed socket's. `tilt`
 * turns the post about the ball's middle (negative leans it out through the
 * slot), and `slide` moves the socket away from the slot's side, off the ball.
 * `clearances` lays the parts out to print as one stud and a row of four
 * sockets with gaps `gap_step` apart, each marked with 1 to 4 pits, so the gap
 * that suits the printer can be chosen. `stud_part` makes the foot, post and
 * ball with the ball's middle at the origin, `socket_shell` makes the cup
 * without the slot, `c_shell` makes the cup with the slot, `socket_part` makes
 * the plate and the cup, from the back and top of the cup and its two arms, and
 * `tag` makes the pits.
 */
export const cSocketBallJoint: ExampleSpec = {
  id: "c-socket-ball-joint",
  name: "C-shaped ball socket",
  description: "A ball that snaps sideways into an open C socket and leans 120 degrees out the slot: flex, tilt; clearances prints four gaps.",
  explain: [
    { say: "A C-shaped ball socket is open down one side, like the letter C seen from above. The ball is pushed in sideways through the opening. Once it is in, the post can lean a very long way out through the open side, even more than a quarter turn." },
    { say: "slot_w is how wide the opening on the side is. It is narrower than the ball, so the ball is held in until the two arms of the C bend apart.", point: "field:slot_w.value" },
    { say: "max_tilt is how far the post can lean out through the slot, in degrees.", point: "field:max_tilt.value" },
    { say: "flex bends the two arms apart, tilt turns the post, and slide moves the socket sideways off the ball. These show the joint in different poses.", point: "field:flex.value" },
    { say: "gap is the room between the ball and the cavity. clearances lays out one stud and four sockets with different gaps, so you can find the gap that fits your printer.", point: "field:clearances.value" },
    { say: "The stud comes from stud_part, which makes a ball on a post standing on a foot.", point: "script:stud_part" },
    { say: "The cup comes from socket_shell, which has a round cavity. Then c_shell cuts a slot out of its side, and that makes the C shape.", point: "script:c_shell" },
    { say: "socket_part builds the plate from pieces: the back of the cup, the top of the cup, and the two arms. The back and top stay still, but each arm is turned a little by flex.", point: "script:socket_part" },
    { say: "The two arms are made by a repeat block that runs twice. The variable side is 1 the first time and -1 the second, so one arm bends one way and the other bends the other way.", point: "field:side.value" },
  ],
  scripts: [
    {
      collapsed: true,
      text: `
        set name=ball_r value=7
        set name=neck_r value=2.5
        set name=gap value=0.3
        # thin walls, so the arms can bend
        set name=wall value=2
        # the post leans freely out through the slot up to this many degrees from
        # straight down (more than 90 means the post points a little upward)
        set name=max_tilt value=120
        # the slot is this wide, which is narrower than the ball, so the ball is
        # held in until the arms bend apart
        set name=slot_w value="ball_r * 1.6"
        # the rim of the opening below the ball is narrower than the ball: the
        # post leans on it on the closed side, about 40 degrees
        set name=opening value="ball_r * 0.88"
        # the opening widens as a cone this many degrees from the axis
        set name=cone_angle value=60
        set name=foot_t value=3
        set name=post value=18
        set name=plate_t value=3
        # how far the arms reach into the back and the top, so they stay joined
        set name=hinge value=1
        # the pose: flex bends the arms apart (mm at the outer edge, 0 is at rest,
        # about 2 is the least that lets the ball through, so use 2.4 or more),
        # tilt turns the post about the ball's middle (negative leans it out
        # through the slot), and slide moves the socket back from the slot's side,
        # off the ball (0 is snapped on, about 25 is clear)
        set name=flex value=0
        set name=tilt value=0
        set name=slide value=0
        # the ball's middle is this high when the post stands up
        set name=center value="foot_t + post"
        set name=cavity value="ball_r + gap"
        set name=socket_outer value="cavity + wall"
        # the slot's top: the highest the post's edge gets, where it leaves the
        # socket, when it has leant max_tilt (with half a millimeter to spare)
        set name=slot_top value="0 - socket_outer * cos(max_tilt) + neck_r * sin(max_tilt) + 0.5"
        set name=plate_w value="2 * socket_outer + 6"
        # a row to choose the clearance from: with clearances at 1 (and the pose
        # above ignored) there is one stud and a row of four sockets, laid flat to
        # print, whose gap is gap_step less than gap, gap, and then gap_step and
        # 2 * gap_step more (the stud does not depend on the gap). The sockets have
        # 1, 2, 3 and 4 pits in the flat face that lies on the bed, the first being
        # the smallest gap. Leave it at 0 for the one joint.
        set name=clearances value=0
        set name=gap_step value=0.1
        set name=row value="min(clearances, 1)"
        # how far apart the sockets in a row are
        set name=pitch value="plate_w + 6"
      `,
    },
    {
      name: BUILD,
      text: `
        transform ry="tilt * (1 - row)" x="0 - row * pitch" z="center * (1 - row) + row * (post + foot_t)"
          use name=stud_part values="ball_r, neck_r, foot_t, post"
        repeat times="1 + 3 * row" counter=copy
          # each socket's gap is gap_step more than the one before (a row starts one
          # step below gap), and its pits count the copies. What is worked out from
          # the gap (the plate, the opening, the slot) is worked out again for each,
          # so a socket is the one that its gap alone would make.
          set name=shift value="row * (copy - 1) * gap_step"
          # in a row the socket is turned over so its plate lies on the bed
          transform rx="180 * row" x="(0 - slide) * (1 - row) + row * copy * pitch" z="center * (1 - row) + row * (cavity + shift + wall + plate_t)"
            use name=socket_part values="cavity + shift, wall, opening, cone_angle, slot_w, slot_top - shift * cos(max_tilt), hinge, flex * (1 - row), ball_r, plate_t, plate_w + 2 * shift, row * (copy + 1)"
      `,
    },
    {
      name: "stud_part",
      inputs: "ball_r, neck_r, foot_t, post",
      text: `
        # A ball of radius ball_r with its middle at the origin, on a post of
        # radius neck_r that stands on a round foot, post below the ball.
        union name="stud part"
          sphere name=ball r=ball_r z="0 - ball_r"
          cylinder name=post r=neck_r h="post + 1" z="0 - post"
          cylinder name=foot r="ball_r + 2" h=foot_t z="0 - post - foot_t"
      `,
    },
    {
      name: "socket_shell",
      inputs: "cavity, wall, opening, cone_angle",
      text: `
        # A cup without a slot, with the cavity's middle at the origin and the
        # opening below it. The outside is a cylinder wall thick from the middle up,
        # and a cone below that narrows to the rim, so the wall is thinner there.
        # The cavity is a sphere. The opening is a cone from the cavity's rim (where
        # the sphere is opening wide) that widens downward by cone_angle from the
        # axis, so the post leans on the rim and nothing else.
        set name=outer value="cavity + wall"
        # the rim is this far below the middle, and the cup ends a lip below it
        set name=rim value="sqrt(cavity * cavity - opening * opening)"
        set name=lip value=1
        set name=bottom value="rim + lip"
        set name=mouth value="opening + (bottom - rim) * tan(cone_angle)"
        subtract name="socket shell"
          union name=outside
            cylinder name=taper r="min(outer, mouth + 0.8)" top=outer h=bottom z="0 - bottom"
            cylinder name=upper r=outer h=outer
          sphere name=cavity r=cavity z="0 - cavity"
          # it starts a little above the rim, narrower, inside the cavity
          cylinder name=countersink r="mouth + tan(cone_angle)" top="opening - 0.3 * tan(cone_angle)" h="lip + 1.3" z="0 - bottom - 1"
      `,
    },
    {
      name: "c_shell",
      inputs: "cavity, wall, opening, cone_angle, slot_w, slot_top",
      text: `
        # The cup with a slot slot_w wide cut out of its side towards +x, from the
        # bottom up to slot_top, from the cavity's middle outward.
        set name=outer value="cavity + wall"
        subtract name="c shell"
          use name=socket_shell values="cavity, wall, opening, cone_angle"
          box name=slot w="outer + 2" d=slot_w h="slot_top + cavity + 2" x="(outer + 2) / 2" z="0 - cavity - 2"
      `,
    },
    {
      name: "socket_part",
      inputs: "cavity, wall, opening, cone_angle, slot_w, slot_top, hinge, flex, ball_r, plate_t, plate_w, n",
      text: `
        # A plate plate_w across with four mounting holes on top of a C-shaped
        # cup for a ball of radius ball_r with its middle at the origin, open
        # towards +x. Below slot_top the cup is two arms, one each side of the
        # slot, that are turned about an upright line through the back of the
        # cavity (turned that way, no part of the cavity moves toward the ball) by
        # the angle that moves their outer ends apart by flex. The back and the top
        # of the cup stay still. The arms reach a little into the back and the top
        # (hinge), so they stay joined whatever the angle.
        set name=outer value="cavity + wall"
        # the line the arms turn about is this far from the middle, behind it
        set name=back value="0 - cavity"
        # the arms are as long as from that line to the outer edge
        set name=arm_length value="outer - back"
        # the angle (degrees) that moves their ends by flex, for a small angle
        set name=bend value="flex / arm_length * 180 / pi"
        # where the slot's edge meets the cavity (across the middle), which is where
        # the ball is stopped as it goes in
        set name=edge value="sqrt(cavity * cavity - slot_w * slot_w / 4)"
        # the flex that lets the ball in: each side has to open by the ball's radius
        # less half the slot, at that place, with a little to spare
        set name=snap value="1.2 * (ball_r - slot_w / 2) * arm_length / (edge - back)"
        # an arm bent by flex is stretched by about 1.5 * wall * flex / arm_length^2
        # (the share of its length) at its foot: for snap that is under the 3 % that
        # PLA and PETG take, as a rough estimate since the arm is not one thickness
        set name=strain value="1.5 * wall * snap / (arm_length * arm_length)"
        # the bottom of everything, a little below the cup
        set name=low value="0 - cavity - 2"
        union name="socket part"
          intersect name=back_of_cup
            use name=c_shell values="cavity, wall, opening, cone_angle, slot_w, slot_top"
            box name=behind w="back + outer + 2" d="2 * outer + 4" h="outer + 1 - low" x="(back - outer - 2) / 2" z=low
          intersect name=top_of_cup
            use name=c_shell values="cavity, wall, opening, cone_angle, slot_w, slot_top"
            box name=above w="2 * outer + 4" d="2 * outer + 4" h="outer + 1 - slot_top" z=slot_top
          repeat times=2 counter=i
            # the arm at +y, then the arm at -y turned the other way
            set name=side value="1 - 2 * i"
            transform rz="side * bend" x=back
              transform x="0 - back"
                intersect name=arm
                  use name=c_shell values="cavity, wall, opening, cone_angle, slot_w, slot_top"
                  box name="arm region" w="outer + 2 - back + hinge" d="outer + 2" h="slot_top + hinge - low" x="(outer + 2 + back - hinge) / 2" y="side * (outer + 2) / 2" z=low
          subtract name=plate
            box name=plate w=plate_w d=plate_w h="plate_t + 0.5" z="outer - 0.5"
            repeat times=4 counter=i
              cylinder name="mounting hole" r=1.6 h="plate_t + 2" z="outer - 1" x="(plate_w / 2 - 4) * sqrt(2) * cos(45 + 90 * i)" y="(plate_w / 2 - 4) * sqrt(2) * sin(45 + 90 * i)"
            transform z="outer + plate_t"
              use name=tag values=n
      `,
    },
    tagScript,
  ],
};
