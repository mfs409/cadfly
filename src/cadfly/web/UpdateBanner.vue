<script setup lang="ts">
import { onBeforeUnmount, ref } from "vue";
import type { UpdateNotice } from "../offline/updates";

/**
 * The notice that a new version of the app is ready, with the button that
 * takes it. It does not hide the page and nothing is reloaded until the button
 * is pressed, since the person may be in the middle of an edit. The place for
 * it is always on the page, so that a screen reader notices what is put in it.
 */
const props = defineProps<{ notice: UpdateNotice }>();

/** Is a new version ready? */
const ready = ref(props.notice.ready());
const stop = props.notice.subscribe(() => (ready.value = props.notice.ready()));
onBeforeUnmount(stop);
</script>

<template>
  <div class="update-live" role="status">
    <div v-if="ready" class="update-notice">
      <span class="text">A new version of CADFly is ready.</span>
      <button class="btn accent" @click="notice.apply()">Reload</button>
    </div>
  </div>
</template>
