import PartyQR from "@/components/party/PartyQR.vue";
import { EventType } from "@/plugins/api/interfaces";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  canShare: vi.fn(),
  copyToClipboard: vi.fn(),
  createInvitationFile: vi.fn(),
  enabledPlugins: new Set<string>(),
  partyConfig: { value: null as Record<string, unknown> | null },
  sendCommand: vi.fn(),
  share: vi.fn(),
  subscribe: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/composables/usePartyConfig", () => ({
  usePartyConfig: () => ({ config: mocks.partyConfig }),
}));

vi.mock("@/helpers/invitation_share", () => ({
  createInvitationFile: mocks.createInvitationFile,
}));

vi.mock("@/helpers/utils", () => ({
  copyToClipboard: mocks.copyToClipboard,
}));

vi.mock("@/plugins/api", () => ({
  default: {
    // held on the mock so the tests can prove the component reads the loaded
    // plugins rather than scanning the raw provider list again
    providers: { party: { domain: "party" } },
    sendCommand: mocks.sendCommand,
    subscribe: mocks.subscribe,
  },
}));

vi.mock("@/plugins/store", () => ({
  store: { enabledPlugins: mocks.enabledPlugins },
}));

vi.mock("@/plugins/i18n", () => ({
  $t: (key: string, values?: unknown[]) => {
    const translations: Record<string, string> = {
      "providers.party.copy_link": "Copy link",
      "providers.party.link_copy_fail": "Failed to copy link",
      "providers.party.link_copy_success": "Link copied!",
      "providers.party.more_share_options": "More sharing options",
      "providers.party.qr_default_text": "Scan to join",
      "providers.party.share_description": "Join the party",
      "providers.party.share_failed": "Couldn't share the invitation",
      "providers.party.share_invitation": "Share invitation",
      "providers.party.share_title": "Join the Music Assistant party",
    };
    if (key === "providers.party.share_named_title") {
      return `Join ${values?.[0]}`;
    }
    return translations[key] ?? key;
  },
}));

vi.mock("vue-sonner", () => ({
  toast: {
    error: mocks.toastError,
  },
}));

const JOIN_LINK = "https://example.com/party?join=abc";
const OTHER_JOIN_LINK = "https://example.com/party?join=xyz";

const WIFI = {
  name: "Guests",
  qr_data: "WIFI:T:WPA;S:Guests;P:example-pass;;",
};

/** Answer the commands the component sends; an Error rejects party/wifi. */
function mockCommands(
  url: string = JOIN_LINK,
  wifi: typeof WIFI | Error | null = null,
) {
  mocks.sendCommand.mockReset().mockImplementation(async (command: string) => {
    if (command === "party/url") return url;
    if (wifi instanceof Error) throw wifi;
    return wifi;
  });
}

const mountPartyQr = () =>
  mount(PartyQR, { global: { mocks: { $t: (key: string) => key } } });
const originalShare = Object.getOwnPropertyDescriptor(navigator, "share");
const originalCanShare = Object.getOwnPropertyDescriptor(navigator, "canShare");

