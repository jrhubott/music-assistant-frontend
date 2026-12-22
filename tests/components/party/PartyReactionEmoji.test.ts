import PartyReactionEmoji from "@/components/party/PartyReactionEmoji.vue";
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

describe("PartyReactionEmoji", () => {
  // The reactions the server offers (REACTIONS in its party provider)
  it.each(["🔥", "❤️", "😂", "🙌", "🎉", "💃"])(
    "shows %s as an image, not as text",
    (emoji) => {
      const wrapper = mount(PartyReactionEmoji, { props: { emoji } });

      expect(wrapper.find("img").attributes("src")).toBeTruthy();
      expect(wrapper.text()).toBe("");
    },
  );

  it("falls back to text for a reaction without an image", () => {
    const wrapper = mount(PartyReactionEmoji, { props: { emoji: "🦄" } });

    expect(wrapper.find("img").exists()).toBe(false);
    expect(wrapper.text()).toBe("🦄");
  });
});
