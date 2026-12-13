import { useUserPreferences } from "@/composables/userPreferences";
import {
  DEFAULT_RATING_CONTROLS,
  RATING_CONTROLS_PREFERENCE,
  RatingControls,
} from "@/helpers/rating_controls";
import { computed } from "vue";

/**
 * Whether the players show a thumbs up and a thumbs down rather than the heart
 * menu, by the signed-in user's choice or the default.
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
  return { showThumbs };
}
