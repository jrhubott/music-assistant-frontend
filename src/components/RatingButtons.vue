<template>
  <div class="flex items-center gap-1" role="group" :aria-label="$t('rating')">
    <Button
      v-for="thumb in thumbs"
      :key="thumb.key"
      type="button"
      :variant="variant"
      :size="size"
      v-bind="$attrs"
      :disabled="!item"
      :data-active="thumb.active || undefined"
      :aria-pressed="thumb.active"
      :title="$t(thumb.label)"
      :aria-label="$t(thumb.label)"
      @click.stop="press(thumb.pressed)"
    >
      <component
        :is="thumb.icon"
        :class="iconClass"
        :fill="thumb.active ? 'currentColor' : 'none'"
      />
    </Button>
  </div>
</template>

<script setup lang="ts">
defineOptions({ inheritAttrs: false });
import { Button, type ButtonVariants } from "@/components/ui/button";
import {
  clearFavorite,
  favoriteState,
  setFavoriteState,
  type FavoritableItem,
} from "@/helpers/favorites";
import { nextRating } from "@/helpers/rating_controls";
import api from "@/plugins/api";
import { ThumbsDown, ThumbsUp } from "@lucide/vue";
import { computed } from "vue";

export interface Props {
  /** The item the thumbs rate; without one both are disabled. */
  item?: FavoritableItem;
  /**
   * The state to show and act on, for a caller that holds it apart from the
   * item; read from the item itself when left out.
   */
  favorite?: boolean | null;
  /** Look of the buttons. */
  variant?: ButtonVariants["variant"];
  /** Box size of each button. */
  size?: ButtonVariants["size"];
  /** Size class of the glyphs. */
  iconClass?: string;
}

const props = withDefaults(defineProps<Props>(), {
  item: undefined,
  favorite: undefined,
  variant: "ghost-icon",
  size: "icon-sm",
  iconClass: "size-5",
});

const emit = defineEmits<{
  "update:favorite": [favorite: boolean | null];
  /** The server took a dislike of the item. */
  disliked: [item: FavoritableItem];
}>();

const state = computed(() =>
  props.favorite === undefined ? favoriteState(props.item) : props.favorite,
);

const thumbs = computed(() => [
  {
    key: "up",
    pressed: true,
    icon: ThumbsUp,
    active: state.value === true,
    label: state.value === true ? "rating_like_remove" : "rating_like",
  },
  {
    key: "down",
    pressed: false,
    icon: ThumbsDown,
    active: state.value === false,
    label:
      state.value === false ? "favorites_dislike_remove" : "favorites_dislike",
  },
]);

const press = async (pressed: boolean) => {
  const item = props.item;
  if (!item) return;
  const previous = state.value;
  const next = nextRating(previous, pressed);
  // show the new state before the server confirms it
  markFavorite(item, next);
  try {
    if (next === true) {
      await api.addItemToFavorites(item);
    } else if (next === false) {
      await api.setFavorite(item, false);
      emit("disliked", item);
    } else if (!(await clearFavorite(item))) {
      // the library holds no counterpart, so the state is still on the server
      markFavorite(item, previous);
    }
  } catch {
    // the api already told the user what went wrong; the thumbs go back to
    // what the server still holds
    markFavorite(item, previous);
  }
};

const markFavorite = (item: FavoritableItem, favorite: boolean | null) => {
  setFavoriteState(item, favorite);
  emit("update:favorite", favorite);
};
</script>
