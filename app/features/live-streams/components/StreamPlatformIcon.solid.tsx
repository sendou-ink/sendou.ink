// twin-of: StreamPlatformIcon.tsx@63461782ed85
import { Match, Switch } from "solid-js";
import { TwitchIcon } from "~/components/icons/Twitch";
import { YouTubeIcon } from "~/components/icons/YouTube";
import type { StreamPlatform } from "../live-streams-constants";

export function StreamPlatformIcon(props: {
	platform: StreamPlatform;
	class?: string;
}) {
	return (
		<Switch>
			<Match when={props.platform === "TWITCH"}>
				<TwitchIcon class={props.class} />
			</Match>
			<Match when={props.platform === "YOUTUBE"}>
				<YouTubeIcon class={props.class} />
			</Match>
		</Switch>
	);
}
