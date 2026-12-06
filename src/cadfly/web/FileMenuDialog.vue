<script setup lang="ts">
import { ref } from "vue";
import type { FileMenuView } from "../app/controller";
import Modal from "./Modal.vue";
import { useController } from "./injection";

/**
 * The project's STL files, opened by an import block's file field: choose one,
 * remove one nothing uses, or import another.
 */
defineProps<{ menu: FileMenuView | undefined }>();
const app = useController();
const input = ref<HTMLInputElement>();

/**
 * The file the person chose in the file chooser is added to the project and
 * used.
 */
function chosen() {
  const el = input.value!;
  const file = el.files?.[0];
  el.value = ""; // so the same file can be chosen again
  if (file) void app.fileMenu.importFile(file);
}
</script>

<template>
  <Modal :open="menu !== undefined" title="Choose an STL file" @close="app.fileMenu.close()">
    <p v-if="menu && !menu.files.length" class="muted">No STL files in this project yet.</p>
    <ul v-if="menu" class="files">
      <li v-for="f in menu.files" :key="f.name" class="card">
        <button class="choice" :aria-current="f.name === menu.current" @click="app.fileMenu.pick(f.name)"><strong>{{ f.name }}</strong></button>
        <button v-if="!f.used" class="btn danger" :aria-label="`Remove ${f.name}`" @click="app.fileMenu.remove(f.name)">×</button>
        <p>{{ f.triangles }} triangles, {{ f.size }} mm{{ f.used ? ", used by a block" : "" }}</p>
      </li>
    </ul>
    <p v-if="menu?.problem" class="bad" role="alert">{{ menu.problem }}</p>
    <button class="btn accent" @click="input?.click()">Import STL file...</button>
    <input ref="input" type="file" accept=".stl" class="hidden" tabindex="-1" aria-hidden="true" @change="chosen" />
  </Modal>
</template>
