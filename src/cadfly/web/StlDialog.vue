<script setup lang="ts">
import { ref } from "vue";
import Modal from "./Modal.vue";
import { useController } from "./injection";

/**
 * The two ways to save an STL, with a check box for the hidden shapes. While
 * the file is being made (a build of the hidden shapes takes a moment) the
 * dialog stays open and its buttons are off, so that a second press cannot
 * start another build.
 */
defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: [] }>();
const app = useController();
/** Does the file include the hidden shapes? */
const withHidden = ref(false);
/** Is the file being made? */
const busy = ref(false);

/** Save the STL the person chose, and close the dialog once that is settled. */
async function save(separate: boolean) {
  if (busy.value) return;
  busy.value = true;
  try {
    await app.saveStl({ separate, withHidden: withHidden.value });
  } finally {
    busy.value = false;
  }
  emit("close");
}
</script>

<template>
  <Modal :open="open" title="Save an STL" @close="emit('close')">
    <label class="check"><input v-model="withHidden" type="checkbox" :disabled="busy" /> Include hidden shapes</label>
    <p v-if="busy" role="status">Building...</p>
    <button class="card choice" :disabled="busy" @click="save(false)">
      <h3>Save one file</h3>
      <p>Everything you see, joined into a single STL: part.stl.</p>
    </button>
    <button class="card choice" :disabled="busy" @click="save(true)">
      <h3>Save each part as its own file</h3>
      <p>A zip with an STL for every shape at the top of build (and for every shape a script used there makes), so the parts can be printed apart: parts.zip.</p>
    </button>
  </Modal>
</template>
