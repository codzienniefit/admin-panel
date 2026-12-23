import { type ApiIssue, isApiError } from "@/data/api/errors";
import { formatDateTime } from "@/domain/dates";
import { deepEqual } from "@/domain/rebase";
import { attempt } from "@/ui/tasks";
import { toast } from "@/ui/toast";

export type ChangeResult =
	| {
			ok: true;
			/** False: nothing differed from the saved version, so nothing was sent. */
			changed: boolean;
			/** The save was combined with a change someone else made meanwhile. */
			merged: boolean;
			/** The fields that were sent as changed. */
			fields: readonly string[];
			/** When the server says it stored the change, if the entity says. */
			savedAt?: string;
	  }
	| { ok: false; issues: readonly ApiIssue[] };

/** A collection row that can be read and changed; every versioned collection has one. */
export interface ChangeTarget<T> {
	get(id: string): T | undefined;
	/** The latest version seen from the server, without edits still on screen. */
	saved?(id: string): T | undefined;
	update(id: string, apply: (draft: T) => void): Promise<void>;
	/** Whether the last save of this row was merged with someone else's change. */
	wasMerged?(id: string): boolean;
}

interface ApplyOptions<T> {
	/** The shared rule function of the entity; an empty list lets the save go. */
	issuesOf?: (candidate: T) => readonly ApiIssue[];
	/**
	 * Toast shown when the change is saved. With it, a change that turns out
	 * to change nothing says so too, instead of passing for a save.
	 */
	done?: string;
	/** Names of the fields for that toast, e.g. { internalTitle: "Komentarz" }. */
	labels?: Readonly<Record<string, string>>;
}

/**
 * The one way a screen changes a saved entity outside an autosaving editor:
 * describe the change, have it checked against the rules, save only the
 * fields that differ, and get back either "saved" or the list of problems.
 *
 * A conflict or a failed save is not returned here: it is thrown after the
 * saver has taken hold of the edits, and the page shows HeldEditsNotice.
 */
export async function applyChange<T extends { id: string }>(
	target: ChangeTarget<T>,
	item: T,
	change: (draft: T) => void,
	{ issuesOf, done, labels }: ApplyOptions<T> = {},
): Promise<ChangeResult> {
	const candidate = structuredClone(item);
	change(candidate);

	const issues = issuesOf?.(candidate) ?? [];
	if (issues.length > 0) return { ok: false, issues };

	const before = (target.get(item.id) ?? item) as Record<string, unknown>;
	const after = candidate as Record<string, unknown>;
	const changed = [
		...new Set([...Object.keys(before), ...Object.keys(after)]),
	].filter(
		// `$…` is the collection library's bookkeeping on its rows, never data
		(key) =>
			key !== "id" &&
			!key.startsWith("$") &&
			!deepEqual(before[key], after[key]),
	);
	if (changed.length === 0) {
		if (done) toastUnchanged();
		return { ok: true, changed: false, merged: false, fields: [] };
	}

	try {
		await target.update(item.id, (draft) => {
			const row = draft as Record<string, unknown>;
			for (const key of changed) {
				if (key in after) row[key] = after[key];
				else delete row[key];
			}
		});
	} catch (error) {
		if (isApiError(error) && error.kind === "validation") {
			return { ok: false, issues: error.issues };
		}
		throw error;
	}
	const merged = target.wasMerged?.(item.id) ?? false;
	const stored = target.get(item.id) as { updatedAtUtc?: unknown } | undefined;
	const savedAt =
		typeof stored?.updatedAtUtc === "string" && stored.updatedAtUtc
			? stored.updatedAtUtc
			: undefined;
	const result = {
		ok: true as const,
		changed: true,
		merged,
		fields: changed,
		savedAt,
	};
	if (done) {
		toast({
			title: done,
			description: savedDescription(result, labels),
			tone: "green",
		});
	}
	return result;
}

/**
 * What a "saved" toast says under its title: which fields went, and when the
 * server stored them. A change nobody sees in the app (a comment) still shows
 * it reached the server.
 */
