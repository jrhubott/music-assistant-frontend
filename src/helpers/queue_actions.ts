// Pure logic behind the "play next" and "add to queue" buttons: which queue
// items an action added, where a "play next" batch belongs after the ones
// queued before it, and which action the main play button runs.

/** What a queue button does with the media it is given. */
export enum QueueAction {
  PLAY = "play",
  NEXT = "next",
  ADD = "add",
}

/** The main play button's setting: one fixed action, or the last one picked. */
export const MAIN_PLAY_BUTTON_REMEMBER = "remember";

/**
 * The ids in `after` that `before` did not hold, in queue order: the items an
 * action added.
 */
export function addedItemIds(before: string[], after: string[]): string[] {
  const known = new Set(before);
  return after.filter((id) => !known.has(id));
}

/**
 * How far a "play next" batch has to move down so it lands behind the items
 * queued with "play next" before it, instead of in front of them.
 *
 * The server puts every "play next" batch right after the playing item, so
 * three picks in a row would play in reverse. `upcoming` is the queue from the
 * playing item on, after the batch went in; `added` the batch; `earlierNext`
 * the ids of earlier "play next" picks. Counts the earlier picks that follow the
 * batch without a gap. Zero when the batch is not in one piece (a shuffled
 * queue spreads it out), so nothing is moved then.
 */
export function upNextShift(
  upcoming: string[],
  added: string[],
  earlierNext: ReadonlySet<string>,
): number {
  if (!added.length) return 0;
  const start = upcoming.indexOf(added[0]);
  if (start < 0) return 0;
  const inOnePiece = added.every((id, i) => upcoming[start + i] === id);
  if (!inOnePiece) return 0;
  let shift = 0;
  for (let i = start + added.length; i < upcoming.length; i++) {
    if (!earlierNext.has(upcoming[i])) break;
    shift++;
  }
  return shift;
}

/**
 * The "play next" ids still worth following: the earlier ones still in the
 * queue, then the new batch, which now comes last.
 */
export function nextUpRun(
  upcoming: string[],
  earlierNext: ReadonlySet<string>,
  added: string[],
): string[] {
  const present = new Set(upcoming);
  return [...[...earlierNext].filter((id) => present.has(id)), ...added];
}

/**
 * The action the main play button runs: the fixed one the user chose, else the
 * last one they picked, else none, so the server's own default applies.
 */
export function mainPlayAction(
  setting: unknown,
  remembered: unknown,
): QueueAction | undefined {
  if (isQueueAction(setting)) return setting;
  if (isQueueAction(remembered)) return remembered;
  return undefined;
}

/** The parts of a media item that tell whether two items are the same. */
export interface MediaIdentity {
  uri: string;
  provider_mappings?: { item_id: string; provider_instance: string }[];
}

/**
 * Whether two items are the same media: the same uri, or one provider item
 * that both map to, such as a library track and the search result it came from.
 */
export function sameMedia(a: MediaIdentity, b: MediaIdentity): boolean {
  if (a.uri === b.uri) return true;
  const keys = new Set(
    (a.provider_mappings ?? []).map(
      (m) => `${m.provider_instance}/${m.item_id}`,
    ),
  );
  return (b.provider_mappings ?? []).some((m) =>
    keys.has(`${m.provider_instance}/${m.item_id}`),
  );
}

/** Whether the value names one of the queue actions. */
export function isQueueAction(value: unknown): value is QueueAction {
  return Object.values(QueueAction).includes(value as QueueAction);
}
