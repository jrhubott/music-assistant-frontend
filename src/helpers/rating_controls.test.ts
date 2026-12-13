import { nextRating } from "@/helpers/rating_controls";
import { describe, expect, it } from "vitest";

describe("nextRating", () => {
  it.each([
    { current: null, pressed: true, next: true },
    { current: null, pressed: false, next: false },
    { current: true, pressed: true, next: null },
    { current: false, pressed: false, next: null },
    { current: true, pressed: false, next: false },
    { current: false, pressed: true, next: true },
  ])(
    "goes from $current to $next on pressing $pressed",
    ({ current, pressed, next }) => {
      expect(nextRating(current, pressed)).toBe(next);
    },
  );
});
