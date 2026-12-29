import { z } from "zod";
import type { Capabilities } from "@/data/api/capabilities";
import { assertWritable } from "@/data/api/capabilities";
import type { ApiClient } from "@/data/api/types";
import { UNSAVED_ETAG } from "@/data/schemas/planning";
import {
	PLAN_SECTIONS_ID,
	type PlanSections,
	planSectionsSchema,
} from "@/data/schemas/planSections";
import { conform, withCurrent } from "./shared";
import type { Transport } from "./transport";

// The rows of the app's plans screen: `panel/manageWorkoutPlanSections` of
// the backend (src/handlers/admin/manageWorkoutPlanSectionsHandler.ts; rules
// in src/modules/services/helpers/workoutPlanSectionsRules.ts). One document:
// a save replaces the whole list. Before the first save there is no version,
// and the save says so with `etag: null`.

const PATH = ["manageWorkoutPlanSections"];
const WHAT = "Sekcje planów";

export const wirePlanSectionsSchema = z.looseObject({
	etag: z.string().nullish(),
});

export function toPlanSections(raw: unknown): PlanSections {
	const wire = conform(wirePlanSectionsSchema, raw, WHAT);
	return conform(
		planSectionsSchema,
		{ ...wire, id: PLAN_SECTIONS_ID, etag: wire.etag || UNSAVED_ETAG },
		WHAT,
	);
}

/**
 * The request body: the list and nothing the server sets. The version goes
 * in the header, except "nothing was saved yet", which has to be said.
 */
export function fromPlanSections(
	document: PlanSections,
	etag: string,
): Record<string, unknown> {
	const body: Record<string, unknown> = { sections: document.sections };
	if (etag === UNSAVED_ETAG) body.etag = null;
	return body;
}

export function planSectionsArea(
	transport: Transport,
	capabilities: Capabilities,
): ApiClient["planSections"] {
	const get = async () =>
		toPlanSections(await transport.request({ path: PATH, what: WHAT }));

	return {
		get,
		async save(document, options) {
			// Shared by every user of the app: there is no test version of them.
			assertWritable(capabilities, "planSections", null);
			return withCurrent(
				async () =>
					toPlanSections(
						await transport.request({
							method: "POST",
							path: PATH,
							body: fromPlanSections(document, options.etag),
							headers:
								options.etag === UNSAVED_ETAG
									? {}
									: { "if-match": options.etag },
							what: "Zapis sekcji planów",
						}),
					),
				toPlanSections,
				get,
			);
		},
	};
}
