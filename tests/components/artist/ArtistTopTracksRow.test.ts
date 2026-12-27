/**
 * A top track the server knows only by an external id has no provider
 * mappings yet: it keeps its play button, since the server looks it up when it
 * is played, and is muted like a discography release until a music service is
 * known to have it.
 */
import ArtistTopTracksRow from "@/components/artist/ArtistTopTracksRow.vue";
import { api } from "@/plugins/api";
import type { Track } from "@/plugins/api/interfaces";
import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { artist } from "../../fixtures/artist";
import { providerInstance } from "../../fixtures/providerInstance";
import { providerMapping } from "../../fixtures/providerMapping";
import { track } from "../../fixtures/track";

// the queue buttons are off here; their own tests cover them
vi.mock("@/composables/useQueueActions", async () => {
  const { ref } = await import("vue");
  return { showQueueButtons: ref(false), queueMedia: vi.fn() };
});

vi.mock("@/plugins/api", () => {
  const api = { providers: {} };
  return { api, default: api };
});

vi.mock("@/plugins/store", () => ({ store: {} }));

vi.mock("@/helpers/media_item_actions", () => ({
  handleMediaItemClick: vi.fn(),
  handleMenuBtnClick: vi.fn(),
  handlePlayBtnClick: vi.fn(),
}));

vi.mock("@/plugins/breakpoint", () => ({ isPhoneSizedScreen: () => false }));

vi.mock("@/plugins/i18n", () => ({ $t: (key: string) => key }));

const { mockShowPlayMenu } = vi.hoisted(() => ({ mockShowPlayMenu: vi.fn() }));
vi.mock("@/layouts/default/ItemContextMenu.vue", () => ({
  showPlayMenuForMediaItem: mockShowPlayMenu,
}));

const topTrack = track({
  item_id: "musicbrainz_recordingid:rec-1",
  provider: "external",
  provider_mappings: [],
  name: "Hallelujah",
});
// a track whose music service is gone
const unavailableTrack = track({ item_id: "2", provider: "spotify" });

function mountRow(tracks: Track[], ranked = false) {
  return mount(ArtistTopTracksRow, {
    props: { artist: artist(), tracks, ranked },
    global: {
      directives: { hold: () => undefined },
      mocks: { $t: (key: string) => key },
      stubs: {
        RouterLink: true,
        DetailSectionTitle: true,
        MediaItemThumb: {
          name: "MediaItemThumb",
          props: ["item"],
          template: "<img />",
        },
        RowPlayButton: {
          name: "RowPlayButton",
          props: ["label"],
          template: "<button />",
        },
      },
    },
  });
}

describe("ArtistTopTracksRow for a track that is not in the library", () => {
  afterEach(() => {
    delete api.providers["test_provider--1"];
  });

  it("offers its play button", () => {
    const wrapper = mountRow([topTrack, unavailableTrack]);
    const labels = wrapper
      .findAllComponents({ name: "RowPlayButton" })
      .map((button) => button.props("label"));

    expect(labels).toContain("play Hallelujah");
    expect(labels).not.toContain("play Track");
  });

  it("mutes its artwork", () => {
    const wrapper = mountRow([topTrack, unavailableTrack]);
    const [externalThumb, otherThumb] = wrapper.findAllComponents({
      name: "MediaItemThumb",
    });

    expect(externalThumb.classes()).toEqual(
      expect.arrayContaining(["opacity-55", "grayscale"]),
    );
    expect(otherThumb.classes()).not.toContain("grayscale");
  });

  it("shows its artwork in colour once a music service is known to have it", () => {
    api.providers["test_provider--1"] = providerInstance();
    const wrapper = mountRow([
      { ...topTrack, provider_mappings: [providerMapping()] },
    ]);

    expect(
      wrapper.getComponent({ name: "MediaItemThumb" }).classes(),
    ).not.toContain("grayscale");
  });
});

describe("ArtistTopTracksRow queue button", () => {
  const playable = (itemId: string) =>
    track({ item_id: itemId, provider: "external", provider_mappings: [] });

  it("opens the play menu for every playable top track, in rank order", async () => {
    // more than the row shows, so the button covers tracks out of sight
    const ranked = Array.from({ length: 12 }, (_, i) => playable(`rec-${i}`));
    const wrapper = mountRow([...ranked, unavailableTrack], true);

    await wrapper
      .getComponent({ name: "ArtistTopTracksQueueButton" })
      .trigger("click");

    const [queued] = mockShowPlayMenu.mock.lastCall!;
    expect((queued as Track[]).map((t) => t.item_id)).toEqual(
      ranked.map((t) => t.item_id),
    );
  });

  it("is hidden when the row shows the newest-tracks fallback", () => {
    const wrapper = mountRow([playable("rec-1")], false);

    expect(
      wrapper.findComponent({ name: "ArtistTopTracksQueueButton" }).exists(),
    ).toBe(false);
  });

  it("is hidden when no top track can be played", () => {
    const wrapper = mountRow([unavailableTrack], true);

    expect(
      wrapper.findComponent({ name: "ArtistTopTracksQueueButton" }).exists(),
    ).toBe(false);
  });
});
