import { challengesCollection } from "@/data/collections/challenges";
import type { Challenge } from "@/data/schemas/challenge";
import { useRows } from "@/features/loading/useRows";

/**
 * One challenge from the collection. The tabs of a challenge render inside
 * ChallengeLayout, which only shows them once the challenge has loaded.
 */
export function useChallenge(challengeId: string): Challenge | undefined {
	const { data } = useRows(challengesCollection);
	return data?.find((challenge) => challenge.id === challengeId);
}
