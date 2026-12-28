import type { Workout } from "@/data/schemas/workout";
import { appCardTab, appLevelLine, appMinutes } from "@/domain/appCard";
import { optionTitles, useConfig } from "@/features/config/useConfig";
import { MediaImage } from "@/features/media/MediaImage";

// A workout's card as the mobile app draws it on the list of workouts: the
// thumbnail with the level, the title, the tags and the minutes laid over it.
// The point is to see, before saving, whether text or a tag covers a face.
// Sizes and colours are the app's (WorkoutInfo, 220 points tall, 8-point
// border, 22-point padding); its own fonts stand in as close system ones.

const NAVY = "#22203A";
const PINK = "#FF94CD";
const PURPLE = "#838BC5";
const ROUNDED = "ui-rounded, 'SF Pro Rounded', 'Nunito', system-ui, sans-serif";

interface WorkoutAppCardProps {
	title: string;
	levelId: string | null | undefined;
	durationMinutes: number;
	pro: boolean;
	imageRelativePath: string | null | undefined;
	liveAtUtc?: string | null;
	availableAtUtc?: string | null;
	/** Equipment names as the app shows them, in order. */
	equipment: readonly string[];
	/** Training type names as the app shows them, in order. */
	types: readonly string[];
}

function Tag({ text, color }: { text: string; color: string }) {
	return (
		<span
			style={{ backgroundColor: color }}
			className="mr-1 mb-1 rounded-[5px] p-1 text-[11px] leading-none font-bold text-white uppercase"
		>
			{text}
		</span>
	);
}

export function WorkoutAppCard({
	title,
	levelId,
	durationMinutes,
	pro,
	imageRelativePath,
	liveAtUtc,
	availableAtUtc,
	equipment,
	types,
}: WorkoutAppCardProps) {
	const minutes = appMinutes(durationMinutes);
	const tab = appCardTab({ liveAtUtc, availableAtUtc });
	const level = appLevelLine(levelId);
	return (
		<div className="relative w-full max-w-[351px]">
			<div
				style={{ borderColor: NAVY }}
				className="overflow-hidden rounded-[40px] border-8"
			>
				<div className="relative h-[220px] bg-[#e4e4ee]">
					<MediaImage
						path={imageRelativePath ?? null}
						placeholder="brak miniaturki"
						className="absolute inset-0 size-full"
						imageClassName="object-cover"
						placeholderClassName="p-2 text-center text-xs text-[#8b8aa3]"
					/>
					{/* the app's gradient.png: dark on the left, clear on the right */}
					<div
						aria-hidden="true"
						className="absolute inset-0"
						style={{
							background:
								"linear-gradient(105deg, rgba(0,0,0,0.42) 0%, rgba(0,0,0,0.28) 45%, rgba(0,0,0,0) 72%)",
						}}
					/>
					<div className="absolute inset-0 flex flex-col justify-between p-[22px] text-white">
						<div className="flex flex-col">
							{level && (
								<span className="text-[11px] leading-tight font-bold uppercase">
									{level}
								</span>
							)}
							<span
								style={{ fontFamily: ROUNDED }}
								className="line-clamp-3 w-[72%] text-[26px] leading-[1.3] font-extrabold [overflow-wrap:anywhere]"
							>
								{title || "Bez nazwy"}
							</span>
						</div>
						<div className="flex flex-col">
							<div className="mr-10 flex flex-wrap">
								{equipment.map((name) => (
									<Tag key={name} text={name} color={PINK} />
								))}
							</div>
							<div className="mr-10 flex flex-wrap">
								{types.map((name) => (
									<Tag key={name} text={name} color={PURPLE} />
								))}
							</div>
						</div>
					</div>
				</div>
			</div>
			{minutes && (
				<div
					style={{ backgroundColor: NAVY }}
					className="absolute right-1 bottom-[3px] flex min-h-[70px] min-w-[70px] flex-col items-center justify-center rounded-[40px] p-1"
				>
					<span
						style={{ color: PURPLE, fontFamily: ROUNDED }}
						className="text-[35px] leading-none font-extrabold"
					>
						{minutes}
					</span>
					<span
						style={{ color: PINK, fontFamily: ROUNDED }}
						className="text-xs leading-none font-bold"
					>
						min
					</span>
					{pro && (
						<span
							style={{ backgroundColor: PURPLE }}
							className="absolute bottom-[-5px] left-[-27px] rounded-full px-2 py-1 text-[11px] font-bold text-white"
						>
							PRO
						</span>
					)}
				</div>
			)}
			{tab && (
				<span
					style={{ backgroundColor: NAVY, color: PINK }}
					className="absolute top-2 left-1/2 -translate-x-1/2 rounded-b-[10px] px-2 pt-2 pb-1 text-[11px] leading-none font-bold"
				>
					{tab}
				</span>
			)}
		</div>
	);
}

/** The card's size on screen: 220 points of picture inside an 8-point border. */
export const APP_CARD_SIZE = { width: 351, height: 236 } as const;

/** What a workout's card is drawn from. */
export type AppCardSource = Pick<
	Workout,
	| "title"
	| "levelId"
	| "durationMinutes"
	| "pro"
	| "imageRelativePath"
	| "liveAtUtc"
	| "availableAtUtc"
	| "equipmentIds"
	| "trainingTypeIds"
>;

/** A workout's card, with its equipment and types named as the app names them. */
export function WorkoutAppCardOf({ workout }: { workout: AppCardSource }) {
	const config = useConfig().workouts;
	return (
		<WorkoutAppCard
			title={workout.title}
			levelId={workout.levelId}
			durationMinutes={Number(workout.durationMinutes) || 0}
			pro={workout.pro}
			imageRelativePath={workout.imageRelativePath}
			liveAtUtc={workout.liveAtUtc}
			availableAtUtc={workout.availableAtUtc}
			equipment={optionTitles(config.equipmentTypes, workout.equipmentIds)}
			types={optionTitles(
				// as the app: an option marked off the card ("Bez skakania",
				// "Bezpieczne w ciąży") is never a tag there
				config.trainingTypes.filter((type) => type.showOnCard !== false),
				workout.trainingTypeIds.filter(
					(id) =>
						config.trainingTypes.find((type) => type.id === id)?.showOnCard !==
						false,
				),
			)}
		/>
	);
}

/** The card shown beside a workout's thumbnail while it is hovered. */
export const appCardPreview = (workout: AppCardSource) => ({
	content: <WorkoutAppCardOf workout={workout} />,
	...APP_CARD_SIZE,
});
