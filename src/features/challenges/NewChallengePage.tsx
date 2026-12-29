import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { errorMessage } from "@/data/api/errors";
import {
	challengesCollection,
	createChallenge,
} from "@/data/collections/challenges";
import { blankChallenge } from "@/data/schemas/challenge";
import { useLoadFailed } from "@/features/loading/useLoadFailed";
import { useRows } from "@/features/loading/useRows";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { TextField } from "@/ui/Field";
import { Notice } from "@/ui/Notice";
import { attempt } from "@/ui/tasks";
import { toast } from "@/ui/toast";

/** Starts a challenge as a draft: a name and a length are enough. */
export function NewChallengePage({
	onCreated,
}: {
	onCreated: (challengeId: string) => void;
}) {
	const [title, setTitle] = useState("");
	const [weeks, setWeeks] = useState("4");
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);

	// The new one is added to the list, so the list has to be there.
	const { isLoading } = useRows(challengesCollection);
	const failed = useLoadFailed(
		"Nie udało się wczytać wyzwań",
		challengesCollection,
	);

	const create = async () => {
		if (!title.trim()) {
			setProblem("Nazwa jest wymagana");
			return;
		}
		setBusy(true);
		setProblem(null);
		const created = await attempt(() =>
			createChallenge({
				...blankChallenge(),
				title: title.trim(),
				lengthDays: Math.max(1, Number.parseInt(weeks, 10) || 1) * 7,
			}),
		);
		if (!created.ok) {
			setProblem(
				errorMessage(created.error, "Nie udało się utworzyć wyzwania"),
			);
			setBusy(false);
			return;
		}
		toast({ title: "Szkic wyzwania utworzony", tone: "green" });
		onCreated(created.value.id);
	};

	return (
		<div className="mx-auto flex max-w-xl flex-col gap-4">
			<Link
				to="/challenges"
				className="self-start text-sm text-muted hover:text-primary"
			>
				← Wyzwania
			</Link>
			<h1 className="text-3xl font-semibold tracking-tight">Nowe wyzwanie</h1>
			{failed}
			<Card>
				<form
					// Our own messages, next to the fields, instead of the browser's.
					noValidate
					className="flex flex-col gap-4"
					onSubmit={(event) => {
						event.preventDefault();
						void create();
					}}
				>
					{problem && (
						<Notice tone="red" role="alert" title="Nie można utworzyć">
							{problem}
						</Notice>
					)}
					<TextField
						label="Nazwa"
						required
						autoFocus
						value={title}
						onChange={(event) => setTitle(event.target.value)}
					/>
					<TextField
						label="Liczba tygodni"
						type="number"
						min={1}
						max={52}
						hint="Czas trwania można potem zmienić co do dnia."
						value={weeks}
						onChange={(event) => setWeeks(event.target.value)}
					/>
					<p className="text-sm text-muted">
						Powstanie szkic, którego nie widać w aplikacji. Warianty, plan, opis
						i datę premiery dodasz w kolejnym kroku.
					</p>
					<div className="flex justify-end gap-2">
						<Button
							type="submit"
							variant="primary"
							size="md"
							disabled={busy || isLoading}
						>
							{busy ? "Tworzenie…" : "Utwórz szkic"}
						</Button>
					</div>
				</form>
			</Card>
		</div>
	);
}
