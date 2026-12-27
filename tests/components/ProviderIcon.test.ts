import ProviderIcon from "@/components/ProviderIcon.vue";
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { ref } from "vue";

vi.mock("@/composables/useProviderIcon", () => ({
  useProviderIcon: () => ({
    iconDataUri: ref("data:image/svg+xml,"),
    applyInvert: ref(false),
    providerName: ref("Apple Music"),
  }),
}));

function tooltip(props: { title?: string }) {
  return mount(ProviderIcon, {
    props: { domain: "apple_music", size: 24, ...props },
  })
    .find("[title]")
    .element.getAttribute("title");
}

describe("ProviderIcon", () => {
  it("names the service", () => {
    expect(tooltip({})).toBe("Apple Music");
  });

  it("shows the title it is given instead", () => {
    expect(tooltip({ title: "Apple Music (Anna)" })).toBe("Apple Music (Anna)");
  });
});
