// twin-of: StreamWatchLinks.tsx@98959b2bf221
import { For } from "solid-js";
import * as LiveStream from "../core/LiveStream";
import {
	STREAM_PLATFORM_NAMES,
	type StreamAccount,
} from "../live-streams-constants";
import { StreamPlatformIcon } from "./StreamPlatformIcon";
import styles from "./StreamWatchLinks.module.css";

/** One link per platform the streamer is live on. */
export function StreamWatchLinks(props: {
	streams: Array<StreamAccount & { videoId: string | null }>;
	class?: string;
}) {
	return (
		<div class={[styles.links, props.class]}>
			<For each={props.streams} keyed={(stream) => LiveStream.key(stream)}>
				{(stream) => (
					<a
						href={LiveStream.url(stream())}
						target="_blank"
						rel="noreferrer"
						class={styles.link}
					>
						<StreamPlatformIcon
							platform={stream().platform}
							class={styles.icon}
						/>
						{STREAM_PLATFORM_NAMES[stream().platform]}
					</a>
				)}
			</For>
		</div>
	);
}
