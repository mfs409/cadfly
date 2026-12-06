<script setup lang="ts">
import { computed, ref } from "vue";
import Modal from "./Modal.vue";
import { useController } from "./injection";
import { rovingTabs } from "./rovingTabs";

/**
 * The help: a link to the tutorials, a link to the support page, and tabs that
 * each hold cards of text, one of them listing what the keyboard does. The
 * arrow keys move between the tabs, and Down goes into the text, which can then
 * be scrolled with the keys.
 */
defineProps<{ open: boolean }>();
defineEmits<{ close: [] }>();
const app = useController();
const help = computed(() => app.help());
/** The tab showing. */
const tab = ref(help.value.tabs[0].id);
const current = computed(() => help.value.tabs.find((t) => t.id === tab.value) ?? help.value.tabs[0]);

/** The keys of the tab list. */
const onKey = rovingTabs(
  () => help.value.tabs.map((t) => t.id),
  (id) => (tab.value = id as typeof tab.value),
  (from) => from.closest("dialog")?.querySelector<HTMLElement>("#help-panel")?.focus(),
);
</script>

<template>
  <Modal :open="open" title="Help" fixed @close="$emit('close')">
    <template #top>
    <p>
      <a class="btn accent" :href="help.tutorialsUrl" target="_blank" rel="noopener">Tutorials ↗</a>
      <a class="btn support" :href="help.supportUrl" target="_blank" rel="noopener">Support CADFly on Ko-fi ↗</a>
    </p>
    <div class="tabs" role="tablist" aria-label="Help topics">
      <button v-for="(t, i) in help.tabs" :key="t.id" :id="`help-tab-${t.id}`" class="tab" role="tab" :aria-selected="t.id === current.id" :aria-controls="'help-panel'" :tabindex="t.id === current.id ? 0 : -1" :autofocus="t.id === current.id" @click="tab = t.id" @keydown="onKey($event, i)">{{ t.label }}</button>
    </div>
    </template>
    <div id="help-panel" role="tabpanel" tabindex="0" :aria-labelledby="`help-tab-${current.id}`">
      <section v-for="s in current.sections" :key="s.heading" class="card">
        <h3>{{ s.heading }}</h3>
        <p v-for="(p, i) in s.paragraphs" :key="i">{{ p }}</p>
      </section>
      <section v-if="current.shortcuts.length" class="card">
        <h3>Keyboard shortcuts</h3>
        <p>On a Mac, press Cmd where it says Ctrl.</p>
        <dl class="keys">
          <template v-for="k in current.shortcuts" :key="k.keys">
            <dt><kbd>{{ k.keys }}</kbd></dt>
            <dd>{{ k.does }}</dd>
          </template>
        </dl>
      </section>
    </div>
  </Modal>
</template>
