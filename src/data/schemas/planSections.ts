import { z } from "zod";
import { optionalText } from "./common";
import { UNSAVED_ETAG } from "./planning";

// The horizontal rows of the app's plans screen ("Dla początkujących",
// "Siła i sylwetka"…), as set in the panel: one document with the whole
// ordered list. The backend's `manageWorkoutPlanSections`
// (WorkoutPlanSectionsAdminDto).
//
// The app is given these rows only once the backend is switched over to
// them; until then it shows the ones written in the backend's code, which
// are never in this document (`source` says which it is).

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
	/** Which rows the app is given now: the backend code's, or these. */
	source: z.enum(["code", "panel"]).catch("code"),
	/** In the order the app shows them. */
	sections: z.array(planSectionSchema),
});
export type PlanSections = z.infer<typeof planSectionsSchema>;
export type PlanSectionsSource = PlanSections["source"];

/** What there is before anything was saved. */
export const blankPlanSections = (): PlanSections => ({
	id: PLAN_SECTIONS_ID,
	etag: UNSAVED_ETAG,
	updatedAtUtc: null,
	source: "code",
	sections: [],
});
