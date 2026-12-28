// "Dopasowane do potrzeb": what a workout suits ("Bez skakania", "Bezpieczne w
// ciąży"), as opposed to what kind of workout it is.
//
// There is no field of its own. A special need is one more id in a workout's
// `trainingTypeIds`; the backend works out from that list what the app gets
// and keeps these ids off the workout's card. Which ids form the group comes
// from `specialNeeds` of `GET workoutsConfig?supportsSpecialNeeds=true`, so a
// third one needs no change here. Contract: the backend's
// docs/workout-special-needs-and-favorite-plans-mobile.md, "3. For the panel".

/** The ids of the "Dopasowane do potrzeb" group; empty on a backend without it. */
export function specialNeedIdsOf(config: {
	specialNeeds?: ReadonlyArray<{ id: string }> | null;
}): ReadonlySet<string> {
	return new Set((config.specialNeeds ?? []).map((need) => need.id));
}

/** A workout's training type ids, split into the form's two groups, in order. */
export function splitTrainingTypes(
	trainingTypeIds: readonly string[],
	specialNeedIds: ReadonlySet<string>,
): { types: string[]; needs: string[] } {
	return {
		types: trainingTypeIds.filter((id) => !specialNeedIds.has(id)),
		needs: trainingTypeIds.filter((id) => specialNeedIds.has(id)),
	};
}

/**
 * The whole `trainingTypeIds` once one group is picked anew. The other
 * group's ids stay where they are, and ids still picked keep their place, so
 * a list nobody really changed is not sent as a change.
 */
export function replaceGroup(
	trainingTypeIds: readonly string[],
	inGroup: (id: string) => boolean,
	picked: readonly string[],
): string[] {
	const kept = trainingTypeIds.filter(
		(id) => !inGroup(id) || picked.includes(id),
	);
	const added = picked.filter((id) => !trainingTypeIds.includes(id));
	return [...kept, ...added];
}
