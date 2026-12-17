<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import type { Snapshot } from "../app/controller";
import { HOLD_MS, Intent, fingerIntent } from "./palettePress";
import { rovingTabs } from "./rovingTabs";
import { useController } from "./injection";

/**
 * The palette, as page elements: a tab list and a button for each block. A
 * press on a block hands the pointer to the canvas, which then carries the
 * block, so that a drag from here into the blocks works as a drag does on the
 * canvas. A mouse or a pen drags at once. A finger drags only after it is held
 * still for a moment or moves sideways, so that a swipe up or down scrolls the
 * palette, and a quick tap adds the block at the end. For the keyboard: the
 * arrows choose a tab, Enter (or Down) goes down into its blocks, Up and Down
 * move between the blocks, Enter or Space adds the block at the end, and Up
 * from the first block or Esc goes back to the tabs.
 */
const props = defineProps<{ snap: Snapshot }>();
const app = useController();
/** The tab showing: the identifier of a kind of block. */
const category = ref("shapes");
/** The mode in force: the palette is worked out again only when this changes, not at every change of the snapshot. */
const mode = computed(() => props.snap.mode);
/** The tabs and blocks, worked out again whenever the mode changes. */
const palette = computed(() => {
  void mode.value; // the mode decides what is offered
  return app.palette(category.value);
});

/**
 * A finger that is down on a block and has not yet become a drag or a scroll.
 */
let finger: { pointerId: number; kind: string; x: number; y: number; at: number; timer: number } | undefined;
/**
 * Stops the page scrolling under a drag that a finger started, if one is on.
 */
let stopScrolling: (() => void) | undefined;

/** Forget the finger that was down, and the timer that was waiting on it. */
function forgetFinger() {
  if (finger) clearTimeout(finger.timer);
  finger = undefined;
}

/**
 * Hand the pointer to the canvas, which carries the block from here, and keep
 * the browser from scrolling while a finger carries it.
 */
function beginDrag(pointerId: number, kind: string, x: number, y: number, touch: boolean) {
  app.beginPaletteDrag(pointerId, kind, x, y);
  if (!touch) return;
  const block = (e: Event) => e.preventDefault();
  const end = () => {
    document.removeEventListener("touchmove", block);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    stopScrolling = undefined;
  };
  document.addEventListener("touchmove", block, { passive: false });
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
  stopScrolling = end;
}

/**
 * A block was pressed: the canvas follows the pointer from here, now or soon.
 */
function press(e: PointerEvent, kind: string) {
  if (e.button !== 0) return;
  forgetFinger();
  if (e.pointerType !== "touch") {
    e.preventDefault();
    beginDrag(e.pointerId, kind, e.clientX, e.clientY, false);
    return;
  }
  const down = { pointerId: e.pointerId, kind, x: e.clientX, y: e.clientY, at: performance.now(), timer: 0 };
  down.timer = window.setTimeout(() => {
    if (finger !== down) return;
    finger = undefined;
    beginDrag(down.pointerId, kind, down.x, down.y, true);
  }, HOLD_MS);
  finger = down;
}

/** A finger that is down moved: it is a drag, a scroll, or still undecided. */
function move(e: PointerEvent) {
  const down = finger;
  if (!down || e.pointerId !== down.pointerId) return;
  const intent = fingerIntent(e.clientX - down.x, e.clientY - down.y, performance.now() - down.at);
  if (intent === Intent.Wait) return;
  forgetFinger();
  if (intent === Intent.Drag) beginDrag(e.pointerId, down.kind, e.clientX, e.clientY, true);
}

/** A finger went up: if it never became a drag or a scroll, it was a tap. */
function release(e: PointerEvent) {
  const down = finger;
  forgetFinger();
  if (down && e.pointerId === down.pointerId && e.type === "pointerup") app.tapPalette(down.kind);
}

onBeforeUnmount(() => {
  forgetFinger();
  stopScrolling?.();
});

/** The palette's own element, to find the buttons in it. */
const nav = ref<HTMLElement>();

/** The buttons of the blocks, in order, including the one that makes a script. */
const blockButtons = () => [...(nav.value?.querySelectorAll<HTMLElement>(".block") ?? [])];

/** Put the keyboard on the tab that is chosen. */
function focusTab() {
  nav.value?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
}

/** The arrow keys of the tab list. */
const onTabArrows = rovingTabs(
  () => palette.value.tabs.map((t) => t.id),
  (id) => (category.value = id),
);

/**
 * The keys of a tab: the arrows choose another tab, and Enter or Down goes
 * down into the blocks of the tab.
 */
function onKey(e: KeyboardEvent, index: number) {
  if (e.key === "Enter" || e.key === "ArrowDown") {
    e.preventDefault();
    blockButtons()[0]?.focus();
    return;
  }
  onTabArrows(e, index);
}

/**
 * The keys of a block, besides the ones that add it: Up and Down move to the
 * block before or after (Up from the first goes back to the tabs), Home and End
 * to the first and last, and Esc goes back to the tabs.
 */
function onBlockKey(e: KeyboardEvent) {
  const all = blockButtons();
  const at = all.indexOf(e.currentTarget as HTMLElement);
  if (e.key === "Escape" || (e.key === "ArrowUp" && at === 0)) focusTab();
  else if (e.key === "ArrowUp") all[at - 1]?.focus();
  else if (e.key === "ArrowDown") all[Math.min(at + 1, all.length - 1)]?.focus();
  else if (e.key === "Home") all[0]?.focus();
  else if (e.key === "End") all[all.length - 1]?.focus();
  else return;
  e.preventDefault();
}
</script>

<template>
  <nav ref="nav" class="palette" aria-label="Blocks to add">
    <div class="tabs" role="tablist" aria-label="Kinds of block">
      <button v-for="(t, i) in palette.tabs" :key="t.id" class="tab" role="tab" :aria-selected="t.id === palette.category" :style="{ '--tab': t.color }" :tabindex="t.id === palette.category ? 0 : -1" @click="category = t.id" @keydown="onKey($event, i)">{{ t.label }}</button>
    </div>
    <button v-for="b in palette.blocks" :key="b.id" class="block" :data-walk="`palette:${b.id}`" :style="{ background: b.color }" @pointerdown="press($event, b.id)" @pointermove="move" @pointerup="release" @pointercancel="release" @contextmenu.prevent @click="$event.detail === 0 && app.tapPalette(b.id)" @keydown="onBlockKey" @keydown.enter.prevent="app.tapPalette(b.id)" @keydown.space.prevent="app.tapPalette(b.id)">{{ b.word }}<small v-if="b.goesIn"> (in {{ b.goesIn }})</small></button>
    <button v-if="palette.scripts" class="block new" @keydown="onBlockKey" @click="app.addScript()">+ new script</button>
    <p class="hint">Drag a block into the program, or use the arrow keys to reach it and press Enter to add it at the end.</p>
  </nav>
</template>
