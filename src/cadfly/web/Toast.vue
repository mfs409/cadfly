<script setup lang="ts">
import type { Snapshot } from "../app/controller";
import { useController } from "./injection";

/**
 * The message box over the blocks: what the app says (a notice, a problem, or
 * that a build is going on), with Stop and dismiss. Two places for it are
 * always on the page, so that a screen reader notices what is put in them: a
 * polite one for news, and an assertive one for a problem. A notice stays up
 * while it is pointed at or has the keyboard.
 */
defineProps<{ snap: Snapshot }>();
const app = useController();
</script>

<template>
  <div class="toast-live" role="status">
    <div v-if="snap.toast && !snap.toast.problem" class="toast" @mouseenter="app.holdToast(true)" @mouseleave="app.holdToast(false)" @focusin="app.holdToast(true)" @focusout="app.holdToast(false)">
      <span class="text">{{ snap.toast.text }}</span>
      <button v-if="snap.toast.stop" class="btn" @click="app.stopBuild()">Stop</button>
      <button v-if="snap.toast.undo" class="btn" @click="app.undo()">Undo</button>
      <button class="close" aria-label="Dismiss the message" @click="app.dismissToast()">×</button>
    </div>
  </div>
  <div class="toast-live" role="alert">
    <div v-if="snap.toast?.problem" class="toast problem" @mouseenter="app.holdToast(true)" @mouseleave="app.holdToast(false)" @focusin="app.holdToast(true)" @focusout="app.holdToast(false)">
      <span class="text">{{ snap.toast.text }}</span>
      <button class="close" aria-label="Dismiss the message" @click="app.dismissToast()">×</button>
    </div>
  </div>
</template>
