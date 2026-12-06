<script setup lang="ts">
import { onMounted, ref, watch } from "vue";

/**
 * A page of its own over the app: the browser's `<dialog>`, which keeps the
 * focus inside it, closes on Escape, and keeps what is behind it from being
 * reached. A press that starts inside the dialog and ends on the backdrop (a
 * text selection that ran too far) does not dismiss it. What goes in the `top`
 * slot stays where it is, and only what goes in the rest scrolls. A `fixed`
 * dialog is the same height whatever it holds, so that it does not jump about
 * as its tabs are changed.
 */
const props = defineProps<{ open: boolean; title: string; fixed?: boolean }>();
const emit = defineEmits<{ close: [] }>();
const dialog = ref<HTMLDialogElement>();
/** Did the press that is ending start on the backdrop itself? */
let startedOnBackdrop = false;

/**
 * The dialog closed. When the page closed it (`open` is already false) there
 * is nothing to tell, and only a close the person did (Escape) is passed on.
 */
function closed() {
  if (props.open) emit("close");
}

/** A press went down: remember whether it was on the backdrop. */
function pressed(e: MouseEvent) {
  startedOnBackdrop = e.target === e.currentTarget;
}

/** A click ended on the backdrop: dismiss, if the press began there too. */
function clickedBackdrop() {
  if (startedOnBackdrop) emit("close");
}

/** Show or hide the dialog to match `open`. */
function sync() {
  if (props.open && !dialog.value?.open) dialog.value?.showModal();
  if (!props.open && dialog.value?.open) dialog.value.close();
}
onMounted(sync);
watch(() => props.open, sync);
</script>

<template>
  <dialog ref="dialog" class="modal" :class="{ fixed }" :aria-label="title" @close="closed" @mousedown="pressed" @click.self="clickedBackdrop">
    <header>
      <h2>{{ title }}</h2>
      <button class="close" aria-label="Close" @click="emit('close')">×</button>
    </header>
    <div v-if="$slots.top" class="top"><slot name="top" /></div>
    <div class="body"><slot /></div>
  </dialog>
</template>
