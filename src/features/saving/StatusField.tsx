import type { ContentStatus } from "@/data/schemas/common";
import {
	restoreStatusFor,
	type StatusNoun,
	statusMoveProblem,
	wasShown,
} from "@/domain/statusRules";
import { type ConfirmOptions, confirm } from "@/ui/confirm";
import { STATUS_META } from "@/ui/enums";
import { Field } from "@/ui/Field";
import { Select, type SelectOption } from "@/ui/Select";

// The status of a workout or a challenge, picked in its form like any other
// field and saved with the rest by "Zapisz zmiany". It replaces separate
// "Opublikuj" / "Ukryj" / "Usuń" buttons, of which nobody could tell whether
// they also saved what had been typed.

interface Stored {
	status: ContentStatus;
	wasPublic?: boolean;
}

const ORDER: readonly ContentStatus[] = [
	"draft",
	"published",
	"hidden",
	"deleted",
];

const LABEL: Record<ContentStatus, string> = {
	draft: STATUS_META.draft.label,
	published: STATUS_META.published.label,
	hidden: STATUS_META.hidden.label,
	deleted: "W koszu",
};

/** What each status means for people in the app. */
const MEANING: Record<StatusNoun, Record<ContentStatus, string>> = {
	workout: {
		draft: "Niewidoczny w aplikacji. Można go dowolnie zmieniać.",
		published: "Widoczny w aplikacji, zgodnie z ustawionymi datami.",
		hidden: "Osoby, które go mają, nadal go widzą. Nowe osoby go nie znajdą.",
		deleted: "Znika z aplikacji. Można go potem przywrócić.",
	},
	challenge: {
		draft: "Niewidoczne w aplikacji. Można je dowolnie zmieniać.",
		published: "Widoczne w aplikacji, zgodnie z ustawionymi datami.",
		hidden:
			"Osoby, które je zaczęły, mogą je dokończyć. Nowe osoby już go nie zobaczą na liście.",
		deleted:
			"Znika z aplikacji. Osoby, które je zaczęły, zachowają je w historii. Można je potem przywrócić.",
	},
};

/** Why `target` cannot be picked, in a few words for the list; null when it can. */
function shortReason(
	stored: Stored | undefined,
	target: ContentStatus,
	noun: StatusNoun,
): string | null {
	if (!stored) {
		// Something new starts as a draft or goes straight out.
		return target === "draft" || target === "published"
			? null
			: "dopiero po utworzeniu";
	}
	if (!statusMoveProblem(stored, target, noun)) return null;
	if (stored.status === "deleted") {
		return target === "draft" && wasShown(stored)
			? "było już w aplikacji"
			: `najpierw przywróć jako „${LABEL[restoreStatusFor(stored)]}”`;
	}
	return "było już w aplikacji";
}

export function statusOptions(
	stored: Stored | undefined,
	noun: StatusNoun,
	/** Statuses refused for a reason of the caller's, e.g. still in use. */
	blocked: Partial<Record<ContentStatus, string>> = {},
): SelectOption<ContentStatus>[] {
	return ORDER.filter(
		// a new item has no bin to be in
		(status) => stored || status === "draft" || status === "published",
	).map((status) => {
		const reason =
			stored?.status === status
				? null
				: (blocked[status] ?? shortReason(stored, status, noun));
		return {
			value: status,
			label: LABEL[status],
			tone: STATUS_META[status].tone,
			hint: reason ?? undefined,
			disabled: reason !== null,
		};
	});
}

interface StatusFieldProps {
	noun: StatusNoun;
	/** The item as saved; undefined for a new one. */
	stored: Stored | undefined;
	value: ContentStatus;
	onChange: (status: ContentStatus) => void;
	blocked?: Partial<Record<ContentStatus, string>>;
	disabled?: boolean;
	error?: string;
}

export function StatusField({
	noun,
	stored,
	value,
	onChange,
	blocked,
	disabled,
	error,
}: StatusFieldProps) {
	const changed = stored ? stored.status !== value : false;
	const hint = changed
		? `${MEANING[noun][value]} Zmieni się po kliknięciu „Zapisz zmiany”, razem z resztą formularza.`
		: MEANING[noun][value];
	return (
		<Field label="Status" hint={hint} error={error}>
			{() => (
				<Select
					label="Status"
					options={statusOptions(stored, noun, blocked)}
					value={value}
					onChange={(next) => {
						if (next) onChange(next);
					}}
					invalid={Boolean(error)}
					disabled={disabled}
					className="w-full"
				/>
			)}
		</Field>
	);
}

const NOUN_TEXT = {
	workout: {
		publish: "Opublikować trening?",
		hide: "Ukryć trening?",
		remove: "Usunąć trening?",
		hideText:
			"Zniknie z list w aplikacji. Osoby, które go mają, nadal go widzą.",
		removeText:
			"Trening trafi do kosza i zniknie z aplikacji. Później można go przywrócić z kosza.",
		publishText: "Trening będzie widoczny w aplikacji, zgodnie z datami.",
	},
	challenge: {
		publish: "Opublikować wyzwanie?",
		hide: "Ukryć wyzwanie?",
		remove: "Usunąć wyzwanie?",
		hideText:
			"Zniknie z listy w aplikacji. Osoby, które je zaczęły, mogą je dokończyć.",
		removeText:
			"Wyzwanie trafi do kosza i zniknie z aplikacji. Osoby, które je zaczęły, zachowają je w historii. Później można je przywrócić z kosza.",
		publishText:
			"Stanie się widoczne dla użytkowników aplikacji, zgodnie z ustawionymi datami.",
	},
} as const;

/**
 * The question asked before a save that changes the status in a way people
 * in the app notice; null when there is nothing to ask. `withEdits`: other
 * fields change in the same save, and the question says so.
 */
export function statusQuestion(
	noun: StatusNoun,
	from: ContentStatus | undefined,
	to: ContentStatus,
	withEdits: boolean,
): ConfirmOptions | null {
	if (from === to) return null;
	const text = NOUN_TEXT[noun];
	const also = withEdits
		? " Zapiszą się też pozostałe zmiany z formularza."
		: "";
	if (to === "published") {
		return {
			title: text.publish,
			description: text.publishText + also,
			confirmLabel: withEdits ? "Zapisz i opublikuj" : "Opublikuj",
		};
	}
	if (to === "hidden" && from === "published") {
		return {
			title: text.hide,
			description: text.hideText + also,
			confirmLabel: withEdits ? "Zapisz i ukryj" : "Ukryj",
		};
	}
	if (to === "deleted") {
		return {
			title: text.remove,
			description: text.removeText + also,
			confirmLabel: "Usuń",
			destructive: true,
		};
	}
	return null;
}

/** Asks `statusQuestion`, if there is one; true when the save may go on. */
export async function confirmStatus(
	noun: StatusNoun,
	from: ContentStatus | undefined,
	to: ContentStatus,
	withEdits: boolean,
): Promise<boolean> {
	const question = statusQuestion(noun, from, to, withEdits);
	return question ? confirm(question) : true;
}

/** The toast after a save that changed the status. */
export function statusDone(
	noun: StatusNoun,
	to: ContentStatus,
): string | undefined {
	const workout = noun === "workout";
	switch (to) {
		case "published":
			return workout ? "Trening opublikowany" : "Wyzwanie opublikowane";
		case "hidden":
			return workout ? "Trening ukryty" : "Wyzwanie ukryte";
		case "deleted":
			return workout ? "Trening w koszu" : "Wyzwanie w koszu";
		case "draft":
			return undefined;
	}
}
