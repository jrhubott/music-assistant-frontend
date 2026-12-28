import PlayerVolume from "@/layouts/default/PlayerOSD/PlayerVolume.vue";
import { api, type MusicAssistantApi } from "@/plugins/api";
import {
  IdentifierType,
  PlaybackState,
  type Player,
  PlayerFeature,
  PlayerType,
} from "@/plugins/api/interfaces";
import { store as storeModule } from "@/plugins/store";
import { mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getVolumeIconComponent } = vi.hoisted(() => ({
  getVolumeIconComponent: vi.fn(() => "span"),
}));

vi.mock("@/plugins/api", async () => {
  const { reactive } = await vi.importActual<typeof import("vue")>("vue");
  const api = reactive({
    players: {} as Record<string, Player>,
    playerCommandGroupVolume:
      vi.fn<MusicAssistantApi["playerCommandGroupVolume"]>(),
    playerCommandGroupVolumeDown:
      vi.fn<MusicAssistantApi["playerCommandGroupVolumeDown"]>(),
    playerCommandGroupVolumeMute:
      vi.fn<MusicAssistantApi["playerCommandGroupVolumeMute"]>(),
    playerCommandGroupVolumeUp:
      vi.fn<MusicAssistantApi["playerCommandGroupVolumeUp"]>(),
    playerCommandMuteToggle:
      vi.fn<MusicAssistantApi["playerCommandMuteToggle"]>(),
    playerCommandVolumeDown:
      vi.fn<MusicAssistantApi["playerCommandVolumeDown"]>(),
    playerCommandVolumeSet:
      vi.fn<MusicAssistantApi["playerCommandVolumeSet"]>(),
    playerCommandVolumeUp: vi.fn<MusicAssistantApi["playerCommandVolumeUp"]>(),
  });
  return { api, default: api };
});

vi.mock("@/plugins/store", () => ({
  store: {
    isTouchscreen: false,
    mobileLayout: false,
  },
}));

vi.mock("@/helpers/utils", () => ({
  getVolumeIconComponent,
  truncateString: (value: string) => value,
}));

// the real store computes these; on the mock they are plain writable state
const store = storeModule as typeof storeModule & { mobileLayout: boolean };

function createPlayer(overrides: Partial<Player> = {}): Player {
  return {
    player_id: "parent",
    provider: "test",
    type: PlayerType.PLAYER,
    name: "Kitchen",
    available: true,
    device_info: {
      model: "Test",
      manufacturer: "Test",
      software_version: null,
      model_id: null,
      manufacturer_id: null,
      identifiers: {
        [IdentifierType.MAC_ADDRESS]: "",
        [IdentifierType.SERIAL_NUMBER]: "",
        [IdentifierType.UUID]: "",
        [IdentifierType.IP_ADDRESS]: "",
        [IdentifierType.UNKNOWN]: "",
      },
    },
    supported_features: [PlayerFeature.VOLUME_SET],
    can_group_with: [],
    enabled: true,
    playback_state: PlaybackState.PLAYING,
    powered: true,
    volume_level: 25,
    volume_muted: false,
    group_members: [],
    static_group_members: [],
    source_list: [],
    sound_mode_list: [],
    options: [],
    group_volume: 25,
    group_volume_muted: false,
    hide_in_ui: false,
    private: false,
    icon: "speaker",
    power_control: "power",
    volume_control: "volume",
    mute_control: "mute",
    needs_setup: false,
    has_setup_flow: false,
    setup_reason: null,
    legacy_ids: [],
    protocols: [],
    output_protocols: [],
    active_output_protocol: null,
    elapsed_time: null,
    elapsed_time_last_updated: null,
    current_media: null,
    active_source: null,
    active_sound_mode: null,
    active_group: null,
    synced_to: null,
    sleep_timer_expires_at: null,
    sleep_timer_mode: null,
    active_source_audio: null,
    ...overrides,
  };
}

const BAR_WIDTH = 200;

