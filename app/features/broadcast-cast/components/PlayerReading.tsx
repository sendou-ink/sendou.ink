import * as Romaji from "~/modules/romaji/Romaji";

/** The romanized reading of a player's name written in Japanese kana, nothing for other names. */
export function PlayerReading({
	name,
	...rest
}: {
	name: string;
	className: string;
	"data-part": string;
}) {
	const reading = Romaji.romanizedName(name);
	if (!reading) return null;

	return <span {...rest}>{reading}</span>;
}
