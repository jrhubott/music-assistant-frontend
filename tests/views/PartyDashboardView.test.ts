import LyricsViewer from "@/components/LyricsViewer.vue";
import { AlertDialog } from "@/components/ui/alert-dialog";
import api from "@/plugins/api";
import {
  EventType,
  ImageType,
  PlaybackState,
  type PartyConfig,
  type PlayerQueue,
  type QueueItem,
  type Scope,
} from "@/plugins/api/interfaces";
import { store as storeModule } from "@/plugins/store";
import PartyDashboardView from "@/views/PartyDashboardView.vue";
import { type VueWrapper, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BUILTIN_ROLE_SCOPES, scopeChecker } from "../fixtures/scopes";

// Reactive, so the view's own chrome follows the flag the way it does in the app.
vi.mock("@/plugins/store", async () => {
  const { reactive } = await vi.importActual<typeof import("vue")>("vue");
  return {
    store: reactive({
      frameless: false,
      activePlayerId: undefined,
      activePlayer: undefined,
      activePlayerQueue: undefined,
      curQueueItem: undefined,
    }),
  };
});

// Tracks live subscriptions the way the api does, so one that outlives the
// view stays listed here and keeps receiving events.
const events = vi.hoisted(() => {
  type Listener = { type: unknown; handler: (evt: unknown) => unknown };
  const listeners: Listener[] = [];
  return {
    listeners,
    subscribe: (type: unknown, handler: (evt: unknown) => unknown) => {
      const listener = { type, handler };
      listeners.push(listener);
      return () => {
        const index = listeners.indexOf(listener);
        if (index !== -1) listeners.splice(index, 1);
      };
    },
    emit: (type: unknown, evt: unknown) => {
      for (const listener of listeners) {
        if (listener.type === type) listener.handler(evt);
      }
    },
  };
});

vi.mock("@/plugins/api", () => {
  const api = {
    baseUrl: "",
    serverInfo: { value: undefined },
    players: {},
    providers: {},
    queues: {},
    sendCommand: vi.fn().mockResolvedValue(null),
    subscribe: vi.fn(events.subscribe),
    getPlayerQueueItems: vi.fn().mockResolvedValue([]),
    getTrackLyrics: vi.fn().mockResolvedValue([null, null]),
  };
  // the view imports the default export, @/helpers/utils the named one
  return { default: api, api };
});

const { hasScope } = vi.hoisted(() => ({
  hasScope: vi.fn<(scope: Scope) => boolean>(),
}));

// Pulled in transitively via @/helpers/utils; mocked so their module-load side effects (AuthManager reading localStorage) don't leak into this test.
vi.mock("@/plugins/router", () => ({ default: {} }));
vi.mock("@/plugins/auth", () => ({ authManager: { hasScope }, default: {} }));

vi.mock("vue-router", () => ({ useRouter: () => ({ push: vi.fn() }) }));

// Only the theme read is stood in for; the dialog primitives further down the
// tree use the rest of the module for real.
vi.mock("@vueuse/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@vueuse/core")>()),
  useColorMode: () => ({ value: "light" }),
}));

// The party config a test sets before mounting; null is a party with nothing set.
const partyConfig = vi.hoisted(() => ({
  current: null as Partial<PartyConfig> | null,
}));

vi.mock("@/composables/usePartyConfig", () => ({
  usePartyConfig: () => ({
    config: { value: partyConfig.current },
    fetchConfig: vi.fn(async () => partyConfig.current),
  }),
}));

vi.mock("@/composables/visualizer/useVisualizer", async () => {
  const { ref } = await vi.importActual<typeof import("vue")>("vue");
  return {
    useVisualizer: () => ({
      visualizerEnabledPref: ref(false),
      visualizerPresetPref: ref(""),
      visualizerBlurPref: ref(0),
      visualizerOpacityPref: ref(1),
      visualizerAvailable: ref(false),
      visualizerActive: ref(false),
      toggleVisualizer: vi.fn(),
    }),
  };
});

vi.mock("@/composables/lyrics/useLyricsElapsedTime", () => ({
  useLyricsElapsedTime: () => ({ elapsedTime: { value: 0 } }),
}));

// the real store computes these; on the mock they are plain writable state
const store = storeModule as typeof storeModule & {
  activePlayerQueue?: PlayerQueue;
  curQueueItem?: QueueItem;
};

