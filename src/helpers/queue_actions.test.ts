import { describe, expect, it } from "vitest";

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

describe("addedItemIds", () => {
  it("returns the new ids in queue order", () => {
    expect(addedItemIds(["a", "b"], ["a", "x", "b", "y"])).toEqual(["x", "y"]);
  });

  it("returns nothing when nothing was added", () => {
    expect(addedItemIds(["a", "b"], ["a", "b"])).toEqual([]);
  });

  it("ignores ids that left the queue", () => {
    expect(addedItemIds(["a", "b"], ["b", "x"])).toEqual(["x"]);
  });
});

describe("upNextShift", () => {
  it("moves a batch behind the earlier play-next picks", () => {
    // playing, then the new batch, then two earlier picks, then the rest
    const upcoming = ["cur", "n1", "n2", "e1", "e2", "rest"];
    expect(upNextShift(upcoming, ["n1", "n2"], new Set(["e1", "e2"]))).toBe(2);
  });

  it("does not move a batch without earlier picks behind it", () => {
    const upcoming = ["cur", "n1", "rest"];
    expect(upNextShift(upcoming, ["n1"], new Set(["gone"]))).toBe(0);
  });

  it("stops counting at the first item that was not a pick", () => {
    const upcoming = ["cur", "n1", "e1", "rest", "e2"];
    expect(upNextShift(upcoming, ["n1"], new Set(["e1", "e2"]))).toBe(1);
  });

  it("does not move a batch a shuffle spread out", () => {
    const upcoming = ["cur", "n1", "e1", "n2"];
    expect(upNextShift(upcoming, ["n1", "n2"], new Set(["e1"]))).toBe(0);
  });

  it("does not move an empty batch", () => {
    expect(upNextShift(["cur", "e1"], [], new Set(["e1"]))).toBe(0);
  });
});

describe("nextUpRun", () => {
  it("keeps earlier picks still queued, then the new batch", () => {
    const upcoming = ["cur", "e1", "n1"];
    expect(nextUpRun(upcoming, new Set(["e1", "played"]), ["n1"])).toEqual([
      "e1",
      "n1",
    ]);
  });
});

describe("mainPlayAction", () => {
  it("uses a fixed choice over the remembered one", () => {
    expect(mainPlayAction(QueueAction.ADD, QueueAction.NEXT)).toBe(
      QueueAction.ADD,
    );
  });

  it("uses the remembered action when set to remember", () => {
    expect(mainPlayAction(MAIN_PLAY_BUTTON_REMEMBER, QueueAction.NEXT)).toBe(
      QueueAction.NEXT,
    );
  });

  it("leaves the choice to the server without a remembered action", () => {
    expect(mainPlayAction(MAIN_PLAY_BUTTON_REMEMBER, undefined)).toBe(
      undefined,
    );
    expect(mainPlayAction(undefined, "bogus")).toBe(undefined);
  });
});

describe("sameMedia", () => {
  it("matches the same uri", () => {
    expect(
      sameMedia({ uri: "library://track/1" }, { uri: "library://track/1" }),
    ).toBe(true);
  });

  it("matches a library item and the provider item it maps to", () => {
    const library = {
      uri: "library://track/1",
      provider_mappings: [{ item_id: "abc", provider_instance: "spotify--x" }],
    };
    const result = {
      uri: "spotify--x://track/abc",
      provider_mappings: [{ item_id: "abc", provider_instance: "spotify--x" }],
    };
    expect(sameMedia(library, result)).toBe(true);
  });

  it("does not match different media", () => {
    expect(
      sameMedia(
        {
          uri: "a",
          provider_mappings: [{ item_id: "1", provider_instance: "p" }],
        },
        {
          uri: "b",
          provider_mappings: [{ item_id: "2", provider_instance: "p" }],
        },
      ),
    ).toBe(false);
  });
});

describe("isQueueAction", () => {
  it("accepts only the queue actions", () => {
    expect(isQueueAction("next")).toBe(true);
    expect(isQueueAction("replace")).toBe(false);
    expect(isQueueAction(null)).toBe(false);
  });
});
