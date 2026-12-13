import { useUserPreferences } from "@/composables/userPreferences";
import {
  RATING_CONTROLS_PREFERENCE,
  RatingControls,
} from "@/helpers/rating_controls";
import { computed } from "vue";

/**
 * Whether the signed-in user chose a thumbs up and a thumbs down over the
 * heart menu in the players.
 */
export function useRatingControls() {
  const { getPreference } = useUserPreferences();
  const ratingControls = getPreference<string>(
    RATING_CONTROLS_PREFERENCE,
    RatingControls.HEART_MENU,
  );
  const showThumbs = computed(
    () => ratingControls.value === RatingControls.THUMBS,
  );
  return { showThumbs };
}