// The view drives the real Fullscreen API, which happy-dom does not implement,
// so it is stood up here as a small state machine that fires the same event the
// browser does.
let fullscreenElement: Element | null = null;
const requestFullscreen = vi.fn(() => {
  fullscreenElement = document.documentElement;
  document.dispatchEvent(new Event("fullscreenchange"));
  return Promise.resolve();
});
const exitFullscreen = vi.fn(() => {
  fullscreenElement = null;
  document.dispatchEvent(new Event("fullscreenchange"));
  return Promise.resolve();
});

const ButtonStub = { template: "<button><slot /></button>" };

let wrapper: VueWrapper | undefined;

function mountViewRaw() {
  wrapper = mount(PartyDashboardView, {
    global: {
      mocks: { $t: (key: string) => key },
      stubs: {
        Badge: { template: '<span data-testid="badge"><slot /></span>' },
        Button: ButtonStub,
        LyricsViewer: true,
        PartyQR: true,
        PartyTrackCard: true,
        ShowDashboardButton: true,
        VisualizerCanvas: true,
      },
    },
  });
  return wrapper;
}

async function mountView() {
  const view = mountViewRaw();
  await flushPromises();
  return view;
}

const ENTER_FULLSCREEN = '[aria-label="tooltip.enter_fullscreen"]';
const EXIT_FULLSCREEN = '[aria-label="tooltip.exit_fullscreen"]';

const enterFullscreen = (view: VueWrapper) =>
  view.get(ENTER_FULLSCREEN).trigger("click");

/**
 * Stands in for the Wake Lock API, which happy-dom does not implement.
 *
 * `settle()` resolves a pending request, so a test can leave the view while
 * one is still in flight. Sentinels fire `release` on release, the way the
 * browser does.
 */
function fakeWakeLock() {
  let pending: ((sentinel: unknown) => void) | undefined;
  const request = vi.fn(
    () =>
      new Promise((resolve) => {
        pending = resolve;
      }),
  );
  Object.defineProperty(navigator, "wakeLock", {
    configurable: true,
    value: { request },
  });
  return {
    request,
    settle: () => {
      const listeners: (() => void)[] = [];
      const sentinel = {
        released: false,
        release: vi.fn(() => {
          sentinel.released = true;
          listeners.forEach((listener) => listener());
          return Promise.resolve();
        }),
        addEventListener: (_type: string, listener: () => void) =>
          listeners.push(listener),
      };
      pending?.(sentinel);
      pending = undefined;
      return sentinel;
    },
    restore: () => {
      delete (navigator as { wakeLock?: unknown }).wakeLock;
    },
  };
}

/**
 * Records document listeners while a view runs.
 *
 * `stop()` restores the originals and returns the event types still attached,
 * which is what tells a removed listener apart from one added back afterwards.
 */
function trackDocumentListeners() {
  const attached = new Map<unknown, string>();
  const { addEventListener, removeEventListener } = document;
  document.addEventListener = ((type: string, handler: never) => {
    attached.set(handler, type);
    return addEventListener.call(document, type, handler);
  }) as never;
  document.removeEventListener = ((type: string, handler: never) => {
    attached.delete(handler);
    return removeEventListener.call(document, type, handler);
  }) as never;
  return {
    stop: () => {
      Object.assign(document, { addEventListener, removeEventListener });
      return [...attached.values()];
    },
  };
}

describe("PartyDashboardView fullscreen", () => {
  beforeEach(() => {
    store.frameless = false;
    fullscreenElement = null;
    requestFullscreen.mockClear();
    exitFullscreen.mockClear();
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => fullscreenElement,
    });
    document.documentElement.requestFullscreen = requestFullscreen;
    document.exitFullscreen = exitFullscreen;
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
  });

  it("drops the app chrome when the dashboard goes fullscreen", async () => {
    const view = await mountView();

    await enterFullscreen(view);

    expect(store.frameless).toBe(true);
    expect(requestFullscreen).toHaveBeenCalled();
    expect(view.find(EXIT_FULLSCREEN).exists()).toBe(true);
  });

  it("hands the chrome back when the dashboard is left while fullscreen", async () => {
    // browser back skips the minimize button, so the view has to undo its own
    // fullscreen on the way out or the next route has no navigation at all
    const view = await mountView();
    await enterFullscreen(view);

    view.unmount();
    wrapper = undefined;

    expect(store.frameless).toBe(false);
    expect(exitFullscreen).toHaveBeenCalled();
  });

  it("leaves a frameless session it did not start alone", async () => {
    // a dashboard viewer login and a ?frameless deep link are both meant to
    // stay frameless for the whole session
    store.frameless = true;
    const view = await mountView();

    // what makes the flag enough to tell the two apart: the control that would
    // claim ownership is not on screen while the session is already frameless
    expect(view.find(ENTER_FULLSCREEN).exists()).toBe(false);

    view.unmount();
    wrapper = undefined;

    expect(store.frameless).toBe(true);
    expect(exitFullscreen).not.toHaveBeenCalled();
  });

  it("leaves fullscreen once for the minimize button", async () => {
    const view = await mountView();
    await enterFullscreen(view);

    await view.get(EXIT_FULLSCREEN).trigger("click");
    expect(store.frameless).toBe(false);

    view.unmount();
    wrapper = undefined;

    expect(exitFullscreen).toHaveBeenCalledTimes(1);
  });

  it("stays out of the way once the browser has left fullscreen", async () => {
    const view = await mountView();
    await enterFullscreen(view);

    // Escape, which the browser reports as a fullscreen change
    fullscreenElement = null;
    document.dispatchEvent(new Event("fullscreenchange"));
    expect(store.frameless).toBe(false);

    view.unmount();
    wrapper = undefined;

    expect(store.frameless).toBe(false);
    expect(exitFullscreen).not.toHaveBeenCalled();
  });

  it("keeps a frameless session started after the browser left fullscreen", async () => {
    const view = await mountView();
    await enterFullscreen(view);

    fullscreenElement = null;
    document.dispatchEvent(new Event("fullscreenchange"));
    // the router guard re-frames a dashboard viewer on its next navigation
    store.frameless = true;

    view.unmount();
    wrapper = undefined;

    expect(store.frameless).toBe(true);
  });
});

