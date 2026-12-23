import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, reactive } from "vue";
import {
  EventType,
  MediaType,
  type EventMessage,
} from "@/plugins/api/interfaces";

const { mockGetLibraryItem, mockSubscribe, listeners } = vi.hoisted(() => ({
  mockGetLibraryItem: vi.fn(),
  mockSubscribe: vi.fn(),
  listeners: [] as Array<(evt: EventMessage) => void>,
}));

vi.mock("@/plugins/api", () => {
  const api = {
    getLibraryItem: mockGetLibraryItem,
    subscribe: mockSubscribe,
  };
  return { default: api, api };
});

// a store of its own per test: the shared instance of an earlier test keeps
// watching the store it was created with
let store = createStore();

function createStore() {
  return reactive({
    curQueueItem: undefined as unknown,
    currentUser: { user_id: "me" },
  });
}

const PROVIDER_TRACK = {
  media_type: MediaType.TRACK,
  item_id: "571977598",
  provider: "apple_music",
  uri: "apple_music://track/571977598",
  favorite: null,
};

function queueItem(queueItemId: string, mediaItem: object) {
  return { queue_item_id: queueItemId, media_item: mediaItem };
}

function setQueueItem(item: unknown) {
  store.curQueueItem = item;
}

function emitFavorite(data: object) {
  for (const listener of listeners) {
    listener({ event: EventType.FAVORITE_UPDATED, data } as EventMessage);
  }
}

async function flush() {
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function load() {
  // the composable shares one instance per module: a fresh one per test
  vi.resetModules();
  const current = store;
  vi.doMock("@/plugins/store", () => ({ store: current }));
  const { useCurrentItemFavorite } =
    await import("@/composables/useCurrentItemFavorite");
  return useCurrentItemFavorite();
}

describe("useCurrentItemFavorite", () => {
  beforeEach(() => {
    mockGetLibraryItem.mockReset();
    mockSubscribe.mockReset();
    listeners.length = 0;
    mockSubscribe.mockImplementation(
      (_type: EventType, cb: (evt: EventMessage) => void) => {
        listeners.push(cb);
        return () => {};
      },
    );
    store = createStore();
  });

  it("shows the user's like of a music provider's copy of a track", async () => {
    mockGetLibraryItem.mockResolvedValue({
      ...PROVIDER_TRACK,
      provider: "library",
      item_id: "42",
      uri: "library://track/42",
      favorite: true,
    });
    setQueueItem(queueItem("q1", PROVIDER_TRACK));
    const { favorite } = await load();
    expect(favorite.value).toBeNull();

    await flush();

    expect(mockGetLibraryItem).toHaveBeenCalledWith(
      MediaType.TRACK,
      "571977598",
      "apple_music",
      { suppressGlobalError: true },
    );
    expect(favorite.value).toBe(true);
  });

  it("replaces the state of whoever queued a library item with the user's own", async () => {
    const libraryTrack = {
      ...PROVIDER_TRACK,
      provider: "library",
      item_id: "42",
      uri: "library://track/42",
      favorite: true,
    };
    mockGetLibraryItem.mockResolvedValue({ ...libraryTrack, favorite: false });
    setQueueItem(queueItem("q1", libraryTrack));
    const { favorite } = await load();
    expect(favorite.value).toBe(true);

    await flush();

    expect(favorite.value).toBe(false);
  });

  it("shows nothing for an item outside the user's library", async () => {
    mockGetLibraryItem.mockResolvedValue(null);
    setQueueItem(queueItem("q1", { ...PROVIDER_TRACK, favorite: true }));
    const { favorite } = await load();

    await flush();

    expect(favorite.value).toBeNull();
  });

  it("keeps the state shown when the lookup fails", async () => {
    mockGetLibraryItem.mockRejectedValue(new Error("boom"));
    setQueueItem(queueItem("q1", { ...PROVIDER_TRACK, favorite: true }));
    const { favorite } = await load();

    await flush();

    expect(favorite.value).toBe(true);
  });

  it("does not look up a media type without a favorite state", async () => {
    setQueueItem(
      queueItem("q1", {
        media_type: MediaType.PODCAST_EPISODE,
        item_id: "1",
        provider: "library",
        uri: "library://podcast_episode/1",
      }),
    );
    await load();

    await flush();

    expect(mockGetLibraryItem).not.toHaveBeenCalled();
  });

  it("drops an answer for a song that is no longer playing", async () => {
    let resolve!: (value: unknown) => void;
    mockGetLibraryItem.mockReturnValueOnce(
      new Promise((promiseResolve) => {
        resolve = promiseResolve;
      }),
    );
    mockGetLibraryItem.mockResolvedValue(null);
    setQueueItem(queueItem("q1", PROVIDER_TRACK));
    const { favorite } = await load();

    setQueueItem(queueItem("q2", { ...PROVIDER_TRACK, item_id: "2" }));
    await flush();
    resolve({ ...PROVIDER_TRACK, favorite: true });
    await flush();

    expect(favorite.value).toBeNull();
  });

  it("keeps a change the user made while the server answered", async () => {
    let resolve!: (value: unknown) => void;
    mockGetLibraryItem.mockReturnValue(
      new Promise((promiseResolve) => {
        resolve = promiseResolve;
      }),
    );
    setQueueItem(queueItem("q1", PROVIDER_TRACK));
    const { favorite } = await load();

    favorite.value = false;
    resolve({ ...PROVIDER_TRACK, favorite: true });
    await flush();

    expect(favorite.value).toBe(false);
  });

  it("follows the user's changes named by the library item's uri", async () => {
    mockGetLibraryItem.mockResolvedValue({
      ...PROVIDER_TRACK,
      uri: "library://track/42",
      favorite: true,
    });
    setQueueItem(queueItem("q1", PROVIDER_TRACK));
    const { favorite } = await load();
    await flush();

    emitFavorite({
      uri: "library://track/42",
      media_type: MediaType.TRACK,
      item_id: "42",
      favorite: false,
      user_id: "me",
    });

    expect(favorite.value).toBe(false);
  });

  it("looks again when a like may have added the track to the library", async () => {
    mockGetLibraryItem.mockResolvedValueOnce(null);
    mockGetLibraryItem.mockResolvedValue({
      ...PROVIDER_TRACK,
      uri: "library://track/42",
      favorite: true,
    });
    setQueueItem(queueItem("q1", PROVIDER_TRACK));
    const { favorite } = await load();
    await flush();
    expect(favorite.value).toBeNull();

    emitFavorite({
      uri: "library://track/42",
      media_type: MediaType.TRACK,
      item_id: "42",
      favorite: true,
      user_id: "me",
    });
    await flush();

    expect(mockGetLibraryItem).toHaveBeenCalledTimes(2);
    expect(favorite.value).toBe(true);
  });
});
