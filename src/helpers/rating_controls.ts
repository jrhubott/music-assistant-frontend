/** The user preference that picks how the players offer likes and dislikes. */
export const RATING_CONTROLS_PREFERENCE = "rating_controls";

/** How the players offer likes and dislikes. */
export enum RatingControls {
  /** One heart whose menu holds the like, the dislike and the playlist. */
  HEART_MENU = "heart_menu",
  /** A thumbs up and a thumbs down side by side. */
  THUMBS = "thumbs",
}

/** The user preference that has a thumbs down skip the song it dislikes. */
export const SKIP_ON_DISLIKE_PREFERENCE = "skip_on_dislike";

/** Whether a thumbs down skips the song for a user who has not chosen. */
export const DEFAULT_SKIP_ON_DISLIKE = true;

/** What the players offer to a user who has not chosen. */
export const DEFAULT_RATING_CONTROLS = RatingControls.THUMBS;

/**
 * The state a thumb press leads to: pressing the thumb that is already on
 * takes it off again.
 *
 * :param current: The state now: true is a like, false a dislike, null nothing.
 * :param pressed: true for the thumbs up, false for the thumbs down.
 */
export function nextRating(
  current: boolean | null,
  pressed: boolean,
): boolean | null {
  return current === pressed ? null : pressed;
}
