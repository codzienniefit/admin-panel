import { z } from "zod";
import { optionalText } from "./common";
import { UNSAVED_ETAG } from "./planning";

// The horizontal rows of the app's plans screen ("Dla początkujących",
// "Siła i sylwetka"…), as set in the panel: one document with the whole
// ordered list. The backend's `manageWorkoutPlanSections`
// (WorkoutPlanSectionsAdminDto).
//
// They are the only rows the app shows. A save reaches everyone within a few
// minutes: the backend and the CDN remember the list for a moment.

export const planSectionSchema = z.looseObject({
	/** Made by the panel when the row is added; never changes. */
	id: z.string(),
	title: z.string(),
	subtitle: optionalText,
	/** Ids of challenges that are plans, in the order the row shows them. */
	planIds: z.array(z.string()),
});
export type PlanSection = z.infer<typeof planSectionSchema>;

export const PLAN_SECTIONS_ID = "planSections";

export const planSectionsSchema = z.looseObject({
	id: z.string().default(PLAN_SECTIONS_ID),
	/** UNSAVED_ETAG until the list is saved for the first time. */
	etag: z.string(),
	updatedAtUtc: optionalText,
	/** In the order the app shows them. */
	sections: z.array(planSectionSchema),
});
export type PlanSections = z.infer<typeof planSectionsSchema>;

/** What there is before anything was saved. */
export const blankPlanSections = (): PlanSections => ({
	id: PLAN_SECTIONS_ID,
	etag: UNSAVED_ETAG,
	updatedAtUtc: null,
	sections: [],
});