describe("PlayerVolume bar on mobile", () => {
  let wrapper: VueWrapper | undefined;

  function mountBar(player: Player, props: Record<string, unknown> = {}) {
    wrapper = mount(PlayerVolume, {
      props: { player, ...props },
      global: { mocks: { $t: (key: string) => key } },
    });
    return wrapper;
  }

  function mountBarGroup() {
    const parent = createPlayer({ group_members: ["parent", "child"] });
    api.players = { parent, child: createPlayer({ player_id: "child" }) };
    return mountBar(parent, {
      preferGroupVolume: true,
      enablePopout: false,
      requestExpandOnGroupTap: true,
    });
  }

  const level = () => wrapper!.get("[role=slider]").attributes("aria-valuenow");
  const button = (direction: "up" | "down") =>
    wrapper!.get(`[aria-label="tooltip.volume_${direction}"]`);

  function touch(type: string, clientX: number) {
    const point = { clientX, clientY: 10 };
    return wrapper!.get("[role=slider]").trigger(type, {
      touches: [point],
      changedTouches: [point],
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    api.players = {};
    store.mobileLayout = true;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      left: 0,
      right: BAR_WIDTH,
      top: 0,
      bottom: 48,
      width: BAR_WIDTH,
      height: 48,
    } as DOMRect);
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
    vi.restoreAllMocks();
    vi.useRealTimers();
    store.mobileLayout = false;
  });

  it("replaces the slider only in the mobile layout", () => {
    store.mobileLayout = false;
    expect(mountBar(createPlayer()).find("[data-volume-bar]").exists()).toBe(
      false,
    );
    wrapper!.unmount();
    store.mobileLayout = true;
    expect(mountBar(createPlayer()).find("[data-volume-bar]").exists()).toBe(
      true,
    );
  });

  it("changes the volume by one for each tap on a button", async () => {
    mountBar(createPlayer());

    await button("up").trigger("click");
    expect(api.playerCommandVolumeSet).toHaveBeenLastCalledWith("parent", 26);
    await vi.advanceTimersByTimeAsync(1000);
    await button("down").trigger("click");
    await button("down").trigger("click");
    await vi.advanceTimersByTimeAsync(200);

    expect(api.playerCommandVolumeSet).toHaveBeenLastCalledWith("parent", 24);
    expect(level()).toBe("24");
  });

  it("keeps stepping while a button is held and stops on release", async () => {
    mountBar(createPlayer());

    await button("up").trigger("pointerdown");
    await vi.advanceTimersByTimeAsync(400);
    expect(level()).toBe("25");
    await vi.advanceTimersByTimeAsync(300);
    const held = Number(level());
    expect(held).toBeGreaterThan(26);

    await button("up").trigger("pointerup");
    await button("up").trigger("click", { detail: 1 });
    await vi.advanceTimersByTimeAsync(1000);

    expect(Number(level())).toBe(held);
    expect(api.playerCommandVolumeSet).toHaveBeenLastCalledWith("parent", held);
  });

  it("does not step when a scroll takes over the press", async () => {
    mountBar(createPlayer());

    await button("up").trigger("pointerdown");
    await button("up").trigger("pointercancel");
    await vi.advanceTimersByTimeAsync(1000);

    expect(api.playerCommandVolumeSet).not.toHaveBeenCalled();
  });

  it("drags from the current volume instead of jumping to the finger", async () => {
    mountBar(createPlayer());

    await touch("touchstart", 150);
    await touch("touchmove", 160);
    await touch("touchmove", 166);
    await touch("touchend", 166);

    // 6px of a 200px bar at half speed, rounded to a whole step
    expect(api.playerCommandVolumeSet).toHaveBeenLastCalledWith("parent", 27);
  });

  it("ignores a tap on the middle for a single player", async () => {
    mountBar(createPlayer());

    await touch("touchstart", 150);
    await touch("touchend", 150);

    expect(api.playerCommandVolumeSet).not.toHaveBeenCalled();
    expect(api.playerCommandVolumeUp).not.toHaveBeenCalled();
  });

  it("opens the group volumes from the middle and steps the group from a button", async () => {
    mountBarGroup();

    await touch("touchstart", 150);
    await touch("touchend", 150);
    expect(wrapper!.emitted("toggle-group-expansion")).toHaveLength(1);

    await button("up").trigger("click");
    expect(api.playerCommandGroupVolume).toHaveBeenCalledWith("parent", 26);
    expect(wrapper!.emitted("toggle-group-expansion")).toHaveLength(1);
  });

  it("only leaves the mute button working while muted", async () => {
    mountBar(createPlayer({ volume_muted: true }));

    expect(button("up").attributes("disabled")).toBeDefined();
    expect(button("down").attributes("disabled")).toBeDefined();
    await wrapper!.get('[aria-label="tooltip.unmute"]').trigger("click");

    expect(api.playerCommandMuteToggle).toHaveBeenCalledWith("parent");
  });

  it("steps with the arrow keys", async () => {
    mountBar(createPlayer());
    const slider = wrapper!.get("[role=slider]");

    await slider.trigger("keydown", { key: "ArrowRight" });
    expect(level()).toBe("26");
    await slider.trigger("keydown", { key: "ArrowDown" });
    expect(level()).toBe("25");
  });
});
