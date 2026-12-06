<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { Snapshot } from "../app/controller";
import { LineStyle, ReplyAction, ReplyKind, Speaker, Undone } from "../ui/chat/names";
import AssistantSetup from "./AssistantSetup.vue";
import { useController } from "./injection";

/**
 * The assistant, over the blocks: the set-up of a model until one is connected,
 * and then the conversation with a prompt at the bottom. The conversation is
 * plain data from the app; what a reply's buttons do is asked of the app by
 * message number. What is typed in the prompt is kept by the app, so that it is
 * still there when the assistant is opened again.
 */
const props = defineProps<{ snap: Snapshot }>();
const app = useController();
/** The conversation, which scrolls. */
const log = ref<HTMLElement>();
/** The prompt box. */
const prompt = ref<HTMLTextAreaElement>();
/**
 * What is typed in the prompt: the app's draft to begin with, then what the
 * person types.
 */
const text = ref(props.snap.chat?.draft ?? "");
// the app changes the draft too (it is emptied when sent, and put back when the send fails)
watch(
  () => props.snap.chat?.draftRevision,
  () => (text.value = props.snap.chat?.draft ?? ""),
);

/** Scroll the conversation to its newest message. */
function scrollToEnd() {
  void nextTick(() => log.value && (log.value.scrollTop = log.value.scrollHeight));
}
onMounted(() => {
  // the assistant asks the page for these things while it is open
  app.assistant.onPage({
    scrollToEnd,
    focusPrompt: () => void nextTick(() => prompt.value?.focus()),
  });
  scrollToEnd();
  void nextTick(() => prompt.value?.focus());
});
onBeforeUnmount(() => app.assistant.onPage({ scrollToEnd() {}, focusPrompt() {} }));
// the prompt is not there while a model is being set up, so it takes the focus
// when the set-up finishes
watch(
  () => props.snap.chat?.ready,
  (ready, was) => {
    if (ready && !was) void nextTick(() => prompt.value?.focus());
  },
);

/** Keep what was typed with the app. */
function typed(e: Event) {
  app.assistant.setDraft((e.target as HTMLTextAreaElement).value);
}
/** Enter sends, and Shift+Enter starts a new line. */
function onEnter(e: KeyboardEvent) {
  if (e.shiftKey || e.isComposing) return;
  e.preventDefault();
  send();
}
/** Send what is typed, or stop the request that is running. */
function send() {
  app.assistant.submit(text.value);
}
/**
 * Press Apply, Reject or Undo on a reply. The button goes away when it is
 * pressed, so the focus moves to the message it was on, where the outcome is.
 */
function press(message: number, what: ReplyAction) {
  app.assistant.pressReply(message, what);
  void nextTick(() => log.value?.querySelector<HTMLElement>(`[data-message="${message}"]`)?.focus());
}
</script>

<template>
  <section v-if="props.snap.chat" class="chat" aria-label="Assistant" @keydown.esc="app.assistant.close()">
    <header>
      <h2>{{ snap.chat?.ready ? `Assistant: ${snap.chat.who}` : "Assistant" }}</h2>
      <button class="close" aria-label="Close the assistant" @click="app.assistant.close()">×</button>
    </header>
    <div class="options">
      <button class="btn" :disabled="snap.chat.working" @click="app.assistant.openSettings()">⚙ Model &amp; key</button>
      <label v-if="snap.chat.ready" class="check"><input type="checkbox" :checked="snap.chat.review" @change="app.assistant.setReviewing(($event.target as HTMLInputElement).checked)" /> Review the AI's answer before the blocks change</label>
    </div>

    <div v-if="!snap.chat.ready && snap.chat.setup" class="scroll"><AssistantSetup :setup="snap.chat.setup" /></div>

    <template v-else>
      <ol ref="log" class="log" aria-label="Conversation" aria-live="polite">
        <li v-if="!snap.chat.messages.length" class="muted">Describe a shape or a change below, and the blocks are built for you.</li>
        <li v-for="(m, i) in snap.chat.messages" :key="i" :class="[m.who === Speaker.Me ? 'you' : 'bot', `mood-${m.mood}`]" :data-message="i" tabindex="-1">
          <p class="words">{{ m.text }}</p>
          <ul v-if="m.changes.length" class="changes"><li v-for="c in m.changes" :key="c">{{ c }}</li></ul>
          <div v-if="m.reply.kind === ReplyKind.Proposed" class="actions">
            <button class="btn go" @click="press(i, ReplyAction.Apply)">Apply</button>
            <button class="btn" @click="press(i, ReplyAction.Reject)">Reject</button>
            <span class="warn">Proposed. The blocks have not changed yet.</span>
          </div>
          <div v-else-if="m.reply.kind === ReplyKind.Applied" class="actions">
            <button v-if="m.reply.undone === Undone.No" class="btn" @click="press(i, ReplyAction.Undo)">Undo</button>
            <span v-else class="muted">{{ m.reply.undone === Undone.Yes ? "Undone" : "Changed since" }}</span>
          </div>
          <p v-else-if="m.reply.kind === ReplyKind.Note" class="muted">{{ m.reply.text }}</p>
          <p v-if="m.problem" class="warn">One block has a problem: {{ m.problem }}</p>
          <div v-for="(s, j) in m.sections" :key="s.title" class="section-box">
            <button class="disclose" :aria-expanded="s.open" @click="app.assistant.toggleSection(i, j)">{{ s.open ? "▾" : "▸" }} {{ s.title }}</button>
            <div v-if="s.open" class="lines">
              <template v-for="(l, k) in s.lines" :key="k">
                <pre v-if="l.style === LineStyle.Code">{{ l.text }}</pre>
                <p v-else :class="`line-${l.style}`">{{ l.text }}</p>
              </template>
            </div>
          </div>
        </li>
      </ol>
      <form class="compose" @submit.prevent="send">
        <label for="prompt">Describe a shape or a change</label>
        <textarea id="prompt" ref="prompt" v-model="text" rows="3" placeholder="e.g. a 40 by 30 plate with four holes (Enter to send)" @input="typed($event)" @keydown.enter="onEnter"></textarea>
        <button type="submit" class="btn" :class="snap.chat.working ? 'ask' : 'go'">{{ snap.chat.working ? "Stop" : "Send" }}</button>
      </form>
    </template>
  </section>
</template>
