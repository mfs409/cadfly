<script setup lang="ts">
import type { JointTestView } from "../ui/view/jointTest";
import { useController } from "./injection";

/**
 * The controls of the joint test: which solid moves and what it moves against,
 * the line it turns about and the angles, the sweep, and the slider that turns
 * the part. The test is a look at a design and never changes the program.
 */
defineProps<{ joint: JointTestView }>();
const app = useController();
const actions = () => app.jointTest.actions;
/** What a box or list holds, as text. */
const text = (e: Event) => (e.target as HTMLInputElement | HTMLSelectElement).value;
</script>

<template>
  <form class="joint" @submit.prevent="actions().run()">
    <label>Moves
      <select :value="joint.mover" @change="actions().chooseMover(Number(text($event)))">
        <option v-for="o in joint.shapes" :key="o.value" :value="o.value">{{ o.label }}</option>
      </select>
    </label>
    <label>Against
      <select :value="joint.against" @change="actions().setAgainst(text($event))">
        <option v-for="o in joint.others" :key="o.value" :value="o.value">{{ o.label }}</option>
      </select>
    </label>
    <label>Turns about the
      <select :value="joint.axis" @change="actions().setAxis(text($event))">
        <option v-for="a in joint.axes" :key="a" :value="a">{{ a }} axis</option>
      </select>
    </label>
    <fieldset>
      <legend>Line goes through</legend>
      <label v-for="t in joint.through" :key="t.letter" class="num">{{ t.letter }}
        <input type="text" inputmode="decimal" :value="t.value" @change="actions().setThrough(t.index, text($event))" />
      </label>
    </fieldset>
    <fieldset>
      <legend>Angles</legend>
      <label class="num">From <input type="text" inputmode="decimal" :value="joint.from" @change="actions().setFrom(text($event))" /> °</label>
      <label class="num">To <input type="text" inputmode="decimal" :value="joint.to" @change="actions().setTo(text($event))" /> °</label>
    </fieldset>
    <button class="btn accent" type="submit" :disabled="!joint.canSweep">{{ joint.running ? "Sweeping..." : "Sweep" }}</button>
    <div v-if="joint.slider" class="slide">
      <input type="range" min="0" :max="joint.slider.max" step="1" :value="joint.slider.at" aria-label="Angle" @input="actions().setStep(Number(text($event)))" />
      <output :class="joint.slider.overlaps ? 'bad' : 'good'">{{ joint.slider.label }}</output>
    </div>
    <p v-if="joint.status" role="status" :class="joint.status.mood">{{ joint.status.text }}</p>
  </form>
</template>
