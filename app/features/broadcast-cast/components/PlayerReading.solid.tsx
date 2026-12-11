// twin-of: PlayerReading.tsx@c31cdc62c0d8
import { Show } from "solid-js";
import * as Romaji from "~/modules/romaji/Romaji";

/** The romanized reading of a player's name written in Japanese kana, nothing for other names. */
export function PlayerReading(props: {
	name: string;
	class: string;
	"data-part": string;
}) {
	return (
		<Show when={Romaji.romanizedName(props.name)}>
			{(reading) => (
				<span class={props.class} data-part={props["data-part"]}>
					{reading()}
				</span>
			)}
		</Show>
	);
}
