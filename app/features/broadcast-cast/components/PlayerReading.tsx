import { Show } from "solid-js";
import * as Romaji from "~/modules/romaji/Romaji";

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
