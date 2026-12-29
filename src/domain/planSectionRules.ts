import type { ApiIssue } from "@/data/api/errors";
import type { ContentStatus } from "@/data/schemas/common";
import type {
	PlanSection,
	PlanSectionsSource,
} from "@/data/schemas/planSections";

// What makes the list of plan sections acceptable, and what the app will
// show of it. One set of rules, used by the form and by the mock server; the
// backend holds the same ones, with the same paths
// (src/modules/services/helpers/workoutPlanSectionsRules.ts).

export const PLAN_SECTIONS_MAX = 30;
export const PLAN_SECTION_TITLE_MAX = 60;
export const PLAN_SECTION_SUBTITLE_MAX = 120;
export const PLAN_SECTION_PLANS_MAX = 50;
const SECTION_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** What the rules need to know about a challenge. */
export interface PlanInfo {
	id: string;
	title: string;
	status: ContentStatus;
	liveAtUtc: string | null;
}

/**
 * Whether a challenge can be added to a section: a plan (a live challenge is
 * never on the plans screen) that is not in the bin. A draft or a hidden
 * plan can be added ahead of its release; the app skips it until then.
 */
export const canBeInSection = (plan: PlanInfo): boolean =>
	!plan.liveAtUtc && plan.status !== "deleted";

const NOT_SHOWN_STATUS: Record<ContentStatus, string | null> = {
	published: null,
	draft: "szkic",
	hidden: "ukryty",
	deleted: "w koszu",
};

/**
 * Why the app leaves a plan out of its section; null when it shows it.
 * Undefined: the section names a plan that no longer exists.
 */
export function whyNotShown(plan: PlanInfo | undefined): string | null {
	if (!plan) return "nie ma już takiego planu";
	if (plan.liveAtUtc) return "wyzwanie z premierą";
	return NOT_SHOWN_STATUS[plan.status];
}

/** The plans of a section the app shows now, in order. */
export const shownPlans = (
	section: Pick<PlanSection, "planIds">,
	plans: ReadonlyMap<string, PlanInfo>,
): PlanInfo[] =>
	section.planIds.flatMap((id) => {
		const plan = plans.get(id);
		return plan && whyNotShown(plan) === null ? [plan] : [];
	});

export interface PlanSectionsContext {
	/** Every challenge, by id. */
	plans: ReadonlyMap<string, PlanInfo>;
	/** The sections as stored now; none before the first save. */
	stored: readonly PlanSection[];
	source: PlanSectionsSource;
}

/** Every problem with the list as it would be saved. Empty: it can be saved. */
export function planSectionsIssues(
	sections: readonly PlanSection[],
	{ plans, stored, source }: PlanSectionsContext,
): ApiIssue[] {
	const issues: ApiIssue[] = [];
	const add = (path: string, message: string) => issues.push({ path, message });

	if (sections.length > PLAN_SECTIONS_MAX) {
		add("sections", `Sekcji może być najwyżej ${PLAN_SECTIONS_MAX}`);
	}
	if (sections.length === 0 && source === "panel") {
		add(
			"sections",
			"Aplikacja pokazuje sekcje z panelu, więc musi zostać przynajmniej jedna",
		);
	}

	const ids = new Set<string>();
	sections.forEach((section, index) => {
		const here = `sections.${index}`;
		if (!SECTION_ID.test(section.id) || ids.has(section.id)) {
			add(
				`${here}.id`,
				"Sekcja ma nieprawidłowy identyfikator. Odśwież stronę i spróbuj ponownie",
			);
		}
		ids.add(section.id);

		if (!section.title.trim()) add(`${here}.title`, "Tytuł jest wymagany");
		else lineIssues(`${here}.title`, section.title, PLAN_SECTION_TITLE_MAX);
		if (section.subtitle !== null) {
			if (!section.subtitle.trim()) {
				add(`${here}.subtitle`, "Podtytuł nie może być pustym tekstem");
			} else {
				lineIssues(
					`${here}.subtitle`,
					section.subtitle,
					PLAN_SECTION_SUBTITLE_MAX,
				);
			}
		}

		if (section.planIds.length === 0) {
			add(`${here}.planIds`, "Wybierz przynajmniej jeden plan");
		} else if (section.planIds.length > PLAN_SECTION_PLANS_MAX) {
			add(
				`${here}.planIds`,
				`Sekcja może mieć najwyżej ${PLAN_SECTION_PLANS_MAX} planów`,
			);
		}
		// A plan the section already has stays, whatever became of it.
		const kept = stored.find((item) => item.id === section.id)?.planIds ?? [];
		const seen = new Set<string>();
		section.planIds.forEach((id, at) => {
			const path = `${here}.planIds.${at}`;
			const plan = plans.get(id);
			const name = plan ? `„${plan.title}”` : id;
			if (seen.has(id)) {
				add(path, `Plan ${name} jest na liście dwa razy`);
			} else if (!kept.includes(id)) {
				if (!plan) add(path, `Plan ${name} nie istnieje`);
				else if (plan.status === "deleted") {
					add(path, `Plan ${name} jest w koszu`);
				} else if (plan.liveAtUtc) {
					add(
						path,
						`${name} to wyzwanie z datą premiery, a sekcje pokazują tylko plany`,
					);
				}
			}
			seen.add(id);
		});
	});
	return issues;

	function lineIssues(path: string, text: string, max: number) {
		if (text !== text.trim()) {
			add(path, "Tekst nie może zaczynać się ani kończyć spacją");
		} else if (text.length > max) {
			add(path, `Najwyżej ${max} znaków (jest ${text.length})`);
		} else if ([...text].some((character) => isBreak(character))) {
			add(path, "To musi być jedna linia tekstu");
		}
	}
}

/** A line break, a tab or a control character. */
const isBreak = (character: string): boolean => {
	const code = character.codePointAt(0) ?? 0;
	return (
		code <= 0x1f ||
		(code >= 0x7f && code <= 0x9f) ||
		code === 0x2028 ||
		code === 0x2029
	);
};

/** The problems of one section, with paths inside it, and all the others. */
export function issuesOfSection(
	issues: readonly ApiIssue[],
	index: number,
): ApiIssue[] {
	const prefix = `sections.${index}.`;
	return issues.map((issue) =>
		issue.path.startsWith(prefix)
			? { ...issue, path: issue.path.slice(prefix.length) }
			: issue,
	);
}

/** A place in the document ("sections[s-1].title"), in words. */
export function describeSectionChange(
	location: string,
	sections: readonly PlanSection[],
): string {
	const match = /^sections\[(.+)\]\.(\w+)$/.exec(location);
	if (!match) return "lista sekcji i ich kolejność";
	const [, id, field] = match;
	const title = sections.find((section) => section.id === id)?.title;
	const what =
		field === "title"
			? "tytuł"
			: field === "subtitle"
				? "podtytuł"
				: field === "planIds"
					? "plany"
					: "inne dane";
	return title ? `${what} sekcji „${title}”` : `${what} sekcji`;
}
