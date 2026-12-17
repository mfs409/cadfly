import type { Frame } from "blockspression/src/ui/editor/geometry";

/**
 * The room the tests pretend the blocks have: 16 by 9 meters, with a strip at
 * the top and the bottom that the blocks do not use, and the right of it left
 * to something else
 */
export const TEST_FRAME: Frame = { width: 16, height: 9, top: 0.85, bottom: 8.4, right: 9.6 };
