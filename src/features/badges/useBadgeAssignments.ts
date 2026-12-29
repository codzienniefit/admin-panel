import { challengesCollection } from "@/data/collections/challenges";
import { workoutsCollection } from "@/data/collections/workouts";
import { assignmentsByBadge, type BadgeAssignment } from "@/domain/badgeRules";
import { useLoadFailed } from "@/features/loading/useLoadFailed";
import { useRows } from "@/features/loading/useRows";

const NONE: readonly BadgeAssignment[] = [];

/**
 * Which workouts and challenges award each badge. Nothing stores this: it is
 * worked out from the two collections, so it is right the moment either
 * changes.
 */
export function useBadgeAssignments() {
	const { data: workouts, isLoading: loadingWorkouts } =
		useRows(workoutsCollection);
	const { data: challenges, isLoading: loadingChallenges } =
		useRows(challengesCollection);
	const failed = useLoadFailed(
		"Nie udało się sprawdzić, gdzie są przypisane odznaki",
		workoutsCollection,
		challengesCollection,
	);
	const byBadge = assignmentsByBadge(workouts ?? [], challenges ?? []);
	return {
		/** Says that one of the lists could not be loaded. */
		failed,
		/** False until both lists have arrived; "unassigned" is not known yet. */
		ready: !loadingWorkouts && !loadingChallenges,
		of: (badgeId: string): readonly BadgeAssignment[] =>
			byBadge.get(badgeId) ?? NONE,
	};
}
