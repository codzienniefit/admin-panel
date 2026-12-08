import { type ReactNode, useState } from "react";
import { createPortal } from "react-dom";

// Something larger shown beside a thumbnail while the pointer rests on it:
// the picture about three times larger, or anything else of a known size
// (a workout's card as the app draws it). Drawn over the page (a list's
// table would cut it off) and kept inside the window; it takes no clicks, so
// the row under it still opens.

const SCALE = 3;
const GAP = 12;
const MARGIN = 8;

interface Placement {
	left: number;
	top: number;
	width: number;
	height: number;
}

/** What hovering shows: the picture enlarged, or content of a fixed size. */
export type HoverPreview =
	| { kind: "image"; src: string }
	| { kind: "content"; content: ReactNode; width: number; height: number };

/**
 * Beside the thumbnail, on whichever side has room, within the window: at
 * `size` when given (made smaller only if the window is narrower), otherwise
 * three times the thumbnail.
 */
export function zoomPlacement(
	box: { left: number; top: number; width: number; height: number },
	viewport: { width: number; height: number },
	size?: { width: number; height: number },
): Placement {
	const wanted = size ?? {
		width: box.width * SCALE,
		height: box.height * SCALE,
	};
	const width = Math.min(wanted.width, viewport.width - 2 * MARGIN);
	const height = (wanted.height / wanted.width) * width;
	const right = box.left + box.width + GAP;
	const left =
		right + width <= viewport.width - MARGIN
			? right
			: Math.max(MARGIN, box.left - GAP - width);
	const centred = box.top + box.height / 2 - height / 2;
	const top = Math.min(
		Math.max(MARGIN, centred),
		Math.max(MARGIN, viewport.height - MARGIN - height),
	);
	return { left, top, width, height };
}

/** Handlers for the thumbnail, and the preview to render while it is hovered. */
export function useHoverZoom(preview: HoverPreview | null) {
	const [placement, setPlacement] = useState<Placement | null>(null);
	const handlers = preview
		? {
				onMouseEnter: (event: React.MouseEvent<HTMLElement>) => {
					const box = event.currentTarget.getBoundingClientRect();
					setPlacement(
						zoomPlacement(
							box,
							{ width: window.innerWidth, height: window.innerHeight },
							preview.kind === "content" ? preview : undefined,
						),
					);
				},
				onMouseLeave: () => setPlacement(null),
			}
		: {};
	const zoom =
		preview && placement
			? createPortal(
					preview.kind === "image" ? (
						<img
							src={preview.src}
							alt=""
							aria-hidden="true"
							style={placement}
							className="pointer-events-none fixed z-[60] rounded-control border border-line bg-surface object-cover shadow-menu"
						/>
					) : (
						<div
							aria-hidden="true"
							style={placement}
							className="pointer-events-none fixed z-[60] drop-shadow-xl"
						>
							{preview.content}
						</div>
					),
					document.body,
				)
			: null;
	return { handlers, zoom };
}