describe("PartyDashboardView event subscriptions", () => {
  beforeEach(() => {
    events.listeners.length = 0;
    // the last fullscreen test deliberately leaves this set
    store.frameless = false;
    store.activePlayerQueue = { queue_id: "q1" } as never;
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
    store.activePlayerQueue = undefined;
  });

  it("stops listening once the dashboard is closed", async () => {
    const view = await mountView();
    // the subscriptions are set up after several awaits, so pin that they ran
    // at all before reading anything into them being gone
    expect(events.listeners.length).toBeGreaterThan(0);

    view.unmount();
    wrapper = undefined;

    expect(events.listeners).toHaveLength(0);
  });

  it("leaves the queue alone for events that arrive after it closed", async () => {
    api.queues.other = {
      queue_id: "other",
      state: PlaybackState.PLAYING,
    } as never;
    const view = await mountView();

    view.unmount();
    wrapper = undefined;
    vi.mocked(api.getPlayerQueueItems).mockClear();
    vi.mocked(api.sendCommand).mockClear();
    // one event per subscription, including the queue that is not the active
    // one, which is what the fourth subscription watches for
    events.emit(EventType.QUEUE_ITEMS_UPDATED, { object_id: "q1" });
    events.emit(EventType.QUEUE_UPDATED, { object_id: "q1" });
    events.emit(EventType.QUEUE_UPDATED, { object_id: "other" });
    events.emit(EventType.PROVIDERS_UPDATED, {});
    await flushPromises();

    expect(api.getPlayerQueueItems).not.toHaveBeenCalled();
    expect(api.sendCommand).not.toHaveBeenCalled();
  });

  it("never starts listening when closed while still loading", async () => {
    // leaving before the config round-trips resolve runs the unmount hook
    // first, so anything subscribing afterwards would never be cleaned up
    const view = mountViewRaw();

    view.unmount();
    wrapper = undefined;
    await flushPromises();

    expect(events.listeners).toHaveLength(0);
  });

  it("drops its visibility listener when closed while still loading", async () => {
    const live = trackDocumentListeners();
    const view = mountViewRaw();

    view.unmount();
    wrapper = undefined;
    await flushPromises();
    const remaining = live.stop();

    expect(remaining).not.toContain("visibilitychange");
  });
});

describe("PartyDashboardView opened while the party plugin still loads", () => {
  const queueAt = (current_index: number) =>
    ({ queue_id: "q1", current_index }) as never;
  let pluginLoaded: boolean;

  beforeEach(() => {
    events.listeners.length = 0;
    store.frameless = false;
    store.activePlayerId = undefined;
    store.activePlayerQueue = undefined;
    pluginLoaded = false;
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(api.sendCommand).mockImplementation((async (command: string) => {
      if (!pluginLoaded) throw new Error(`Invalid command: ${command}`);
      return "party_player_1";
    }) as never);
    vi.mocked(api.getPlayerQueueItems).mockClear();
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
    store.activePlayerId = undefined;
    store.activePlayerQueue = undefined;
    vi.mocked(console.error).mockRestore();
    vi.mocked(api.sendCommand).mockReset();
    vi.mocked(api.sendCommand).mockResolvedValue(null as never);
  });

  it("picks up the party player once the plugin has loaded", async () => {
    await mountView();
    expect(store.activePlayerId).toBeUndefined();

    pluginLoaded = true;
    events.emit(EventType.PROVIDERS_UPDATED, {});
    await flushPromises();

    expect(store.activePlayerId).toBe("party_player_1");
  });

  it("keeps following the queue after the failed lookup", async () => {
    store.activePlayerQueue = queueAt(10);
    await mountView();

    store.activePlayerQueue = queueAt(20);
    events.emit(EventType.QUEUE_UPDATED, { object_id: "q1" });
    await flushPromises();

    expect(api.getPlayerQueueItems).toHaveBeenLastCalledWith("q1", 6, 18);
  });
});

