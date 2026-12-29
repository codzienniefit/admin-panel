import { useState } from "react";
import { planSectionsTarget } from "@/data/collections/planSections";
import type { PlanSections } from "@/data/schemas/planSections";
import { deepEqual } from "@/domain/rebase";
import { previewChange, saveOrToast } from "@/features/saving/applyChange";
import { useJsonPreview } from "@/features/saving/JsonPreview";
import { useUnsavedGuard } from "@/features/saving/useUnsavedGuard";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { confirmDiscard, MoreActions } from "@/ui/EditorParts";
import { OrderedSelect } from "@/ui/OrderedSelect";
import { whileBusy } from "@/ui/tasks";
import {
	applySectionsChange,
	confirmIfLive,
	type PlanSectionsData,
} from "./usePlanSections";

const UNSAVED = "Nowa kolejność sekcji nie została zapisana.";

/** Puts the sections in another order, saved once for the whole list. */
export function SectionOrderDialog({
	data,
	onClose: close,
}: {
	data: PlanSectionsData;
	onClose: () => void;
}) {
	const [opened] = useState(() => data.document.sections.map((s) => s.id));
	const [order, setOrder] = useState<string[]>(opened);
	const [busy, setBusy] = useState(false);
	const changed = !deepEqual(opened, order);
	const leave = useUnsavedGuard(changed, UNSAVED);
	const onClose = () => {
		leave();
		close();
	};

	// A section someone added meanwhile keeps its place at the end.
	const reorder = (draft: PlanSections) => {
		const place = (id: string) => {
			const at = order.indexOf(id);
			return at === -1 ? order.length : at;
		};
		draft.sections = [...draft.sections].sort(
			(a, b) => place(a.id) - place(b.id),
		);
	};

	const save = async () => {
		const sure = await confirmIfLive(
			data.document,
			"Użytkownicy od razu zobaczą sekcje w nowej kolejności.",
		);
		if (!sure) return;
		await whileBusy(setBusy, () =>
			saveOrToast("Nie można zapisać", () =>
				applySectionsChange(data, reorder, "Kolejność zapisana"),
			),
		);
		// Also after a conflict: the page under this shows what to do with it.
		onClose();
	};

	const requestClose = async () => {
		if (await confirmDiscard(changed && !busy, UNSAVED)) onClose();
	};

	const json = useJsonPreview("sekcji planów", () =>
		previewChange(planSectionsTarget, data.document, reorder),
	);

	return (
		<Dialog
			open
			onClose={() => void requestClose()}
			title="Kolejność sekcji"
			description="Pierwsza na liście jest pierwsza na ekranie planów."
			footer={
				<>
					<MoreActions actions={[json.action]} />
					<Button size="md" onClick={() => void requestClose()}>
						Anuluj
					</Button>
					<Button
						size="md"
						variant="primary"
						disabled={busy || !changed}
						onClick={() => void save()}
					>
						{busy ? "Zapisywanie…" : "Zapisz kolejność"}
					</Button>
				</>
			}
		>
			<OrderedSelect
				label="Kolejność sekcji"
				options={data.document.sections.map((section) => ({
					value: section.id,
					label: section.title,
				}))}
				value={order}
				onChange={setOrder}
				orderOnly
				disabled={busy}
			/>
			{json.dialog}
		</Dialog>
	);
}
