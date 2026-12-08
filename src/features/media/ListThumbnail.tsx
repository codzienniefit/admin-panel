import type { ReactNode } from "react";
import { CopyButton } from "@/ui/CopyButton";
import { MediaImage } from "./MediaImage";

// The picture at the start of a row, in each list's shape, and the heading
// most list rows share: picture, name, id with a detail, and a button that
// copies the row's link into the app. Every one enlarges while hovered.

const SHAPES = {
	/** Workouts: the app's 3:2 thumbnail. */
	workout: "h-10 w-15 rounded-chip",
	/** Challenges: the app's wide 5:2 thumbnail. */
	challenge: "h-10 w-25 rounded-chip",
	/** The workout picker's results. */
	picker: "aspect-video w-20 rounded-chip",
	/** A card in the planner: small, so four fit in a day. */
	planner: "h-8 w-12 rounded-sm",
} as const;

export type ThumbnailShape = keyof typeof SHAPES;

/** What hovering shows instead of the enlarged picture (a workout's card). */
type HoverContent = { content: ReactNode; width: number; height: number };

export function ListThumbnail({
	path,
	shape,
	placeholder,
	hoverPreview,
}: {
	path: string | null | undefined;
	shape: ThumbnailShape;
	placeholder?: string;
	hoverPreview?: HoverContent;
}) {
	return (
		<MediaImage
			path={path ?? null}
			className={`shrink-0 ${SHAPES[shape]}`}
			imageClassName="bg-hover object-cover"
			placeholder={placeholder}
			zoomOnHover
			hoverPreview={hoverPreview}
		/>
	);
}

/** Picture, name, "id · detail", and the copy-link button of a list row. */
export function RowHeading({
	imagePath,
	shape,
	title,
	id,
	detail,
	appLink,
	hoverPreview,
}: {
	imagePath: string | null | undefined;
	shape: ThumbnailShape;
	title: string;
	id: string;
	/** After the id: a comment or a subtitle. */
	detail?: string | null;
	/** The row's link into the app (codzienniefit://…). */
	appLink: string;
	hoverPreview?: HoverContent;
}): ReactNode {
	return (
		<span className="flex items-center gap-3">
			<ListThumbnail
				path={imagePath}
				shape={shape}
				hoverPreview={hoverPreview}
			/>
			<span className="block min-w-0 flex-1">
				<span className="block truncate" title={title}>
					{title || "Bez nazwy"}
				</span>
				<span
					className="block truncate text-xs font-normal text-muted"
					title={detail ?? undefined}
				>
					{id}
					{detail ? ` · ${detail}` : ""}
				</span>
			</span>
			<CopyButton
				text={appLink}
				label="Kopiuj link do aplikacji"
				what="link do aplikacji"
			/>
		</span>
	);
}
