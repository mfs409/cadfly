<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import type { Controller, Snapshot } from "../app/controller";
import ChatPanel from "./ChatPanel.vue";
import ExamplesDialog from "./ExamplesDialog.vue";
import FileMenuDialog from "./FileMenuDialog.vue";
import HelpDialog from "./HelpDialog.vue";
import ModeDialog from "./ModeDialog.vue";
import { pageFileAddress } from "../offline/manifest";
import { Page, Pane } from "./pages";
import Palette from "./Palette.vue";
import StlDialog from "./StlDialog.vue";
import TestPanel from "./TestPanel.vue";
import Toast from "./Toast.vue";
import UpdateBanner from "./UpdateBanner.vue";
import { pendingUpdate } from "./pendingUpdate";

/**
 * The page: the bars, the palette and the dialogs are page elements; the blocks
 * are a canvas and the 3D view fills its own element, both started by the app,
 * which the page then reads and changes through its controller.
 */

/** Tells whoever made the page that the app has started, and hands it over. */
const emit = defineEmits<{ booted: [controller: Controller] }>();

/** Which page of its own is open, if any (one at a time). */
const page = ref<Page | undefined>();
/**
 * In a narrow window there is room for one of the blocks and the 3D view: which
 * one.
 */
const pane = ref<Pane>(Pane.Blocks);
/** Is the palette of blocks to add open? */
const paletteOpen = ref(false);
/** The element the app draws the blocks' canvas in. */
const canvasHost = ref<HTMLElement>();
/** The element the app draws the 3D view in. */
const viewHost = ref<HTMLElement>();
/** The file chooser behind the Load button. */
const fileInput = ref<HTMLInputElement>();
/**
 * The Ask button in the bottom bar, which gets the focus back from the chat.
 */
const askButton = ref<HTMLButtonElement>();
/** The app, once it has started. */
const app = shallowRef<Controller>();
/**
 * What the page shows, as of the latest change. It is rebuilt whole at every
 * change, so only the snapshot itself is watched, not what is inside it.
 */
const snap = shallowRef<Snapshot>();
/** What the status bar says about the build: the stage the app is at, or that it is ready. */
const statusWord = computed(() => {
  const s = snap.value;
  return !s ? "Starting..." : !s.engineReady ? "Loading the 3D engine..." : s.working ? "Working..." : s.problem ? "" : "Ready";
});
/**
 * The whole of the status bar's text, in full, for the message box: the bar
 * cuts it short where there is little room (in a narrow window), so pressing
 * the text shows it all.
 */
const statusLine = computed(() => [snap.value?.problem || statusWord.value, snap.value?.readout].filter(Boolean).join(" · "));
/**
 * What to tell the person if the app could not start, such as without WebGL.
 */
const bootError = ref<string>();
/** Stops the page being told of changes. */
let stop = () => {};
/** Has the page been taken away? */
let disposed = false;

onMounted(async () => {
  let controller: Controller;
  let wantsTestHandle: (search: string) => boolean;
  try {
    const lib = await import(/* @vite-ignore */ pageFileAddress("lib.js"));
    wantsTestHandle = lib.wantsTestHandle;
    controller = await lib.bootCadfly(canvasHost.value!, viewHost.value!);
  } catch (e) {
    console.error(e);
    bootError.value = "CADFly could not start. This browser may not support the 3D graphics it needs, or the page did not load completely. Reload the page, or try another browser.";
    return;
  }
  if (disposed) {
    // the page was taken away while the app was starting
    controller.dispose();
    return;
  }
  app.value = controller;
  const refresh = () => (snap.value = controller.snapshot());
  stop = controller.subscribe(refresh);
  // the parts of the page that use the controller are shown only once there is a snapshot, which is after this
  controller.onShapeTapped(() => (pane.value = Pane.Blocks));
  emit("booted", controller);
  refresh();
  // for browser checks: the page hands them its controller only when the address says `?test=1`
  if (wantsTestHandle(location.search)) (window as unknown as { __cadflyPage: unknown }).__cadflyPage = { controller, snap, page, pane, paletteOpen };
});
onBeforeUnmount(() => {
  disposed = true;
  stop();
  app.value?.dispose();
});

// when the assistant closes, the focus goes back to the button that opened it
watch(
  () => snap.value?.chat?.open,
  (open, wasOpen) => {
    if (wasOpen && !open) void nextTick(() => askButton.value?.focus());
  },
);

/**
 * The file the person chose in the file chooser is opened in place of the
 * project.
 */
function chosen() {
  const input = fileInput.value!;
  const file = input.files?.[0];
  input.value = ""; // so the same file can be chosen again
  if (file) void app.value?.openFile(file);
}

/**
F1 opens the help (and keeps the browser from opening its own), Ctrl+Z and Ctrl+Y undo and redo, and Ctrl+B opens or closes the blocks menu
 * (and puts the keyboard in it), except while typing in a field or while a
 * dialog is open (the program behind it is not what the person is looking at).
 */
function onKey(e: KeyboardEvent) {
  if (e.key === "F1" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
    // the browser would open its own help, so the key is always taken
    e.preventDefault();
    if (!document.querySelector("dialog[open]")) page.value = Page.Help;
    return;
  }
  if (e.defaultPrevented || document.querySelector("dialog[open]")) return;
  if (!(e.ctrlKey || e.metaKey) || ["INPUT", "SELECT", "TEXTAREA"].includes((e.target as HTMLElement).tagName)) return;
  const k = e.key.toLowerCase();
  if (k === "z" && !e.shiftKey) app.value?.undo();
  else if (k === "y" || (k === "z" && e.shiftKey)) app.value?.redo();
  else if (k === "b" && !e.shiftKey) toggleBlocksMenu();
  else return;
  e.preventDefault();
}
/** Open the blocks menu and put the keyboard in it, or close it. */
async function toggleBlocksMenu() {
  paletteOpen.value = !paletteOpen.value;
  pane.value = Pane.Blocks;
  if (!paletteOpen.value) return;
  await nextTick();
  document.querySelector<HTMLElement>('.palette [role="tab"][aria-selected="true"]')?.focus();
}
onMounted(() => document.addEventListener("keydown", onKey));
onBeforeUnmount(() => document.removeEventListener("keydown", onKey));

