<script setup lang="ts">
import type { SetupView } from "../ui/chat/settings";
import { useController } from "./injection";

/**
 * Getting a model: from Google through a key the person pastes, or one that
 * runs on this computer.
 */
defineProps<{ setup: SetupView }>();
const app = useController();
const actions = () => app.assistant.setup;
/** The text of an input or select that fired an event. */
const valueOf = (e: Event) => (e.target as HTMLInputElement).value;
</script>

<template>
  <div class="setup">
    <p>{{ setup.intro }}</p>
    <fieldset>
      <legend class="section">Where the model comes from</legend>
      <label v-for="p in setup.providers" :key="p.value" class="card mode">
        <input type="radio" name="provider" :value="p.value" :checked="setup.provider === p.value" @change="actions().pickProvider(p.value)" />
        <span>{{ p.label }}</span>
      </label>
    </fieldset>

    <template v-if="setup.provider === 'gemini'">
      <p class="muted">{{ setup.gemini.privacy }}</p>
      <p><a class="btn" :href="setup.gemini.keyAddress" target="_blank" rel="noopener">Get a free key at aistudio.google.com/apikey ↗</a></p>
      <p v-if="setup.gemini.saved" class="good">{{ setup.gemini.saved }}</p>
      <label class="field">Google API key
        <input type="password" autocomplete="off" placeholder="Paste your Google API key" :value="setup.gemini.keyText" @input="actions().setKeyText(valueOf($event))" />
      </label>
      <label class="check"><input type="checkbox" :checked="setup.gemini.remember" @change="actions().setRemember(($event.target as HTMLInputElement).checked)" /> Remember the key on this computer (not on a shared one)</label>
      <label class="field">Model
        <select :value="setup.gemini.model" @change="actions().pickGeminiModel(valueOf($event))">
          <option v-for="m in setup.gemini.models" :key="m.id" :value="m.id">{{ m.label }}</option>
        </select>
      </label>
      <div class="actions">
        <button class="btn go" :disabled="setup.gemini.checking" @click="actions().connect()">{{ setup.gemini.checking ? "Checking..." : "Connect" }}</button>
        <button v-if="setup.gemini.hasKey" class="btn" @click="actions().forgetKey()">Forget my key</button>
      </div>
    </template>

    <template v-else>
      <template v-if="setup.local.noWebGpu">
        <p>{{ setup.local.noWebGpu }} A model on this computer needs WebGPU. Choose Google Gemini above, or keep building with the blocks.</p>
        <p class="muted">{{ setup.local.webGpuHelp }}</p>
      </template>
      <template v-else>
        <p class="muted">{{ setup.local.privacy }}</p>
        <label class="field">Model
          <select :value="setup.local.choice" :disabled="setup.local.busy" @change="actions().pickLocal(valueOf($event))">
            <option v-for="m in setup.local.models" :key="m.id" :value="m.id">{{ m.label }}</option>
          </select>
        </label>
        <p class="muted">{{ setup.local.downloadNote }}</p>
        <div class="actions">
          <button class="btn go" :disabled="setup.local.busy" @click="actions().start()">{{ setup.local.downloaded ? "Start" : "Download and start" }}</button>
          <button v-if="setup.local.downloaded" class="btn" :disabled="setup.local.busy" @click="actions().removeModel()">Remove downloaded model</button>
          <button v-if="setup.local.busy" class="btn ask" @click="actions().cancel()">Cancel</button>
        </div>
        <template v-if="setup.local.busy">
          <progress :value="setup.local.fraction" max="1" aria-label="Download progress"></progress>
          <p class="muted" role="status">{{ setup.local.loadingText }}</p>
        </template>
      </template>
    </template>

    <p v-if="setup.problem" class="error" role="alert">{{ setup.problem }}</p>
  </div>
</template>
