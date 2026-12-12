// twin-of: NowPlaying.tsx@4c5b8f007c29
import { Show, useContext } from "solid-js";
import { Music } from "~/components/icons/lucide";
import { BroadcastClipsContext } from "~/features/broadcast/broadcast-clips-context";
import { useServerNow } from "~/features/broadcast/broadcast-hooks";
import { combineStyles } from "~/features/broadcast/broadcast-utils";
import * as MusicPlayback from "~/features/broadcast/core/MusicPlayback";
import type { CastBroadcastState } from "../broadcast-cast-types";
import { scenePart } from "../broadcast-cast-utils";
import layout from "./NowPlaying.layout.module.css";
import look from "./NowPlaying.module.css";

const styles = combineStyles(look, layout);

const part = scenePart("nowPlaying");
// a plain object, not a call in the spread: an icon checks its props' keys, which a call would make reactive
const iconPart = part("now-playing-icon");

/**
 * One line behind a note icon: the title and artist of the track the producer's music is playing or, while none plays
 * (paused or no music) the producer's text, e.g. what plays on their own computer. It stays put as the tracks change, only its words fading over. Nothing
 * without either.
 */
export function NowPlaying(props: {
	state: CastBroadcastState;
	class?: string;
}) {
	const clips = useContext(BroadcastClipsContext);
	const now = useServerNow(() => clips.clockOffsetMs);
	const track = () => {
		const currentNow = now();
		const playing =
			currentNow === null
				? null
				: MusicPlayback.current(props.state.music, currentNow);

		return playing && !playing.isPaused ? playing.track : null;
	};
	const text = () => props.state.settings.nowPlaying;
	const trackKey = () => track()?.id;

	return (
		<Show when={track() || text()}>
			<div
				class={[styles.nowPlaying, props.class]}
				data-source={track() ? "track" : "text"}
				{...part("now-playing")}
			>
				<Music class={styles.icon} aria-hidden="true" {...iconPart} />
				<Show
					when={trackKey()}
					keyed
					fallback={
						<span
							class={[styles.words, styles.text]}
							{...part("now-playing-text")}
						>
							{text()}
						</span>
					}
				>
					{(_trackId) => (
						<span class={styles.words}>
							<span class={styles.title} {...part("now-playing-title")}>
								{track()?.title}
							</span>
							{track()?.artist ? (
								<span class={styles.artist} {...part("now-playing-artist")}>
									{track()?.artist}
								</span>
							) : null}
						</span>
					)}
				</Show>
			</div>
		</Show>
	);
}
