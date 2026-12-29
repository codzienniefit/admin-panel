import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { errorMessage } from "@/data/api/errors";
import {
	type Loadable,
	loadAgain,
	useLoadFailure,
} from "@/data/collections/loadFailure";
import { plannerSettingsCollection } from "@/data/collections/settings";
import { Button } from "@/ui/Button";
import { Notice } from "@/ui/Notice";
import { attempt, whileBusy } from "@/ui/tasks";

/**
 * A notice that these lists could not be loaded, with a button that tries
 * again; null when nothing failed. A list screen shows it instead of the
 * list, so that a failure never looks like "there is nothing here".
 */
export function useLoadFailed(
	/** "Nie udało się wczytać ofert". */
	title: string,
	...collections: readonly Loadable[]
): ReactNode {
	const router = useRouter();
	const [busy, setBusy] = useState(false);
	const failure = useLoadFailure(...collections);
	const [last, setLast] = useState<Error | null>(null);
	// While it tries again there is no failure, only the one it is for: the
	// notice stays, with its button busy, instead of blinking.
	const shown = failure ?? (busy ? last : null);
	if (!shown) return null;

	const again = async () => {
		setLast(shown);
		// Failing again needs no message of its own: the notice stays.
		const loaded = await whileBusy(setBusy, () =>
			attempt(() => loadAgain(...collections)),
		);
		// The colours of training types are applied when the panel loads.
		if (loaded.ok && collections.includes(plannerSettingsCollection)) {
			await router.invalidate();
		}
	};

	return (
		<Notice
			tone="red"
			role="alert"
			title={title}
			actions={
				<Button disabled={busy} onClick={() => void again()}>
					{busy ? "Wczytywanie…" : "Spróbuj ponownie"}
				</Button>
			}
		>
			{errorMessage(shown, "Sprawdź połączenie i spróbuj jeszcze raz.")}
		</Notice>
	);
}
