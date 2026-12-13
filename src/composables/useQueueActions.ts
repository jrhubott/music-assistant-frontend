// The "play next" and "add to queue" buttons: run the action on the active
// player, keep "play next" picks in the order they were made, and confirm it
// in a toast that can undo it.
import { computed } from "vue";
import { toast } from "vue-sonner";

import { setUserPreference } from "@/composables/userPreferences";
import {
  addedItemIds,
  isQueueAction,
  MAIN_PLAY_BUTTON_REMEMBER,
  mainPlayAction,
  nextUpRun,
  QueueAction,
  sameMedia,
  upNextShift,
} from "@/helpers/queue_actions";
import { api } from "@/plugins/api";
import { ApiCommandError } from "@/plugins/api/errors";
import {
  MediaItemTypeOrItemMapping,
  MediaType,
  PlaybackState,
  QueueItem,
  QueueOption,
  Scope,
} from "@/plugins/api/interfaces";
import { authManager } from "@/plugins/auth";
import { $t } from "@/plugins/i18n";
import { store } from "@/plugins/store";

/** User preference: show the queue buttons on rows and search results. */
export const SHOW_QUEUE_BUTTONS = "show_queue_buttons";
/** User preference: what the main play button on a detail page does. */
export const MAIN_PLAY_BUTTON = "main_play_button";
// the action last picked from the main play button's menu
const MAIN_PLAY_BUTTON_LAST = "main_play_button_last";

// the queue is read in pages of this size, up to the limit, to tell which items
// an action added; a longer queue keeps the action but can't undo it
const PAGE_SIZE = 500;
const MAX_UPCOMING = 2000;

// long enough to reach the toast's undo button; the default is about 4 seconds
const UNDO_TOAST_MS = 8000;

// per queue, the items queued with "play next", so the next pick goes behind them
const nextUpByQueue = new Map<string, Set<string>>();

/** Whether the user has the queue buttons turned on. */
export function readShowQueueButtons(): boolean {
  return store.currentUser?.preferences?.[SHOW_QUEUE_BUTTONS] !== false;
}

/** The main play button's setting: "remember" or a fixed action. */
export function readMainPlayButtonSetting(): string {
  const value = store.currentUser?.preferences?.[MAIN_PLAY_BUTTON];
  return isQueueAction(value) ? value : MAIN_PLAY_BUTTON_REMEMBER;
}

/** Whether the queue buttons show on rows and search results. Reactive. */
export const showQueueButtons = computed(
  () => authManager.hasScope(Scope.QUEUES_CONTROL) && readShowQueueButtons(),
);

/** The main play button's setting. Reactive. */
export const mainPlayButtonSetting = computed(readMainPlayButtonSetting);

/**
 * What the main play button runs, or undefined for the server's own default.
 * Reactive.
 */
export const mainPlayButtonAction = computed(() =>
  mainPlayAction(
    mainPlayButtonSetting.value,
    store.currentUser?.preferences?.[MAIN_PLAY_BUTTON_LAST],
  ),
);

/** Remember the action picked from the main play button's menu. */
export async function rememberMainPlayAction(action: QueueAction) {
  if (mainPlayButtonSetting.value !== MAIN_PLAY_BUTTON_REMEMBER) return;
  if (store.currentUser?.preferences?.[MAIN_PLAY_BUTTON_LAST] === action)
    return;
  await setUserPreference(MAIN_PLAY_BUTTON_LAST, action);
}

interface QueueMediaOptions {
  // queue it even when the track is already coming up
  force?: boolean;
}

/**
 * Queue media on the active player with "play next" or "add to queue", and
 * confirm it in a toast that names the player and can undo it.
 */
export async function queueMedia(
  media: MediaItemTypeOrItemMapping | MediaItemTypeOrItemMapping[],
  action: QueueAction.NEXT | QueueAction.ADD,
  options: QueueMediaOptions = {},
): Promise<void> {
  const items = Array.isArray(media) ? media : [media];
  const player = store.activePlayer;
  const queue = store.activePlayerQueue;
  if (!items.length) return;
  if (!player?.available || !queue) {
    toast.error($t("queue_actions.no_player"));
    return;
  }
  const queueId = queue.queue_id;
  const playerName = queue.display_name;
  const fromIndex = queue.current_index ?? 0;
  const wasIdle =
    queue.items === 0 ||
    queue.ended ||
    ![PlaybackState.PLAYING, PlaybackState.PAUSED].includes(queue.state);

  const before = await readUpcoming(queueId, fromIndex);
  const single = items.length === 1 ? items[0] : undefined;
  if (
    !options.force &&
    single?.media_type === MediaType.TRACK &&
    before &&
    (wasIdle ? before : before.slice(1)).some(
      (queued) => queued.media_item && sameMedia(queued.media_item, single),
    )
  ) {
    toast.info($t("queue_actions.already_queued", [single.name, playerName]), {
      action: {
        label: $t("queue_actions.add_again"),
        onClick: () => void queueMedia(media, action, { force: true }),
      },
      duration: UNDO_TOAST_MS,
    });
    return;
  }

  try {
    await api.playMedia(
      single ?? items,
      action === QueueAction.NEXT ? QueueOption.NEXT : QueueOption.ADD,
      { queue_id: queueId },
    );
  } catch (err) {
    // a server error with a reason already got its own toast from the api
    if (!(err instanceof ApiCommandError && err.details)) {
      toast.error($t("queue_actions.failed"));
    }
    return;
  }

  const after = await readUpcoming(queueId, fromIndex);
  const beforeIds = before?.map((item) => item.queue_item_id);
  let afterIds = after?.map((item) => item.queue_item_id);
  const added = beforeIds && afterIds ? addedItemIds(beforeIds, afterIds) : [];

  if (action === QueueAction.NEXT && afterIds && added.length) {
    afterIds = await keepNextUpOrder(queueId, afterIds, added);
  }

  showQueuedToast({
    queueId,
    playerName,
    action,
    added,
    name: single?.name ?? "",
    wasIdle,
  });
}

