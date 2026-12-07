import { getRouteApi } from "@tanstack/react-router";
import type { PanelConfig } from "@/data/config";

const appRoute = getRouteApi("/_app");

/** The backend configuration; available on every screen behind sign-in. */
export function useConfig(): PanelConfig {
	return appRoute.useLoaderData();
}

/** The names of these ids in a list of options; an unknown id shows as itself. */
export function optionTitles(
	options: ReadonlyArray<{ id: string; title: string }>,
	ids: readonly string[],
): string[] {
	const titles = new Map(options.map((option) => [option.id, option.title]));
	return ids.map((id) => titles.get(id) ?? id);
}

/** The ids of the training types that exist, as the rule functions take them. */
export function trainingTypeIdsOf(config: {
	trainingTypes: ReadonlyArray<{ id: string }>;
}): ReadonlySet<string> {
	return new Set(config.trainingTypes.map((type) => type.id));
}
