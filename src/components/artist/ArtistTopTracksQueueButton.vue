<template>
  <Button
    variant="ghost"
    size="xs"
    class="text-[13px]"
    :aria-label="ariaLabel"
    @click="onClick"
  >
    <ListPlus />
    {{ label }}
  </Button>
</template>

<script setup lang="ts">
import { Button } from "@/components/ui/button";
import { showPlayMenuForMediaItem } from "@/layouts/default/ItemContextMenu.vue";
import type { Track } from "@/plugins/api/interfaces";
import { $t } from "@/plugins/i18n";
import { ListPlus } from "@lucide/vue";
import { computed } from "vue";

const props = defineProps<{
  // every top track the row loaded, in rank order, not just those it shows
  tracks: Track[];
}>();

const countArgs = computed(() => ({
  named: { count: props.tracks.length },
}));
const label = computed(() =>
  $t("artist_toptracks_queue_all", props.tracks.length, countArgs.value),
);
const ariaLabel = computed(() =>
  $t("artist_toptracks_queue_all_label", props.tracks.length, countArgs.value),
);

// the play menu offers play now, play next and add to queue for all of them
const onClick = function (event: MouseEvent) {
  showPlayMenuForMediaItem(
    props.tracks,
    undefined,
    event.clientX,
    event.clientY,
  );
};
</script>
