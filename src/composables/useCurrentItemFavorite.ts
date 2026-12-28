import {
  FAVORITABLE_MEDIA_TYPES,
  favoriteState,
  subscribeOwnFavorites,
} from "@/helpers/favorites";
import api from "@/plugins/api";
import { MediaType } from "@/plugins/api/interfaces";
import { store } from "@/plugins/store";
import { computed, effectScope, ref, watch } from "vue";

/**
 * The signed-in user's like or dislike of the item the active player is
 * playing.
 *
 * Shared by every surface showing it, so favouring from the full screen
 * player is reflected on the player bar behind it.
 */
export function useCurrentItemFavorite() {
  // an effect scope of its own: the watcher outlives whichever component
  // happened to ask for it first
  shared ??= effectScope(true).run(createCurrentItemFavorite)!;
  return shared;
}

let shared: ReturnType<typeof createCurrentItemFavorite> | undefined;

function createCurrentItemFavorite() {
  // a line-in or other live source has nothing to favourite or collect
  const currentItem = computed(() => {
    const item = store.curQueueItem?.media_item;
    return !item || item.media_type === MediaType.AUDIO_SOURCE
      ? undefined
      : item;
  });

  // Held apart from media_item.favorite: the server replaces the whole queue
  // item on refresh, which would drop an optimistic change with it.
  const favorite = ref<boolean | null>(null);
  // the uri of the current item's library item, which the server's favorite
  // events name, when it is a music provider's copy of it
  let libraryUri: string | undefined;
  watch(
    () => store.curQueueItem?.queue_item_id,
    (queueItemId) => {
      favorite.value = currentItem.value?.favorite ?? null;
      libraryUri = undefined;
      if (queueItemId) void loadOwnFavorite(queueItemId);
    },
    { immediate: true },
  );

  // A queue is shared by everyone listening to it, so its items hold no state
  // of the signed-in user: a music provider's copy of a track holds none at
  // all, a library item the state of whoever queued it. The library item the
  // server looks up for this user holds their own.
  async function loadOwnFavorite(queueItemId: string): Promise<void> {
    const item = currentItem.value;
    if (!item || !FAVORITABLE_MEDIA_TYPES.has(item.media_type)) return;
    const shown = favorite.value;
    // it runs on every song change, so a failure only keeps the state shown
    const libraryItem = await api
      .getLibraryItem(item.media_type, item.item_id, item.provider, {
        suppressGlobalError: true,
      })
      .catch(() => undefined);
    if (libraryItem === undefined) return;
    // the song may have changed, or the user changed its state, while the
    // server answered
    if (store.curQueueItem?.queue_item_id !== queueItemId) return;
    libraryUri = libraryItem?.uri;
    if (favorite.value !== shown) return;
    // an item outside the user's library holds no state of theirs
    favorite.value = favoriteState(libraryItem);
  }

  // follow the server's own view of the state once it confirms a change
  subscribeOwnFavorites((update) => {
    const item = currentItem.value;
    if (!item) return;
    if (update.uri === item.uri || update.uri === libraryUri) {
      favorite.value = update.favorite;
    } else if (
      !libraryUri &&
      update.media_type === item.media_type &&
      store.curQueueItem
    ) {
      // a like elsewhere may have just added a music provider's copy to the
      // library: look up whether the change was about this one
      void loadOwnFavorite(store.curQueueItem.queue_item_id);
    }
  });

  return { currentItem, favorite };
}