describe("PartyDashboardView screen wake lock", () => {
  let wakeLock: ReturnType<typeof fakeWakeLock>;

  beforeEach(() => {
    store.frameless = false;
    wakeLock = fakeWakeLock();
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
    wakeLock.restore();
  });

  it("lets the screen sleep again once the dashboard is closed", async () => {
    const view = mountViewRaw();
    const sentinel = wakeLock.settle();
    await flushPromises();
    expect(wakeLock.request).toHaveBeenCalledTimes(1);

    view.unmount();
    wrapper = undefined;
    await flushPromises();

    expect(sentinel.released).toBe(true);
    // releasing fires the sentinel's own release event, whose handler would
    // otherwise take the still-visible page as a cue to acquire a new one
    expect(wakeLock.request).toHaveBeenCalledTimes(1);
  });

  it("releases a wake lock that only arrives after it closed", async () => {
    const view = mountViewRaw();

    view.unmount();
    wrapper = undefined;
    const sentinel = wakeLock.settle();
    await flushPromises();

    expect(sentinel.released).toBe(true);
  });

  it("re-acquires when the screen is released while still open", async () => {
    // the handler exists because the system can drop the lock on its own, so
    // pin that the guard above did not cost the view that behaviour
    const view = mountViewRaw();
    const sentinel = wakeLock.settle();
    await flushPromises();

    sentinel.release();
    await flushPromises();

    expect(wakeLock.request).toHaveBeenCalledTimes(2);
    view.unmount();
    wrapper = undefined;
  });
});

describe("PartyDashboardView active player", () => {
  beforeEach(() => {
    store.frameless = false;
    store.activePlayerId = "the_users_own_pick";
    vi.mocked(api.sendCommand).mockResolvedValue("party_player_1" as never);
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
    store.activePlayerId = undefined;
    vi.mocked(api.sendCommand).mockResolvedValue(null as never);
  });

  it("takes over the active player while open", async () => {
    await mountView();

    expect(store.activePlayerId).toBe("party_player_1");
  });

  it("leaves the active player alone when closed mid-request", async () => {
    const view = mountViewRaw();

    view.unmount();
    wrapper = undefined;
    await flushPromises();

    expect(store.activePlayerId).toBe("the_users_own_pick");
  });
});

describe("PartyDashboardView background artwork", () => {
  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
    store.curQueueItem = undefined;
  });

  it("blurs a radio stream's live artwork, not the station logo", async () => {
    // the station's own logo sits on the queue item, while the artwork for the
    // track actually on air arrives as live stream metadata
    store.curQueueItem = {
      queue_item_id: "item_1",
      image: {
        type: ImageType.THUMB,
        path: "https://station.example/logo.png",
        provider: "builtin",
        remotely_accessible: true,
        proxy_id: "abc123",
      },
      media_item: { name: "The Station", metadata: { images: [] } },
      streamdetails: {
        stream_metadata: { image_url: "https://stream.example/cover.jpg" },
      },
    } as never;

    const view = await mountView();

    expect(view.get(".background-image").attributes("style")).toContain(
      "https://stream.example/cover.jpg",
    );
  });
});

