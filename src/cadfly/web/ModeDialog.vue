<script setup lang="ts">
import { computed } from "vue";
import type { Snapshot } from "../app/controller";
import Modal from "./Modal.vue";
import { useController } from "./injection";

/**
 * The modes, how many kinds of block each offers, with the one in force marked.
 * A mode the page's address set cannot be changed.
 */
const props = defineProps<{ open: boolean; snap: Snapshot | undefined }>();
const emit = defineEmits<{ close: [] }>();
const app = useController();
/**
 * The modes, read again whenever the snapshot is, since the mode may have
 * changed.
 */
const modes = computed(() => {
  if (!props.open) return [];
  void props.snap?.mode; // read so that a change of mode is read again
  return app.modes();
});

/**
 * Choose a mode and close the dialog. Choosing the mode in force again just
 * closes it. The choice is made on change, not on click, so that moving along
 * the modes with the arrow keys does not close the dialog.
 */
function choose(name: string) {
  app.setMode(name);
  emit("close");
}
</script>

<template>
  <Modal :open="open" title="Mode" @close="emit('close')">
    <p v-if="snap?.modeLocked" class="muted">The address of this page set the mode, so it cannot be changed here.</p>
    <fieldset>
      <legend class="section">How many kinds of block to offer</legend>
      <label v-for="m in modes" :key="m.name" class="card mode">
        <input type="radio" name="mode" :value="m.name" :checked="m.current" :disabled="snap?.modeLocked" @change="choose(m.name)" @click="m.current && emit('close')" />
        <span>
          <span class="name">{{ m.name }}</span><span v-if="m.current" class="cur">current</span>
          <p>{{ m.description }}</p>
        </span>
      </label>
    </fieldset>
  </Modal>
</template>
