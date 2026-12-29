import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import type { Challenge } from "@/data/schemas/challenge";
import { challengeKind, KIND_LABELS } from "@/domain/challengeRules";
import { whyNotShown } from "@/domain/planSectionRules";
import { deepEqual } from "@/domain/rebase";
import { plural } from "@/domain/text";
import { KIND_TONES } from "@/features/challenges/ChallengeCard";
import { MediaImage } from "@/features/media/MediaImage";
import { Button } from "@/ui/Button";
import { Tag } from "@/ui/Tag";

/** Between two cards, in pixels: `gap-3`. */
const GAP = 12;
/** Five in view at most, fewer on a narrow window; the rest is scrolled to. */
const CARD_WIDTH =
	"w-[70%] sm:w-[calc((100%-24px)/3)] lg:w-[calc((100%-36px)/4)] xl:w-[calc((100%-48px)/5)]";

interface PlanRowProps {
	/** Names the list for screen readers. */
	label: string;
	planIds: readonly string[];
	plans: ReadonlyMap<string, Challenge>;
}

/**
 * The plans of a section as the app shows them: cards side by side, numbered
 * in their order. A card opens its plan; the order is changed in the editor.
 */
export function PlanRow({ label, planIds, plans }: PlanRowProps) {
	const { listRef, view, scroll } = useRowView(planIds.length);

	return (
		<div className="flex flex-col gap-2">
			<div className="flex min-h-8 items-center gap-2">
				<p className="text-xs text-muted">
					{plural(planIds.length, "plan", "plany", "planów")}
				</p>
				{view.scrolls && (
					<div className="ml-auto flex gap-1">
						<Button
							aria-label={`Wcześniejsze plany: ${label}`}
							disabled={view.atStart}
							onClick={() => scroll(-1)}
						>
							‹
						</Button>
						<Button
							aria-label={`Dalsze plany: ${label}`}
							disabled={view.atEnd}
							onClick={() => scroll(1)}
						>
							›
						</Button>
					</div>
				)}
			</div>
			<ol
				ref={listRef}
				aria-label={label}
				// Room above and below for a card that lifts under the mouse.
				className="-my-1 flex gap-3 overflow-x-auto py-1"
			>
				{planIds.map((id, index) => {
					const plan = plans.get(id);
					const face = <PlanFace plan={plan} position={index + 1} />;
					return (
						<li key={id} className={`flex shrink-0 ${CARD_WIDTH}`}>
							{plan ? (
								<Link
									to="/challenges/$challengeId"
									params={{ challengeId: plan.id }}
									className="flex w-full rounded-card transition hover:-translate-y-0.5 hover:shadow-card"
								>
									{face}
								</Link>
							) : (
								face
							)}
						</li>
					);
				})}
			</ol>
		</div>
	);
}

/** Whether a row has more cards than fit and which way, and moving by a whole view. */
function useRowView(count: number) {
	const listRef = useRef<HTMLOListElement>(null);
	const [view, setView] = useState({
		scrolls: false,
		atStart: true,
		atEnd: true,
	});

	// biome-ignore lint/correctness/useExhaustiveDependencies: another number of cards changes what fits, without the row itself changing size
	useEffect(() => {
		const list = listRef.current;
		if (!list) return;
		const measure = () => {
			// A pixel of slack: widths and positions can be fractions.
			const hidden = list.scrollWidth - list.clientWidth;
			const next = {
				scrolls: hidden > 1,
				atStart: list.scrollLeft <= 1,
				atEnd: list.scrollLeft >= hidden - 1,
			};
			setView((now) => (deepEqual(now, next) ? now : next));
		};
		measure();
		list.addEventListener("scroll", measure, { passive: true });
		const resized = new ResizeObserver(measure);
		resized.observe(list);
		return () => {
			list.removeEventListener("scroll", measure);
			resized.disconnect();
		};
	}, [count]);

	const scroll = (direction: 1 | -1) => {
		const list = listRef.current;
		list?.scrollBy({
			left: direction * (list.clientWidth + GAP),
			behavior: "smooth",
		});
	};
	return { listRef, view, scroll };
}

/** What a card shows: number, picture, name, and what is worth noticing. */
function PlanFace({
	plan,
	position,
}: {
	plan: Challenge | undefined;
	position: number;
}) {
	const kind = plan && challengeKind(plan);
	const notShown = whyNotShown(plan);
	return (
		<div className="relative flex w-full flex-col overflow-hidden rounded-card border border-line bg-surface">
			<MediaImage
				path={plan?.imageRelativePath ?? null}
				placeholder="brak grafiki"
				className="aspect-video w-full"
				imageClassName="bg-hover object-cover"
				placeholderClassName="bg-bg text-xs text-muted"
			/>
			<span className="absolute top-2 left-2 flex h-8 min-w-8 items-center justify-center rounded-full bg-primary px-2 font-semibold text-sm text-white tabular-nums shadow-card">
				{position}
			</span>
			<div className="flex flex-1 flex-col gap-2 p-3">
				{/* Always two lines tall, so tags align across the row. */}
				<p
					title={plan?.title}
					className="line-clamp-2 min-h-[2lh] font-medium text-sm leading-snug"
				>
					{plan ? plan.title || "Bez nazwy" : "Plan, którego już nie ma"}
				</p>
				<div className="flex flex-wrap gap-1.5">
					{kind && <Tag tone={KIND_TONES[kind]}>{KIND_LABELS[kind]}</Tag>}
				</div>
				{plan && (
					<p className="text-muted text-xs">
						{plan.id} · {plural(plan.lengthDays, "dzień", "dni", "dni")}
					</p>
				)}
				{notShown && (
					<p
						data-tone="amber"
						className="rounded-chip bg-(--tone-soft) px-2 py-1 font-medium text-(--tone-ink) text-xs"
					>
						<span aria-hidden="true">⚠️</span> Niewidoczny w aplikacji:{" "}
						{notShown}
					</p>
				)}
			</div>
		</div>
	);
}
