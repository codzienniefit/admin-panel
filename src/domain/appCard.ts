// What the mobile app writes on a workout's card, worked out the way the app
// and the backend do it, so the panel's preview says the same.

/**
 * The line above the title: the backend's `getLevelLabel` for the first
 * level (backend src/common/helpers/levelHelpers.ts). Empty for a level it
 * does not know, as the backend sends it.
 */
export function appLevelLine(levelId: string | null | undefined): string {
	switch (levelId) {
		case "all":
			return "Różne poziomy";
		case "beginner":
			return "Dla początkujących";
		case "intermediate":
			return "Dla średniozaawansowanych";
		case "advanced":
			return "Dla zaawansowanych";
		case "pregnancy":
			return "Dla osób w ciąży";
		default:
			return "";
	}
}

/** The app shows minutes rounded, and no circle for a workout without a length. */
export const appMinutes = (durationMinutes: number): string | null =>
	durationMinutes > 0 ? String(Math.round(durationMinutes)) : null;

/**
 * The small tab above the card: "LIVE" for a live session, "PREMIERA" for a
 * premiere that has not happened yet (the app stops showing it after).
 */
export function appCardTab(
	workout: { liveAtUtc?: string | null; availableAtUtc?: string | null },
	now: Date = new Date(),
): "LIVE" | "PREMIERA" | null {
	if (workout.liveAtUtc) return "LIVE";
	if (workout.availableAtUtc && new Date(workout.availableAtUtc) > now) {
		return "PREMIERA";
	}
	return null;
}

/** The app's own link scheme (mobile RootNavigator `linking.prefixes`). */
export const APP_LINK_PREFIX = "codzienniefit://";

/** Opens the workout in the app: for a notification or a message. */
export const workoutDeepLink = (workoutId: string): string =>
	`${APP_LINK_PREFIX}workout/${encodeURIComponent(workoutId)}`;

/**
 * Opens the challenge in the app. A challenge with a start date opens on the
 * challenge screen (`challenge/:id`); every plan on the plan screen
 * (`plan/:id`), as the app's navigator has them.
 */
export const challengeDeepLink = (challenge: {
	id: string;
	liveAtUtc: string | null;
}): string =>
	`${APP_LINK_PREFIX}${challenge.liveAtUtc ? "challenge" : "plan"}/${encodeURIComponent(challenge.id)}`;
