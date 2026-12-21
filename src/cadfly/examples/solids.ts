import type { ExampleSpec } from "./types";

/**
 * Examples of solids made from points and faces.
 */

/**
 * The "Pyramid" example: a solid with vertices and no faces, which is the
 * smallest convex shape around its points.
 */
export const pyramid: ExampleSpec = {
  id: "pyramid",
  name: "Pyramid",
  description: "A solid with vertices and no faces is the smallest convex shape around its points: change side or tall.",
  explain: [
    { say: "A pyramid has a flat square bottom and a point on top. You do not draw its sides. You only give the corners, and CADFly wraps a skin around them." },
    { say: "side is how wide the square bottom is, and tall is how high the point is. Change them and the pyramid changes.", point: "field:side.value" },
    { say: "A vertex is one corner, given by three numbers: x, y and z. These four are the corners of the bottom. They sit at z = 0, half a side out from the middle in each direction.", point: "block:vertex#1" },
    { say: "The last vertex is the tip. It is in the middle, at x = 0 and y = 0, and as high as tall.", point: "block:vertex#5" },
    { say: "The faces section is empty. When there are no faces, CADFly stretches the smallest skin it can around all the corners, like shrink wrap. That gives the pyramid.", point: "block:solid#1" },
  ],
  build: `
    set name=side value=40
    set name=tall value=25
    # only vertices, and no faces: the solid is the smallest convex shape
    # around its five points (each vertex has its number on it)
    solid name=pyramid
      vertices
        vertex x="-side / 2" y="-side / 2" z=0
        vertex x="side / 2" y="-side / 2" z=0
        vertex x="side / 2" y="side / 2" z=0
        vertex x="-side / 2" y="side / 2" z=0
        vertex x=0 y=0 z=tall
      faces
  `,
};

/**
 * The "House" example: a solid with faces, which makes it exactly those faces:
 * a house with a gabled roof (10 vertices, 7 faces).
 */
export const house: ExampleSpec = {
  id: "house",
  name: "House",
  description: "Faces in the solid's second section make it exactly those faces: a house with a gabled roof (10 vertices, 7 faces).",
  explain: [
    { say: "This house is built by listing its corners and then its walls. The solid is exactly the walls you list, so the roof can have a peak." },
    { say: "wall is how tall the walls are, and roof is how high the top of the roof is.", point: "field:wall.value" },
    { say: "The first four vertices are the corners of the floor. The next four are the tops of the walls, straight above them. The last two are the two ends of the roof's peak.", point: "block:vertex#1" },
    { say: "A face is one flat wall, made by naming its corners by number. \"1 4 3 2\" means the first, fourth, third and second vertex. Here that is the floor.", point: "block:face#1" },
    { say: "The roof is two slanted faces, and the two ends of the house are five-sided faces. If you take a face away, the house has a hole in it, and CADFly tells you.", point: "block:solid#1" },
  ],
  build: `
    set name=wall value=20
    set name=roof value=30
    # with faces in the second section the solid is exactly those faces, so a
    # notch or a gable is possible (a hull would fill it in). Vertices 1 to 4
    # are the floor, 5 to 8 the tops of the walls, 9 and 10 the two ends of the
    # ridge of the roof. Take a face out and the solid has a gap, and says so.
    solid name=house
      vertices
        vertex x=-15 y=-10 z=0
        vertex x=15 y=-10 z=0
        vertex x=15 y=10 z=0
        vertex x=-15 y=10 z=0
        vertex x=-15 y=-10 z=wall
        vertex x=15 y=-10 z=wall
        vertex x=15 y=10 z=wall
        vertex x=-15 y=10 z=wall
        vertex x=-15 y=0 z=roof
        vertex x=15 y=0 z=roof
      faces
        face corners="1 4 3 2"
        face corners="1 2 6 5"
        face corners="3 4 8 7"
        face corners="1 5 9 8 4"
        face corners="2 3 7 10 6"
        face corners="5 6 10 9"
        face corners="8 9 10 7"
  `,
};

/**
 * The "Star" example: a three-dimensional star, made from vertices and faces
 * because it has notches that a convex hull would fill in.
 */
export const star: ExampleSpec = {
  id: "star",
  name: "Star",
  description: "A 3D star made from faces (14 vertices, 24 faces), since a hull would fill its notches. Change core and tip.",
  explain: [
    { say: "This star has spikes pointing out in many directions. You make it by listing its corners and then each little triangle of its skin." },
    { say: "core is how far the middle part reaches. tip is how far the spikes reach.", point: "field:core.value" },
    { say: "The first six vertices are the middle part. There is one on each side of the middle, up, down, left, right, front and back.", point: "block:vertex#1" },
    { say: "The last eight vertices are the tips of the spikes, one in each corner of a big box around the star.", point: "block:vertex#7" },
    { say: "Each face is one triangle. Every spike is made of three triangles joined at its tip. We list faces because spikes have dents between them, and shrink wrap would fill the dents in.", point: "block:face#1" },
  ],
  build: `
    # a three-dimensional star: an octahedron (vertices 1 to 6, one on each axis)
    # with a spike on each of its eight faces (vertices 7 to 14, one at each
    # corner of the cube around it). It has notches between the spikes, so it is
    # not a convex hull, and it is not an extrusion. Every face is listed
    # counterclockwise as seen from outside, so its outside is the solid side in
    # the 3D view: a spike that is a mirror image of the first (an odd number of
    # minus signs in its corner) goes round the other way
    set name=core value=10
    set name=tip value=20
    solid name=star
      vertices
        vertex x=core y=0 z=0
        vertex x=-core y=0 z=0
        vertex x=0 y=core z=0
        vertex x=0 y=-core z=0
        vertex x=0 y=0 z=core
        vertex x=0 y=0 z=-core
        vertex x=tip y=tip z=tip
        vertex x=tip y=tip z=-tip
        vertex x=tip y=-tip z=tip
        vertex x=tip y=-tip z=-tip
        vertex x=-tip y=tip z=tip
        vertex x=-tip y=tip z=-tip
        vertex x=-tip y=-tip z=tip
        vertex x=-tip y=-tip z=-tip
      # each spike is three triangles from its tip to the three corners of the
      # octahedron's face it stands on
      faces
        face corners="7 1 3"
        face corners="7 3 5"
        face corners="7 5 1"
        face corners="8 3 1"
        face corners="8 6 3"
        face corners="8 1 6"
        face corners="9 4 1"
        face corners="9 5 4"
        face corners="9 1 5"
        face corners="10 1 4"
        face corners="10 4 6"
        face corners="10 6 1"
        face corners="11 3 2"
        face corners="11 5 3"
        face corners="11 2 5"
        face corners="12 2 3"
        face corners="12 3 6"
        face corners="12 6 2"
        face corners="13 2 4"
        face corners="13 4 5"
        face corners="13 5 2"
        face corners="14 4 2"
        face corners="14 6 4"
        face corners="14 2 6"
  `,
};
