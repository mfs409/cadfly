<script setup lang="ts">
import type { Snapshot } from "../app/controller";
import JointTestForm from "./JointTestForm.vue";
import { useController } from "./injection";

/**
 * The Test panel, beside the 3D view: the overlap setting is the build's own,
 * and the joint test turns a part to find where it overlaps.
 */
defineProps<{ snap: Snapshot }>();
const app = useController();
</script>

<template>
  <aside class="testpanel" :aria-label="snap.test.joint ? 'Test a joint' : 'Test'">
    <header>
      <h2>{{ snap.test.joint ? "Test a joint" : "Test" }}</h2>
      <button class="close" aria-label="Close the test panel" @click="app.jointTest.close()">×</button>
    </header>
    <JointTestForm v-if="snap.test.joint" :joint="snap.test.joint" />
    <template v-else>
      <label class="check"><input type="checkbox" :checked="snap.highlightOverlaps" @change="app.setHighlightOverlaps(($event.target as HTMLInputElement).checked)" /> Highlight overlaps</label>
      <p>Draws a solid red where it overlaps an earlier one. Many designs overlap on purpose, so this is off until you ask.</p>
      <p v-if="snap.test.clashes.length" class="warn">{{ snap.test.clashes.join("\n") }}</p>
      <button class="btn accent" :disabled="snap.test.whyNoJointTest !== undefined" @click="app.jointTest.open()">Test a joint...</button>
      <p>{{ snap.test.whyNoJointTest ?? "Turn one solid about a line, and find the angles where it overlaps another. The program is not changed." }}</p>
    </template>
  </aside>
</template>
