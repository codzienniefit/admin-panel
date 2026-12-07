import { copyAndSay } from "./copy";

/**
 * A small icon that copies a text, inside a clickable row without opening
 * it: for a link into the app, to paste into a notification.
 */
export function CopyButton({
	text,
	label,
	what,
}: {
	text: string;
	/** For screen readers and the hover hint: "Kopiuj link do aplikacji". */
	label: string;
	/** What the confirmation names: "link do aplikacji". */
	what: string;
}) {
	return (
		<button
			type="button"
			aria-label={label}
			title={`${label}: ${text}`}
			onClick={(event) => {
				event.stopPropagation();
				void copyAndSay(text, what, { showText: true });
			}}
			className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-chip text-muted outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus"
		>
			<svg
				viewBox="0 0 16 16"
				aria-hidden="true"
				className="size-4 fill-none stroke-current"
				strokeWidth="1.6"
				strokeLinecap="round"
			>
				<path d="M6.5 9.5l3-3" />
				<path d="M7.2 4.3l1-1a2.5 2.5 0 013.5 3.5l-1 1" />
				<path d="M8.8 11.7l-1 1a2.5 2.5 0 01-3.5-3.5l1-1" />
			</svg>
		</button>
	);
}
