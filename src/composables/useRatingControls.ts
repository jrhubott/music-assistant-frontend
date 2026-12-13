import { useUserPreferences } from "@/composables/userPreferences";
import {
  DEFAULT_RATING_CONTROLS,
  DEFAULT_SKIP_ON_DISLIKE,
  RATING_CONTROLS_PREFERENCE,
  RatingControls,
  SKIP_ON_DISLIKE_PREFERENCE,
} from "@/helpers/rating_controls";
import { computed } from "vue";

/**
 * Whether the players show a thumbs up and a thumbs down rather than the heart
 * menu, and whether their thumbs down skips the song, by the signed-in user's
 * choice or the default.
 */
export function useRatingControls() {
  const { getPreference } = useUserPreferences();
  // a choice cleared in the settings form is stored as null
  const ratingControls = getPreference<string | null>(
    RATING_CONTROLS_PREFERENCE,
  );
  const showThumbs = computed(
    () =>
      (ratingControls.value ?? DEFAULT_RATING_CONTROLS) ===
      RatingControls.THUMBS,
  );
  const skipPreference = getPreference<boolean | null>(
    SKIP_ON_DISLIKE_PREFERENCE,
  );
  const skipOnDislike = computed(
    () => skipPreference.value ?? DEFAULT_SKIP_ON_DISLIKE,
  );
  return { showThumbs, skipOnDislike };
}
