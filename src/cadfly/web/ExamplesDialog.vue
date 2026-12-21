<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { ExampleEntry } from "../app/controller";
import Modal from "./Modal.vue";
import { useController } from "./injection";
import { rovingTabs } from "./rovingTabs";

/**
 * The examples the mode can show, in tabs and sections, each to open in place
 * of the project or to add to it. Typing in the search box looks through every
 * tab for words in an example's name or description.
 */
const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: [] }>();
const app = useController();

const examples = ref<ExampleEntry[]>([]);
const tab = ref("");
const query = ref("");
// the list is read when the dialog opens: the mode may have changed what is offered
watch(
  () => props.open,
  (open) => {
    if (!open) return;
    examples.value = app.examples();
    if (!tabs.value.includes(tab.value)) tab.value = tabs.value[0] ?? "";
  },
);
const tabs = computed(() => [...new Set(examples.value.map((e) => e.tab))]);

/**
 * The examples that show: those with what was typed, from every tab, or else
 * the tab's
 */
const shown = computed(() => {
  const q = query.value.trim().toLowerCase();
  return examples.value.filter((e) => (q ? `${e.name} ${e.description}`.toLowerCase().includes(q) : e.tab === tab.value));
});
/** The shown examples, in sections, in the order they are offered */
const sections = computed(() => {
  const out: { title: string; items: ExampleEntry[] }[] = [];
  for (const e of shown.value) {
    const title = e.section ?? "";
    let s = out.find((x) => x.title === title);
    if (!s) out.push((s = { title, items: [] }));
    s.items.push(e);
  }
  return out;
});

/** The keys of the tab list. */
const onKey = rovingTabs(
  () => tabs.value,
  (id) => (tab.value = id),
  (from) => from.closest("dialog")?.querySelector<HTMLElement>(".grid .btn")?.focus(),
);

/**
 * Down in the search box goes to the tabs, or, while something is typed (and
 * there are no tabs), to the first example found.
 */
function searchDown(e: KeyboardEvent) {
  const dialog = (e.currentTarget as HTMLElement).closest("dialog");
  const next = dialog?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ?? dialog?.querySelector<HTMLElement>(".grid .btn");
  if (!next) return;
  e.preventDefault();
  next.focus();
}

/** Take away a picture that did not load: the pictures are optional. */
function hide(e: Event) {
  if (e.target instanceof HTMLElement) e.target.hidden = true;
}

/**
 * Open an example in place of the project, and close the dialog if that
 * happened (not when the person chose to keep the project).
 */
function replace(id: string) {
  if (app.replaceWithExample(id)) emit("close");
}
/**
 * Open an example in place of the project and start the guide that explains
 * how it works, and close the dialog if that happened.
 */
function explain(id: string) {
  if (app.explainExample(id)) emit("close");
}
/** Add an example to the project, and close the dialog. */
function add(id: string) {
  app.addExample(id);
  emit("close");
}
</script>

<template>
  <Modal :open="open" title="Examples" fixed @close="emit('close')">
    <template #top>
    <input v-model="query" class="search" autofocus type="search" placeholder="Search the examples" aria-label="Search the examples" @keydown.down="searchDown" />
    <div v-if="!query" class="tabs" role="tablist" aria-label="Kinds of example">
      <button v-for="(t, i) in tabs" :key="t" class="tab" role="tab" :aria-selected="t === tab" :tabindex="t === tab ? 0 : -1" @click="tab = t" @keydown="onKey($event, i)">{{ t }}</button>
    </div>
    </template>
    <p v-if="query && !shown.length" role="status">Nothing matches “{{ query }}”.</p>
    <template v-for="s in sections" :key="s.title">
      <h3 v-if="s.title" class="section">{{ s.title }}</h3>
      <div class="grid">
        <article v-for="e in s.items" :key="e.id" class="card">
          <img class="preview" :src="`previews/${e.id}.png`" alt="" width="192" height="144" loading="lazy" @error="hide" />
          <h4>{{ e.name }}</h4>
          <p>{{ e.description }}</p>
          <div class="actions">
            <button v-if="e.explainable" class="btn explain" @click="explain(e.id)">Explain it to me</button>
            <button class="btn examples" @click="replace(e.id)">Replace project</button>
            <button class="btn accent" @click="add(e.id)">Add to project</button>
          </div>
        </article>
      </div>
    </template>
  </Modal>
</template>