describe("PartyQR", () => {
  let invitationFile: File;

  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    setNavigatorProperty("share", mocks.share);
    setNavigatorProperty("canShare", mocks.canShare);

    invitationFile = new File(["image"], "music-assistant-invitation.png", {
      type: "image/png",
    });
    mocks.partyConfig.value = {
      party_name: "Friday party",
      qr_text: "Bring your requests",
    };
    mocks.canShare.mockReset().mockReturnValue(true);
    mocks.copyToClipboard.mockReset().mockResolvedValue(true);
    mocks.createInvitationFile.mockReset().mockResolvedValue(invitationFile);
    mockCommands();
    mocks.share.mockReset().mockResolvedValue(undefined);
    mocks.subscribe.mockReset().mockReturnValue(vi.fn());
    mocks.toastError.mockReset();
    mocks.enabledPlugins.clear();
    mocks.enabledPlugins.add("party");
  });

  afterEach(() => {
    restoreNavigatorProperty("share", originalShare);
    restoreNavigatorProperty("canShare", originalCanShare);
    vi.unstubAllGlobals();
  });

  it("shares a branded invitation when native file sharing is supported", async () => {
    const wrapper = mountPartyQr();
    await flushPromises();

    expect(mocks.createInvitationFile).toHaveBeenCalledWith({
      description: "Bring your requests",
      joinLink: JOIN_LINK,
      logoUrl: expect.stringContaining("logo"),
      title: "Join Friday party",
    });

    await wrapper
      .get('[data-testid="invitation-share-primary"]')
      .trigger("click");
    await flushPromises();

    expect(mocks.share).toHaveBeenCalledWith({
      files: [invitationFile],
      text: "Bring your requests",
      title: "Join Friday party",
      url: JOIN_LINK,
    });
    expect(mocks.copyToClipboard).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("falls back to generic wording when the party has no config", async () => {
    mocks.partyConfig.value = null;

    const wrapper = mountPartyQr();
    await flushPromises();

    expect(wrapper.text()).toContain("Scan to join");
    expect(mocks.createInvitationFile).toHaveBeenCalledWith({
      description: "Join the party",
      joinLink: JOIN_LINK,
      logoUrl: expect.stringContaining("logo"),
      title: "Join the Music Assistant party",
    });
    wrapper.unmount();
  });

  it("keeps copy link available alongside native sharing", async () => {
    const wrapper = mountPartyQr();
    await flushPromises();

    await wrapper.get('[data-testid="invitation-share-menu"]').trigger("click");
    await flushPromises();
    const copyAction = document.querySelector<HTMLElement>(
      '[data-testid="invitation-share-copy"]',
    );
    expect(copyAction).not.toBeNull();

    copyAction?.click();
    await flushPromises();

    expect(mocks.copyToClipboard).toHaveBeenCalledWith(JOIN_LINK);
    expect(mocks.share).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("keeps the QR code itself as a copy shortcut", async () => {
    const wrapper = mountPartyQr();
    await flushPromises();

    await wrapper.get(".qr-link").trigger("click");
    await flushPromises();

    expect(mocks.copyToClipboard).toHaveBeenCalledWith(JOIN_LINK);
    wrapper.unmount();
  });

  it("removes the copy and share controls when the setting is off", async () => {
    mocks.partyConfig.value = { show_copy_link: false };
    const wrapper = mountPartyQr();
    await flushPromises();

    expect(wrapper.find(".qr-code").exists()).toBe(true);
    expect(wrapper.find("button").exists()).toBe(false);
    await wrapper.find(".qr-code").trigger("click");
    expect(mocks.copyToClipboard).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("shares the title, description, and link when files are unsupported", async () => {
    mocks.canShare.mockReturnValue(false);
    const wrapper = mountPartyQr();
    await flushPromises();

    expect(mocks.createInvitationFile).not.toHaveBeenCalled();
    await wrapper
      .get('[data-testid="invitation-share-primary"]')
      .trigger("click");
    await flushPromises();

    expect(mocks.share).toHaveBeenCalledWith({
      text: "Bring your requests",
      title: "Join Friday party",
      url: JOIN_LINK,
    });
    wrapper.unmount();
  });

  it("uses copy as the primary action when native sharing is unavailable", async () => {
    setNavigatorProperty("share", undefined);
    setNavigatorProperty("canShare", undefined);
    const wrapper = mountPartyQr();
    await flushPromises();

    const action = wrapper.get('[data-testid="invitation-share-primary"]');
    expect(action.text()).toBe("Copy link");
    expect(wrapper.find('[data-testid="invitation-share-menu"]').exists()).toBe(
      false,
    );

    await action.trigger("click");

    expect(mocks.copyToClipboard).toHaveBeenCalledWith(JOIN_LINK);
    expect(mocks.share).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("does not report closing the native share sheet as an error", async () => {
    const cancellation = new Error("Share cancelled");
    cancellation.name = "AbortError";
    mocks.share.mockRejectedValue(cancellation);
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const wrapper = mountPartyQr();
    await flushPromises();

    await wrapper
      .get('[data-testid="invitation-share-primary"]')
      .trigger("click");
    await flushPromises();

    expect(mocks.toastError).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("reports native sharing failures", async () => {
    const error = new Error("Sharing failed");
    mocks.share.mockRejectedValue(error);
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const wrapper = mountPartyQr();
    await flushPromises();

    await wrapper
      .get('[data-testid="invitation-share-primary"]')
      .trigger("click");
    await flushPromises();

    expect(consoleError).toHaveBeenCalledWith(
      "Failed to share invitation:",
      error,
    );
    expect(mocks.toastError).toHaveBeenCalledWith(
      "Couldn't share the invitation",
    );
    wrapper.unmount();
  });

  it("regenerates the code when the provider list changes", async () => {
    const wrapper = mountPartyQr();
    await flushPromises();
    const symbol = wrapper.get(".qr-code path").attributes("d");
    mockCommands(OTHER_JOIN_LINK);

    await providersUpdated();

    expect(mocks.sendCommand).toHaveBeenCalledWith("party/url");
    expect(wrapper.get(".qr-code path").attributes("d")).not.toBe(symbol);
    expect(wrapper.emitted("available")?.at(-1)).toEqual([true]);
    wrapper.unmount();
  });

  it("shows the guest Wi-Fi code next to the join code", async () => {
    mockCommands(JOIN_LINK, WIFI);
    const wrapper = mountPartyQr();
    await flushPromises();

    expect(wrapper.findAll(".qr-code")).toHaveLength(2);
    expect(wrapper.get('[data-testid="party-wifi-qr"]').text()).toContain(
      "Guests",
    );
    wrapper.unmount();
  });

  it("shows the two codes in turn where there is no room for both", async () => {
    vi.useFakeTimers();
    mockCommands(JOIN_LINK, WIFI);
    const wrapper = mount(PartyQR, {
      props: { alternate: true },
      global: { mocks: { $t: (key: string) => key } },
    });
    await flushPromises();
    const shown = () => ({
      wifi: wrapper.find('[data-testid="party-wifi-qr"]').exists(),
      join: !wrapper
        .get(".qr-display")
        .attributes("style")
        ?.includes("display: none"),
    });

    expect(shown()).toEqual({ wifi: false, join: true });
    await vi.advanceTimersByTimeAsync(15000);
    expect(shown()).toEqual({ wifi: true, join: false });
    await vi.advanceTimersByTimeAsync(15000);
    expect(shown()).toEqual({ wifi: false, join: true });
    wrapper.unmount();
    vi.useRealTimers();
  });

  it("shows only the join code when no Wi-Fi is set", async () => {
    const wrapper = mountPartyQr();
    await flushPromises();

    expect(wrapper.findAll(".qr-code")).toHaveLength(1);
    expect(wrapper.find('[data-testid="party-wifi-qr"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it("keeps the join code when the Wi-Fi details are refused", async () => {
    mockCommands(JOIN_LINK, new Error("Guests cannot read the Wi-Fi details"));
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const wrapper = mountPartyQr();
    await flushPromises();

    expect(wrapper.findAll(".qr-code")).toHaveLength(1);
    expect(wrapper.emitted("available")?.at(-1)).toEqual([true]);
    consoleError.mockRestore();
    wrapper.unmount();
  });

  it("drops the code without a round-trip once the plugin is gone", async () => {
    const wrapper = mountPartyQr();
    await flushPromises();
    mocks.sendCommand.mockClear();
    mocks.enabledPlugins.clear();

    await providersUpdated();

    expect(mocks.sendCommand).not.toHaveBeenCalled();
    expect(wrapper.emitted("available")?.at(-1)).toEqual([false]);
    expect(wrapper.find(".qr-code").exists()).toBe(false);
    wrapper.unmount();
  });
});

/**
 * Hand the component the provider update it subscribed for.
 */
async function providersUpdated() {
  const call = mocks.subscribe.mock.calls.find(
    ([event]) => event === EventType.PROVIDERS_UPDATED,
  );
  if (!call) throw new Error("No subscriber for providers_updated");
  await call[1]();
  await flushPromises();
}

function setNavigatorProperty(property: "share" | "canShare", value: unknown) {
  Object.defineProperty(navigator, property, {
    configurable: true,
    value,
  });
}

function restoreNavigatorProperty(
  property: "share" | "canShare",
  descriptor: PropertyDescriptor | undefined,
) {
  if (descriptor) {
    Object.defineProperty(navigator, property, descriptor);
  } else {
    Reflect.deleteProperty(navigator, property);
  }
}
