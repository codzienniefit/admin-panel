import { badgesCollection } from "@/data/collections/badges";
import {
	challengesCollection,
	challengeTarget,
} from "@/data/collections/challenges";
import { planningCollection } from "@/data/collections/planning";
import { plannerSettingsCollection } from "@/data/collections/settings";
import { workoutsCollection } from "@/data/collections/workouts";
import type { ChallengeContext } from "@/domain/challengeRules";
import { useConfig } from "@/features/config/useConfig";
import { useLoadFailed } from "@/features/loading/useLoadFailed";
import { useRows } from "@/features/loading/useRows";

/**
 * Everything the challenge rules need to know about the rest of the data:
 * which workouts and badges exist, which challenges, which one is promoted.
 */
export function useChallengeRules(ownId?: string) {
	const config = useConfig();
	const { data: workouts, isLoading: loadingWorkouts } =
		useRows(workoutsCollection);
	const { data: badges, isLoading: loadingBadges } = useRows(badgesCollection);
	const { data: challenges, isLoading: loadingChallenges } =
		useRows(challengesCollection);

	const failed = useLoadFailed(
		"Nie udało się wczytać wyzwań, treningów i planowania",
		challengesCollection,
		workoutsCollection,
		badgesCollection,
		// The screens that check a challenge also read or write these two.
		planningCollection,
		plannerSettingsCollection,
	);

	const context: ChallengeContext = {
		workoutStatus: new Map((workouts ?? []).map((w) => [w.id, w.status])),
		badgeIds: new Set(
			(badges ?? []).filter((b) => b.type === "normal").map((b) => b.id),
		),
		challengeIds: new Set((challenges ?? []).map((c) => c.id)),
		ownId,
		promotedChallengeId: config.internal.promotedChallengeId,
		// As the server has them: not edits held after a failed save, which
		// would make a changed subtitle look unchanged.
		storedSubtitles: new Map(
			(challenges ?? []).map((c) => [
				c.id,
				(challengeTarget.saved(c.id) ?? c).subtitle,
			]),
		),
	};

	return {
		config: config.workouts,
		context,
		badges: (badges ?? []).filter((b) => b.type === "normal" && !b.isHidden),
		challenges: challenges ?? [],
		/** Says that one of the lists could not be loaded. */
		failed,
		/**
		 * False until the lists the rules depend on have arrived. Checking a
		 * challenge before that would call every workout in it unknown, so a
		 * screen must not validate or save while this is false.
		 */
		ready: !loadingWorkouts && !loadingBadges && !loadingChallenges,
	};
}
