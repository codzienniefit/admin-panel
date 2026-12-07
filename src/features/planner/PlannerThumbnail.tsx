import type { Workout } from "@/data/schemas/workout";
import { ListThumbnail } from "@/features/media/ListThumbnail";

/**
 * A workout's picture on its card in the planner. Nothing at all for a
 * workout without a picture, so cards without one do not grow an empty box.
 */
export function plannerThumbnail(workout: Workout | undefined) {
	if (!workout?.imageRelativePath) return undefined;
	return <ListThumbnail path={workout.imageRelativePath} shape="planner" />;
}
