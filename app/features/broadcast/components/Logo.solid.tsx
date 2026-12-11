// twin-of: Logo.tsx@295100bd9f72
import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import type { BroadcastTeam } from "../broadcast-types";
import { combineStyles } from "../broadcast-utils";
import layout from "./Logo.layout.module.css";
import look from "./Logo.module.css";

const styles = combineStyles(look, layout);

/**
 * The logo of a team (or e.g. a tournament), or without one its initial on the color of its side, or off a side on a
 * color of its own picked from its name. Themed as the `TeamLogo` stylesheet, the name custom themes know it by.
 */
export function Logo(props: {
	of: Pick<BroadcastTeam, "name" | "logoUrl"> | null;
	class?: string;
	"data-part"?: string;
}) {
	return (
		<Show
			when={props.of?.logoUrl}
			fallback={
				<div
					class={[styles.logo, styles.monogram, props.class]}
					style={
						props.of
							? ({
									"--monogram-hue": hueOf(props.of.name),
								} as JSX.CSSProperties)
							: undefined
					}
					data-part={props["data-part"]}
				>
					<span>
						{props.of
							? Array.from(props.of.name.trim())[0]?.toUpperCase()
							: "?"}
					</span>
				</div>
			}
		>
			{(logoUrl) => (
				<img
					class={[styles.logo, props.class]}
					src={logoUrl()}
					alt=""
					data-part={props["data-part"]}
				/>
			)}
		</Show>
	);
}

function hueOf(name: string) {
	let hash = 0;
	for (const char of name) {
		hash = (hash * 31 + char.codePointAt(0)!) % 360;
	}

	return hash;
}