/**
 * Move a "play next" batch behind the earlier picks, and remember it for the
 * next one. Gives back the queue order after the move.
 */
async function keepNextUpOrder(
  queueId: string,
  upcoming: string[],
  added: string[],
): Promise<string[]> {
  const earlier = nextUpByQueue.get(queueId) ?? new Set<string>();
  const shift = upNextShift(upcoming, added, earlier);
  let order = upcoming;
  if (shift > 0) {
    try {
      // the last of the batch first, so each one lands behind the one after it
      for (const id of [...added].reverse()) {
        await api.queueCommandMoveItem(queueId, id, shift);
      }
      const start = upcoming.indexOf(added[0]);
      order = [
        ...upcoming.slice(0, start),
        ...upcoming.slice(start + added.length, start + added.length + shift),
        ...added,
        ...upcoming.slice(start + added.length + shift),
      ];
    } catch {
      // the batch still plays next, only ahead of the earlier picks
      toast.error($t("queue_actions.reorder_failed"));
    }
  }
  nextUpByQueue.set(queueId, new Set(nextUpRun(order, earlier, added)));
  return order;
}

interface QueuedToast {
  queueId: string;
  playerName: string;
  action: QueueAction;
  added: string[];
  name: string;
  wasIdle: boolean;
}

function showQueuedToast(info: QueuedToast) {
  const { queueId, playerName, action, added, wasIdle } = info;
  const prefix = action === QueueAction.NEXT ? "next" : "added";
  let message: string;
  if (added.length > 1) {
    message = $t(`queue_actions.${prefix}_many`, [added.length, playerName]);
  } else if (info.name) {
    message = $t(`queue_actions.${prefix}_one`, [info.name, playerName]);
  } else {
    // several items, but the queue was too long to count what went in
    message = $t(`queue_actions.${prefix}_some`, [playerName]);
  }

  const undoAction = added.length
    ? {
        label: $t("queue_actions.undo"),
        onClick: () => void undoQueued(queueId, added),
      }
    : undefined;
  const viewQueue = {
    label: $t("queue_actions.view_queue"),
    onClick: () => {
      store.showFullscreenPlayer = true;
      store.showQueueItems = true;
    },
  };
  // a queue that isn't playing only filled up, so offer to start it
  const playNow = added.length
    ? {
        label: $t("queue_actions.play_now"),
        onClick: () => void api.queueCommandPlayIndex(queueId, added[0]),
      }
    : undefined;

  if (wasIdle && playNow) {
    toast.success(message, {
      action: playNow,
      cancel: undoAction,
      duration: UNDO_TOAST_MS,
    });
  } else {
    toast.success(message, {
      action: undoAction ?? viewQueue,
      cancel: undoAction ? viewQueue : undefined,
      duration: UNDO_TOAST_MS,
    });
  }
}

async function undoQueued(queueId: string, added: string[]) {
  let removed = 0;
  for (const id of added) {
    try {
      await api.queueCommandRemoveItem(queueId, id);
      removed++;
    } catch {
      // the item already left the queue, or the player holds it now
    }
  }
  const earlier = nextUpByQueue.get(queueId);
  if (earlier) for (const id of added) earlier.delete(id);
  if (removed === added.length) {
    toast.success($t("queue_actions.undone"));
  } else {
    toast.warning($t("queue_actions.undone_partly"));
  }
}

/**
 * The queue from the given index on, or undefined when it is too long to read
 * whole or can't be read.
 */
async function readUpcoming(
  queueId: string,
  fromIndex: number,
): Promise<QueueItem[] | undefined> {
  const items: QueueItem[] = [];
  try {
    while (items.length < MAX_UPCOMING) {
      const page = await api.getPlayerQueueItems(
        queueId,
        PAGE_SIZE,
        fromIndex + items.length,
      );
      items.push(...page);
      if (page.length < PAGE_SIZE) return items;
    }
  } catch {
    return undefined;
  }
  return undefined;
}
