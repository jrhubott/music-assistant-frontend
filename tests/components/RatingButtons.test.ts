import RatingButtons from "@/components/RatingButtons.vue";
import { MediaType, type MediaItem } from "@/plugins/api/interfaces";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { track } from "../fixtures/track";

const { apiMock } = vi.hoisted(() => ({
  apiMock: {
    addItemToFavorites: vi.fn(),
    removeItemFromFavorites: vi.fn(),
    setFavorite: vi.fn(),
    getLibraryItem: vi.fn(),
  },
}));

vi.mock("@/plugins/api", () => ({ api: apiMock, default: apiMock }));

function mountThumbs(item?: MediaItem, props: Record<string, unknown> = {}) {
  return mount(RatingButtons, {
    props: { item, ...props },
    global: { mocks: { $t: (key: string) => key } },
  });
}

function thumb(wrapper: VueWrapper, direction: "up" | "down") {
  return wrapper.findAll("button")[direction === "up" ? 0 : 1];
}

async function press(wrapper: VueWrapper, direction: "up" | "down") {
  await thumb(wrapper, direction).trigger("click");
  await flushPromises();
}

describe("RatingButtons", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    { favorite: null, up: "false", down: "false" },
    { favorite: true, up: "true", down: "false" },
    { favorite: false, up: "false", down: "true" },
  ])("lights the thumb of favorite $favorite", ({ favorite, up, down }) => {
    const wrapper = mountThumbs(track({ favorite }));

    expect(thumb(wrapper, "up").attributes("aria-pressed")).toBe(up);
    expect(thumb(wrapper, "down").attributes("aria-pressed")).toBe(down);
  });

  it.each([
    { favorite: null, up: "rating_like", down: "favorites_dislike" },
    { favorite: true, up: "rating_like_remove", down: "favorites_dislike" },
    { favorite: false, up: "rating_like", down: "favorites_dislike_remove" },
  ])(
    "says what each thumb does for favorite $favorite",
    ({ favorite, up, down }) => {
      const wrapper = mountThumbs(track({ favorite }));

      expect(thumb(wrapper, "up").attributes("aria-label")).toBe(up);
      expect(thumb(wrapper, "down").attributes("aria-label")).toBe(down);
    },
  );

  it("likes an item with the thumbs up", async () => {
    const item = track({ favorite: null });
    const wrapper = mountThumbs(item);

    await press(wrapper, "up");

    expect(apiMock.addItemToFavorites).toHaveBeenCalledWith(item);
    expect(item.favorite).toBe(true);
    expect(wrapper.emitted("update:favorite")).toEqual([[true]]);
  });

  it("reports a dislike once the server took it", async () => {
    const item = track({ favorite: null });
    const wrapper = mountThumbs(item);

    await press(wrapper, "down");

    expect(wrapper.emitted("disliked")).toEqual([[item]]);
  });

  it.each([
    { favorite: false, direction: "down" as const, refused: false },
    { favorite: null, direction: "up" as const, refused: false },
    { favorite: null, direction: "down" as const, refused: true },
  ])(
    "reports no dislike for $direction from $favorite (refused: $refused)",
    async ({ favorite, direction, refused }) => {
      if (refused) apiMock.setFavorite.mockRejectedValueOnce(new Error("no"));
      const wrapper = mountThumbs(track({ favorite }));

      await press(wrapper, direction);

      expect(wrapper.emitted("disliked")).toBeUndefined();
    },
  );

  it("dislikes a liked item with the thumbs down", async () => {
    const item = track({ favorite: true });
    const wrapper = mountThumbs(item);

    await press(wrapper, "down");

    expect(apiMock.setFavorite).toHaveBeenCalledWith(item, false);
    expect(item.favorite).toBe(false);
  });

  it.each([
    { favorite: true, direction: "up" as const },
    { favorite: false, direction: "down" as const },
  ])(
    "clears favorite $favorite when its lit thumb is pressed again",
    async ({ favorite, direction }) => {
      const item = track({ favorite });
      const wrapper = mountThumbs(item);

      await press(wrapper, direction);

      expect(apiMock.removeItemFromFavorites).toHaveBeenCalledWith(
        MediaType.TRACK,
        "1",
      );
      expect(item.favorite).toBeNull();
      expect(wrapper.emitted("update:favorite")).toEqual([[null]]);
    },
  );

  // the state is still on the server, so the thumb must stay lit
  it("keeps the state when the library cannot resolve the item", async () => {
    const item = track({ provider: "spotify", item_id: "sp1", favorite: true });
    apiMock.getLibraryItem.mockResolvedValue(null);
    const wrapper = mountThumbs(item);

    await press(wrapper, "up");

    expect(apiMock.removeItemFromFavorites).not.toHaveBeenCalled();
    expect(item.favorite).toBe(true);
    expect(thumb(wrapper, "up").attributes("aria-pressed")).toBe("true");
  });

  // the api reports the failure itself; the thumbs only have to undo the
  // change they showed ahead of it
  it("goes back to the previous state when the server refuses", async () => {
    const item = track({ favorite: null });
    apiMock.setFavorite.mockRejectedValue(new Error("refused"));
    const wrapper = mountThumbs(item);

    await press(wrapper, "down");

    expect(item.favorite).toBeNull();
    expect(wrapper.emitted("update:favorite")).toEqual([[false], [null]]);
  });

  // the player bar holds the state apart from the queue item
  it("shows and acts on the state it is given over the item's own", async () => {
    const item = track({ favorite: null });
    const wrapper = mountThumbs(item, { favorite: true });

    expect(thumb(wrapper, "up").attributes("aria-pressed")).toBe("true");

    await press(wrapper, "up");

    expect(apiMock.removeItemFromFavorites).toHaveBeenCalled();
  });

  it("disables both thumbs without an item", () => {
    const wrapper = mountThumbs();

    expect(thumb(wrapper, "up").attributes("disabled")).toBeDefined();
    expect(thumb(wrapper, "down").attributes("disabled")).toBeDefined();
  });
});
