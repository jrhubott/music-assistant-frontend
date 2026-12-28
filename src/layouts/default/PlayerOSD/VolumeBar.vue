<template>
  <!-- The drag belongs to the volume control around this bar; only the buttons
       and the keyboard are handled here -->
  <div
    data-volume-bar
    class="relative flex h-12 min-w-0 flex-1 overflow-hidden rounded-full bg-current/15"
    :class="{ 'opacity-40': disabled }"
  >
    <div
      data-volume-fill
      class="bg-primary/45 pointer-events-none absolute inset-y-0 left-0"
      :style="{ width: `${level}%` }"
    ></div>
    <button
      v-for="button in buttons"
      :key="button.delta"
      type="button"
      class="relative flex w-14 shrink-0 touch-manipulation items-center justify-center active:bg-current/15"
      :class="button.class"
      :disabled="disabled"
      :aria-label="$t(button.label)"
      @touchstart.stop
      @touchmove.stop
      @touchend.stop
      @touchcancel.stop
      @mousedown.stop
      @pointerdown="startHold(button.delta)"
      @pointerup="endHold"
      @pointerleave="endHold"
      @pointercancel="endHold"
      @contextmenu.prevent
      @click.stop="onClick($event, button.delta)"
    >
      <component :is="button.icon" :size="24" />
    </button>
    <div
      role="slider"
      class="relative order-2 flex min-w-0 flex-1 items-center justify-center rounded-md text-lg font-semibold tabular-nums focus-visible:outline-2 focus-visible:-outline-offset-4"
      :tabindex="disabled ? -1 : 0"
      :aria-label="$t('volume')"
      :aria-disabled="disabled"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="roundedLevel"
      @keydown.right.prevent="emit('step', STEP)"
      @keydown.up.prevent="emit('step', STEP)"
      @keydown.left.prevent="emit('step', -STEP)"
      @keydown.down.prevent="emit('step', -STEP)"
    >
      {{ roundedLevel }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { Minus, Plus } from "@lucide/vue";
import { computed, onUnmounted, watch } from "vue";

const props = defineProps<{
  /** The volume to show, 0 to 100 */
  level: number;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  /** The volume should change by this much */
  (event: "step", delta: number): void;
}>();

const STEP = 1;
const HOLD_DELAY_MS = 450;
const HOLD_REPEAT_MS = 110;

const buttons = [
  {
    delta: -STEP,
    icon: Minus,
    label: "tooltip.volume_down",
    class: "order-1",
  },
  { delta: STEP, icon: Plus, label: "tooltip.volume_up", class: "order-3" },
];

const roundedLevel = computed(() => Math.round(props.level));

let holdTimeout: ReturnType<typeof setTimeout> | null = null;
let repeated = false;

const endHold = () => {
  if (holdTimeout) clearTimeout(holdTimeout);
  holdTimeout = null;
};

// Nothing changes on the press itself, so a list can be scrolled by a finger
// that lands on a button: a tap counts on release, a hold once it has lasted
const startHold = (delta: number) => {
  endHold();
  repeated = false;
  const repeat = () => {
    repeated = true;
    emit("step", delta);
    holdTimeout = setTimeout(repeat, HOLD_REPEAT_MS);
  };
  holdTimeout = setTimeout(repeat, HOLD_DELAY_MS);
};

// The click that ends a hold is not a step of its own. A keyboard or screen
// reader click has no detail and no hold before it.
const onClick = (event: MouseEvent, delta: number) => {
  endHold();
  const endsHold = repeated && event.detail !== 0;
  repeated = false;
  if (!endsHold) emit("step", delta);
};

watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) endHold();
  },
);

onUnmounted(endHold);
</script>