/** Can the browser show the page full screen? (iPhones cannot.) */
const canFullscreen = typeof document.documentElement.requestFullscreen === "function";
/** Is the page full screen now? */
const fullscreen = ref(!!document.fullscreenElement);
/** Note that the browser entered or left full screen, by this button or by its own key. */
const onFullscreenChange = () => (fullscreen.value = !!document.fullscreenElement);
onMounted(() => document.addEventListener("fullscreenchange", onFullscreenChange));
onBeforeUnmount(() => document.removeEventListener("fullscreenchange", onFullscreenChange));

/**
 * Enter full screen, or leave it. The browser may refuse (it never rejects a
 * press, but some embedded browsers do not allow it), and then nothing changes.
 */
async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  } catch {
    // the browser refused: the page stays as it is
  }
}
</script>

<template>
  <div class="shell" :data-pane="pane">
    <header class="bar" role="toolbar" aria-label="Blocks, files and help">
      <button class="btn add" data-walk="add-block" :aria-pressed="paletteOpen" title="Ctrl+B" aria-keyshortcuts="Control+B Meta+B" @click="paletteOpen = !paletteOpen; pane = Pane.Blocks">+ Add block</button>
      <button class="btn" aria-label="Undo" :disabled="!snap?.canUndo" @click="app?.undo()">↶</button>
      <button class="btn" aria-label="Redo" :disabled="!snap?.canRedo" @click="app?.redo()">↷</button>
      <span class="grow"></span>
      <button class="btn new" :disabled="!snap?.canStartNew" @click="app?.startNew()">New</button>
      <button class="btn save" :disabled="!snap?.canSave" @click="app?.save()">Save</button>
      <button class="btn save" @click="fileInput?.click()">Load</button>
      <button class="btn examples" @click="page = Page.Examples">Examples</button>
      <button class="btn stl" :disabled="!snap?.canSaveStl" @click="page = Page.Stl">STL</button>
      <button class="btn" @click="page = Page.Help">Help</button>
      <button v-if="canFullscreen" class="btn" :aria-pressed="fullscreen" :aria-label="fullscreen ? 'Leave full screen' : 'Full screen'" :title="fullscreen ? 'Leave full screen' : 'Full screen'" @click="toggleFullscreen">{{ fullscreen ? "⤡" : "⤢" }}</button>
      <input ref="fileInput" type="file" class="hidden" :accept="app?.projectExtension" tabindex="-1" aria-hidden="true" @change="chosen" />
    </header>
    <p v-if="bootError" class="boot-error" role="alert">{{ bootError }}</p>
    <main class="panes">
      <section class="blocks" aria-label="Blocks">
        <Palette v-if="snap && paletteOpen" :snap="snap" :inert="snap.chat?.open ? '' : undefined" />
        <div ref="canvasHost" class="canvas-host" role="region" :inert="snap?.chat?.open ? '' : undefined" :aria-label="`The blocks: ${snap?.blocks ?? 0} in the program`"></div>
        <ChatPanel v-if="snap?.chat?.open" :snap="snap" />
      </section>
      <section class="view" aria-label="3D view">
        <div ref="viewHost" class="view-host"></div>
        <button class="view-button test" title="Look for overlaps, or test how a joint moves (the program is not changed)" @click="app?.toggleTest()">Test</button>
        <button class="view-button fit" data-walk="fit" title="Frame the whole model in the view" @click="app?.fit()">Fit</button>
        <TestPanel v-if="snap?.test.open" :snap="snap" />
      </section>
    </main>
    <Toast v-if="snap" :snap="snap" />
    <UpdateBanner v-if="pendingUpdate" :notice="pendingUpdate" />
    <footer class="bar">
      <button class="btn mode" data-walk="mode" aria-haspopup="dialog" @click="page = Page.Mode">Mode: {{ snap?.mode }} ▾</button>
      <span class="grow">
        <button v-if="statusWord" class="status" title="Show all of this in a message" @click="app?.say(statusLine)">{{ statusWord }}</button>
        <button v-if="snap?.problem" class="btn problem" @click="pane = Pane.Blocks; app?.showProblem()">A block has a problem</button>
        <template v-if="snap?.readout"> · <button class="status" title="Show all of this in a message" @click="app?.say(statusLine)">{{ snap.readout }}</button></template>
      </span>
      <button v-if="snap?.chat" ref="askButton" class="btn ask" :class="{ ready: snap.chat.ready }" :aria-pressed="snap.chat.open" @click="pane = Pane.Blocks; app?.assistant.toggle()">{{ snap.chat.label }}</button>
      <button class="btn accent toggle" @click="pane = pane === Pane.Blocks ? Pane.View : Pane.Blocks">{{ pane === Pane.Blocks ? "3D view" : "Blocks" }}</button>
    </footer>
    <HelpDialog v-if="snap" :open="page === Page.Help" @close="page = undefined" />
    <ExamplesDialog v-if="snap" :open="page === Page.Examples" @close="page = undefined" />
    <ModeDialog v-if="snap" :open="page === Page.Mode" :snap="snap" @close="page = undefined" />
    <FileMenuDialog v-if="snap" :menu="snap.fileMenu" />
    <StlDialog v-if="snap" :open="page === Page.Stl" @close="page = undefined" />
  </div>
</template>