export function savedDescription(
	result: {
		fields: readonly string[];
		merged: boolean;
		savedAt?: string;
	},
	labels: Readonly<Record<string, string>> = {},
): string | undefined {
	const names = [
		...new Set(
			result.fields
				// what the server sets is not something the person changed
				.filter((field) => field !== "etag" && field !== "updatedAtUtc")
				.map((field) => labels[field] ?? field),
		),
	];
	const parts = [
		names.length > 0 ? `Zmienione: ${names.join(", ")}.` : null,
		result.savedAt
			? `Zapisano na serwerze ${formatDateTime(result.savedAt)}.`
			: null,
		result.merged ? "Połączono ze zmianami innej osoby." : null,
	].filter(Boolean);
	return parts.length > 0 ? parts.join(" ") : undefined;
}

/**
 * Said when a save finds nothing different from the saved version: nothing
 * is sent, and closing without a word would pass for a save.
 */
export function toastUnchanged(): void {
	toast({
		title: "Nie było nic do zapisania",
		description:
			"Wszystko jest takie jak w zapisanej wersji (spacje na początku i końcu tekstu się nie liczą).",
		tone: "grey",
	});
}

/**
 * The fields a person changed in a form: those of `current` that differ from
 * `opened`, the form's values when it was filled (or last reset from the
 * server). An editor applies only these to the stored row, never every field
 * it shows: a value the form still holds from before someone else's save would
 * otherwise go out as an edit and quietly undo theirs, with a version that is
 * no longer stale, so the backend could not catch it.
 */
export function editedFields<T extends object>(
	opened: T,
	current: T,
): Partial<T> {
	const before = opened as Record<string, unknown>;
	const after = current as Record<string, unknown>;
	return Object.fromEntries(
		Object.keys(after)
			.filter((key) => !deepEqual(before[key], after[key]))
			.map((key) => [key, after[key]]),
	) as Partial<T>;
}

/**
 * What a change would send, without sending it: the version on the server
 * now, and that entity with the change applied. For the JSON preview, so that
 * what is shown is built exactly as a save builds it.
 */
export function previewChange<T extends { id: string }>(
	target: ChangeTarget<T>,
	item: T,
	change: (draft: T) => void,
): { before: T; after: T } {
	const after = structuredClone(target.get(item.id) ?? item);
	change(after);
	return {
		before: asSent(target.saved?.(item.id) ?? item),
		after: asSent(after),
	};
}

/**
 * A row as it travels to the server. Rows read from a collection carry the
 * library's own bookkeeping (`$key`, `$origin`, `$hasPendingWrites`,
 * `$collectionId`); it never leaves the browser, so it is not shown as data.
 */
export function asSent<T extends object>(row: T): T {
	return Object.fromEntries(
		Object.entries(row).filter(([key]) => !key.startsWith("$")),
	) as T;
}

/**
 * Runs a deliberate save for a screen that shows HeldEditsNotice.
 *
 * Null means the save stopped on a conflict or a failure: the saver holds the
 * edits and the notice explains, so the screen has nothing more to do.
 */
export async function settleChange(
	save: () => Promise<ChangeResult>,
): Promise<ChangeResult | null> {
	const result = await attempt(save);
	return result.ok ? result.value : null;
}

/**
 * The same, for a button with no form around it: problems from the rules
 * become a toast. True when the change went through.
 */
export async function saveOrToast(
	refused: string,
	save: () => Promise<ChangeResult>,
): Promise<boolean> {
	const result = await settleChange(save);
	if (result && !result.ok) toastIssues(refused, result.issues);
	return result?.ok ?? false;
}

/** Shows problems that have no field of their own to sit next to. */
export function toastIssues(title: string, issues: readonly ApiIssue[]): void {
	toast({
		title,
		description: issues
			.slice(0, 4)
			.map((issue) => issue.message)
			.join(" · "),
		tone: "red",
	});
}
