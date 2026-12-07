import { copyText } from "@/lib/clipboard";
import { toast } from "./toast";

/**
 * Copies a text and says so: "Skopiowano link", with the text itself when
 * it helps to see what was copied. On failure, says how to do it by hand.
 */
export async function copyAndSay(
	text: string,
	what: string,
	{ showText = false }: { showText?: boolean } = {},
): Promise<boolean> {
	const copied = await copyText(text);
	toast(
		copied
			? {
					title: `Skopiowano ${what}`,
					...(showText ? { description: text } : {}),
					tone: "green",
				}
			: {
					title: "Nie udało się skopiować",
					description: "Zaznacz tekst i skopiuj go ręcznie.",
					tone: "red",
				},
	);
	return copied;
}
