import { beforeEach, describe, expect, it, vi } from "vitest";

import { QueueAction } from "@/helpers/queue_actions";
import {
  MediaType,
  PlaybackState,
  type MediaItemTypeOrItemMapping,
  type QueueItem,
} from "@/plugins/api/interfaces";

const state = vi.hoisted(() => ({
  // the queue from the playing item on, as the server holds it
  queue: [] as string[],
  // what the next play_media call puts in, and where
  incoming: [] as string[],
  insertAt: 1 as number | "end",
  queueUris: {} as Record<string, string>,
  queueState: "playing",
  toastCalls: [] as { kind: string; message: string; options?: unknown }[],
}));

const apiMock = vi.hoisted(() => ({
  getPlayerQueueItems: vi.fn(
    async (_id: string, limit: number, offset: number) =>
      state.queue.slice(offset, offset + limit).map(
        (id) =>
          ({
            queue_item_id: id,
            media_item: { uri: state.queueUris[id] ?? `uri:${id}` },
          }) as unknown as QueueItem,
      ),
  ),
  playMedia: vi.fn(async () => {
    const at = state.insertAt === "end" ? state.queue.length : state.insertAt;
    state.queue.splice(at, 0, ...state.incoming);
  }),
  queueCommandMoveItem: vi.fn(async (_q: string, id: string, shift: number) => {
    const from = state.queue.indexOf(id);
    state.queue.splice(from, 1);
    state.queue.splice(from + shift, 0, id);
  }),
  queueCommandRemoveItem: vi.fn(async (_q: string, id: string) => {
    state.queue.splice(state.queue.indexOf(id), 1);
  }),
  queueCommandPlayIndex: vi.fn(),
}));

vi.mock("@/plugins/api", () => ({ api: apiMock, default: apiMock }));
vi.mock("@/plugins/i18n", () => ({
  $t: (key: string, args?: unknown[]) =>
    args ? `${key}:${JSON.stringify(args)}` : key,
}));
vi.mock("@/plugins/auth", () => ({ authManager: { hasScope: () => true } }));
vi.mock("@/composables/userPreferences", () => ({
  setUserPreference: vi.fn(),
}));
vi.mock("@/plugins/store", () => ({
  store: {
    get activePlayer() {
      return { available: true, player_id: "kitchen" };
    },
    get activePlayerQueue() {
      return {
        queue_id: "kitchen",
        display_name: "Kitchen",
        current_index: 0,
        items: state.queue.length,
        ended: false,
        state: state.queueState,
      };
    },
    currentUser: { preferences: {} },
  },
}));
vi.mock("vue-sonner", () => {
  const record = (kind: string) => (message: string, options?: unknown) =>
    state.toastCalls.push({ kind, message, options });
  return {
    toast: {
      success: record("success"),
      info: record("info"),
      error: record("error"),
      warning: record("warning"),
    },
  };
});

const { queueMedia } = await import("@/composables/useQueueActions");

const track = (name: string, uri = `uri:${name}`) =>
  ({
    name,
    uri,
    media_type: MediaType.TRACK,
    is_playable: true,
  }) as unknown as MediaItemTypeOrItemMapping;

interface ToastAction {
  label: string;
  onClick: () => void;
}
const lastToast = () => state.toastCalls[state.toastCalls.length - 1];
const toastButton = (label: string) => {
  const options = lastToast().options as {
    action?: ToastAction;
    cancel?: ToastAction;
  };
  return [options.action, options.cancel].find((b) => b?.label === label);
};

let nextId = 0;
const queueNext = async (name: string) => {
  state.incoming = [`q${nextId++}`];
  state.insertAt = 1;
  await queueMedia(track(name), QueueAction.NEXT);
};

describe("queueMedia", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.queue = ["playing", "rest"];
    state.queueUris = {};
    state.queueState = PlaybackState.PLAYING;
    state.toastCalls = [];
  });

  it("names the player in the toast", async () => {
    state.incoming = ["a1"];
    state.insertAt = "end";
    await queueMedia(track("Song"), QueueAction.ADD);

    expect(lastToast().message).toBe(
      'queue_actions.added_one:["Song","Kitchen"]',
    );
  });

  it("keeps several play next picks in the order they were made", async () => {
    await queueNext("A");
    const [a] = state.queue.slice(1, 2);
    await queueNext("B");
    await queueNext("C");

    const picks = state.queue.slice(1, 4);
    expect(picks[0]).toBe(a);
    expect(picks).toEqual([...picks].sort());
    expect(state.queue[4]).toBe("rest");
  });

  it("undoes what it added", async () => {
    state.incoming = ["a1", "a2"];
    state.insertAt = "end";
    await queueMedia(track("Album"), QueueAction.ADD);

    toastButton("queue_actions.undo")!.onClick();
    await vi.waitFor(() => expect(state.queue).toEqual(["playing", "rest"]));
    expect(lastToast().message).toBe("queue_actions.undone");
  });

  it("warns about a track that is already coming up instead of adding it", async () => {
    state.queueUris = { rest: "uri:Song" };
    await queueMedia(track("Song"), QueueAction.ADD);

    expect(apiMock.playMedia).not.toHaveBeenCalled();
    expect(lastToast().kind).toBe("info");

    state.incoming = ["again"];
    state.insertAt = "end";
    toastButton("queue_actions.add_again")!.onClick();
    await vi.waitFor(() => expect(state.queue).toContain("again"));
  });

  it("offers to play a queue that isn't playing", async () => {
    state.queueState = PlaybackState.IDLE;
    state.incoming = ["a1"];
    state.insertAt = "end";
    await queueMedia(track("Song"), QueueAction.ADD);

    toastButton("queue_actions.play_now")!.onClick();
    expect(apiMock.queueCommandPlayIndex).toHaveBeenCalledWith("kitchen", "a1");
  });
});