describe("PartyDashboardView party settings", () => {
  const GUEST_ACCESS = '[data-testid="badge"]';
  const PARTY_SETTINGS = '[aria-label="tooltip.party_settings"]';
  const guestAccessDialogOpen = (view: VueWrapper) =>
    view.getComponent(AlertDialog).props("open");

  beforeEach(() => {
    store.frameless = false;
    api.providers = {
      "party--1": { domain: "party", instance_id: "party--1" },
    } as unknown as typeof api.providers;
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
    api.providers = {};
  });

  it("lets an admin switch guest access and open the party settings", async () => {
    hasScope.mockImplementation(scopeChecker(BUILTIN_ROLE_SCOPES.admin));
    const view = await mountView();

    const badge = view.get(GUEST_ACCESS);
    expect(badge.classes()).toContain("cursor-pointer");
    await badge.trigger("click");

    expect(guestAccessDialogOpen(view)).toBe(true);
    expect(view.find(PARTY_SETTINGS).exists()).toBe(true);
  });

  it.each([
    ["a member", BUILTIN_ROLE_SCOPES.user],
    ["a guest", BUILTIN_ROLE_SCOPES.guest],
  ])("only shows %s whether guest access is on", async (_role, scopes) => {
    hasScope.mockImplementation(scopeChecker(scopes));
    const view = await mountView();

    const badge = view.get(GUEST_ACCESS);
    expect(badge.text()).toBe("providers.party.guest_access_enabled");
    expect(badge.classes()).not.toContain("cursor-pointer");
    await badge.trigger("click");

    expect(guestAccessDialogOpen(view)).toBe(false);
    expect(view.find(PARTY_SETTINGS).exists()).toBe(false);
  });
});

describe("PartyDashboardView karaoke lyrics", () => {
  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
    partyConfig.current = null;
  });

  it("holds the lyrics back by the configured delay", async () => {
    partyConfig.current = {
      karaoke_mode: true,
      highlight_ahead: true,
      lyrics_delay: 350,
    };

    const view = await mountView();

    // LyricsViewer's offset moves the lyrics forward, so a delay is negative
    expect(view.getComponent(LyricsViewer).props("offset")).toBe(-0.35);
  });

  it("leaves the lyrics on time without a delay", async () => {
    partyConfig.current = { karaoke_mode: true, highlight_ahead: true };

    const view = await mountView();

    expect(view.getComponent(LyricsViewer).props("offset")).toBe(0);
  });

  it.each([
    [true, true],
    [false, false],
    [undefined, true],
  ])(
    "with word_highlight %s sets word highlighting to %s",
    async (setting, expected) => {
      partyConfig.current = {
        karaoke_mode: true,
        highlight_ahead: true,
        word_highlight: setting,
      };

      const view = await mountView();

      expect(view.getComponent(LyricsViewer).props("wordHighlight")).toBe(
        expected,
      );
    },
  );
});

describe("PartyDashboardView anti burn-in", () => {
  const TEN_MINUTES_MS = 10 * 60 * 1000;
  const START_MS = 1_000_000;
  const song = (id: string) => ({ queue_item_id: id }) as QueueItem;
  const isSwapped = (view: VueWrapper) =>
    view.get(".karaoke-qr").attributes("style")?.includes("right: 2vw") ??
    false;

  let now: ReturnType<typeof vi.spyOn>;

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
    partyConfig.current = null;
    store.curQueueItem = undefined;
    now.mockRestore();
  });

  const mountBurnInView = async () => {
    now = vi.spyOn(Date, "now").mockReturnValue(START_MS);
    store.curQueueItem = song("first");
    partyConfig.current = { karaoke_mode: true, anti_burn_in: true };
    return mountView();
  };

  const changeSong = async (id: string, atMs: number) => {
    now.mockReturnValue(START_MS + atMs);
    store.curQueueItem = song(id);
    await flushPromises();
  };

  it("stays put during a song however long it runs", async () => {
    const view = await mountBurnInView();

    now.mockReturnValue(START_MS + TEN_MINUTES_MS * 3);
    await flushPromises();

    expect(isSwapped(view)).toBe(false);
  });

  it("does not swap on a song change inside ten minutes", async () => {
    const view = await mountBurnInView();

    await changeSong("second", TEN_MINUTES_MS - 1);

    expect(isSwapped(view)).toBe(false);
  });

  it("swaps at the first song change after ten minutes", async () => {
    const view = await mountBurnInView();

    await changeSong("second", TEN_MINUTES_MS);
    expect(isSwapped(view)).toBe(true);

    await changeSong("third", TEN_MINUTES_MS + 1);
    expect(isSwapped(view)).toBe(true);
  });

  it("moves the party name to the other side with the swap", async () => {
    const view = await mountBurnInView();
    const topbar = view.get('[data-testid="party-topbar"]');
    expect(topbar.classes()).not.toContain("flex-row-reverse");

    await changeSong("second", TEN_MINUTES_MS);
    expect(topbar.classes()).toContain("flex-row-reverse");
  });

  it.each([
    [false, ENTER_FULLSCREEN],
    [true, EXIT_FULLSCREEN],
  ])(
    "hides the fullscreen button (frameless: %s)",
    async (frameless, button) => {
      store.frameless = frameless;
      const view = await mountBurnInView();

      expect(view.find(button).exists()).toBe(false);
      store.frameless = false;
    },
  );
});
