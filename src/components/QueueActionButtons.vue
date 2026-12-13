<template>
  <template v-if="visible">
    <!-- narrow rows: one button that opens both choices -->
    <DropdownMenu v-if="compact">
      <DropdownMenuTrigger as-child>
        <Button
          type="button"
          variant="ghost-icon"
          size="icon-sm"
          tabindex="-1"
          :title="$t('queue_actions.queue_options')"
          :aria-label="`${$t('queue_actions.queue_options')}: ${item.name}`"
          @mousedown.prevent
          @click.stop
        >
          <ListMusic class="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" class="z-[100001]">
        <DropdownMenuItem @click.stop="run(QueueAction.NEXT)">
          <SkipForward class="size-4" />
          {{ $t("queue_actions.play_next") }}
        </DropdownMenuItem>
        <DropdownMenuItem @click.stop="run(QueueAction.ADD)">
          <ListPlus class="size-4" />
          {{ $t("queue_actions.add_to_queue") }}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <template v-else>
      <Button
        v-for="button in buttons"
        :key="button.action"
        type="button"
        variant="ghost-icon"
        size="icon-sm"
        tabindex="-1"
        :title="$t(button.label)"
        :aria-label="`${$t(button.label)}: ${item.name}`"
        @mousedown.prevent
        @click.stop="run(button.action)"
      >
        <component :is="button.icon" class="size-4" />
      </Button>
    </template>
  </template>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { queueMedia, showQueueButtons } from "@/composables/useQueueActions";
import { QueueAction } from "@/helpers/queue_actions";
import { $t } from "@/plugins/i18n";
import type { MediaItemTypeOrItemMapping } from "@/plugins/api/interfaces";
import { ListMusic, ListPlus, SkipForward } from "@lucide/vue";
import { computed } from "vue";

/**
 * The "play next" and "add to queue" buttons of a media item, shown when the
 * user has them turned on and the item can be played.
 */
export interface Props {
  item: MediaItemTypeOrItemMapping;
  /** Collapse both into one button with a menu, for narrow rows. */
  compact?: boolean;
}

const props = withDefaults(defineProps<Props>(), { compact: false });

const buttons = [
  {
    action: QueueAction.NEXT,
    label: "queue_actions.play_next",
    icon: SkipForward,
  },
  {
    action: QueueAction.ADD,
    label: "queue_actions.add_to_queue",
    icon: ListPlus,
  },
] as const;

// item mappings may leave is_playable out, so only an explicit false hides them
const visible = computed(
  () => showQueueButtons.value && props.item.is_playable !== false,
);

const run = function (action: QueueAction.NEXT | QueueAction.ADD) {
  void queueMedia(props.item, action);
};
</script>
