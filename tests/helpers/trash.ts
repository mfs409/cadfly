import { trashRect } from "blockspression/src/ui/editor/geometry";
import { TEST_FRAME } from "./frame";

/**
 * The size of the smallest thing to touch in the tests that carry blocks: 44
 * pixels at the size the tests pretend the screen is
 */
export const TRASH_SIZE_FOR_TESTS = 0.37;

/** The middle of the trash, where a carried block is dropped to delete it */
export const trashAt = () => {
  const r = trashRect(TRASH_SIZE_FOR_TESTS, TEST_FRAME);
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
};
