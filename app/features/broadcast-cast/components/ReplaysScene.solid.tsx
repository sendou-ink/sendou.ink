// twin-of: ReplaysScene.tsx@9ffbaf8e9c2d
import { onSettled, Show, useContext } from "solid-js";
import { ModeImage } from "~/components/Image";
import { BroadcastClipsContext } from "~/features/broadcast/broadcast-clips-context";
import type { BroadcastView } from "~/features/broadcast/broadcast-types";
import { combineStyles } from "~/features/broadcast/broadcast-utils";
import * as Producer from "~/features/broadcast/core/Producer";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { CastBroadcastState } from "../broadcast-cast-types";
import { scenePart } from "../broadcast-cast-utils";
import layout from "./ReplaysScene.layout.module.css";
import look from "./ReplaysScene.module.css";

const styles = combineStyles(look, layout);

const part = scenePart("replays");

// a clip mounting this late after it went on air (e.g. the page reloaded or the clip arrived late) jumps ahead
const CLIP_CATCH_UP_THRESHOLD_MS = 1_500;

/**
 * Over the replay footage: a frame around the screen and a replay bug telling which game is replayed. The footage is
 * the picked clip once the overlay has received it, otherwise whatever OBS has under the overlay. On air the clip
 * plays from where it is by the time it went on air, so it ends when the next scene is timed to go on air.
 */
export function ReplaysScene(props: {
	state: CastBroadcastState;
	view: BroadcastView;
}) {
	const { t } = useTranslation(["broadcast", "game-misc"]);
	const clips = useContext(BroadcastClipsContext);
	const progress = () => props.state.match?.progress[props.view];
	const lastPlayed = () => {
		const current = progress();

		return current?.games[current.resultCount - 1];
	};
	const clipUrl = () => {
		const clip = props.state[props.view].clip;

		return clip ? clips.files.clip.get(clip.id) : undefined;
	};
	const startedAt = () => {
		const liveStartedAt =
			props.view === "live" ? Producer.liveStartedAt(props.state) : null;

		return liveStartedAt === null ? null : liveStartedAt - clips.clockOffsetMs;
	};

	return (
		<div class={styles.replays}>
			<Show when={clipUrl()} keyed>
				{(url) => (
					<ClipVideo
						url={url}
						isMuted={clips.isMuted}
						isLooping={props.view === "next"}
						startedAt={startedAt()}
					/>
				)}
			</Show>
			{(["tl", "tr", "bl", "br"] as const).map((corner) => (
				<span class={styles.corner} data-corner={corner} {...part("corner")} />
			))}
			<div class={styles.bug} {...part("replay-bug")}>
				<span class={styles.dot} {...part("replay-dot")} />
				<span class={styles.label} {...part("replay-label")}>
					{t("broadcast:overlay.title.replays")}
				</span>
				<Show when={lastPlayed()?.map}>
					{(map) => (
						<span class={styles.game} {...part("game")}>
							<ModeImage mode={map().mode} size={26} loading="eager" />
							{`${t("broadcast:overlay.game", {
								number: progress()?.resultCount,
							})} ·`}{" "}
							{t(`game-misc:STAGE_${map().stageId}`)}
						</span>
					)}
				</Show>
			</div>
		</div>
	);
}

function ClipVideo(props: {
	url: string;
	isMuted: boolean;
	/** The staged scene's preview plays the clip over and over, on air it plays once. */
	isLooping: boolean;
	/** When the clip went on air in this clock (epoch ms), `null` plays it from the start. */
	startedAt: number | null;
}) {
	let video!: HTMLVideoElement;
	let startSeconds = 0;

	onSettled(() => {
		const lateMs = props.startedAt === null ? 0 : Date.now() - props.startedAt;
		startSeconds = lateMs > CLIP_CATCH_UP_THRESHOLD_MS ? lateMs / 1000 : 0;
		if (
			startSeconds > 0 &&
			video.readyState >= HTMLMediaElement.HAVE_METADATA
		) {
			video.currentTime = startSeconds;
		}

		playWithMutedFallback(video);
	});

	return (
		<video
			ref={video}
			class={styles.clip}
			src={props.url}
			muted={props.isMuted}
			loop={props.isLooping}
			playsinline
			onLoadedMetadata={(event) => {
				// past its end it stays on the last frame
				if (startSeconds > 0) event.currentTarget.currentTime = startSeconds;
			}}
			{...part("clip")}
		/>
	);
}

/** OBS plays with sound on its own, a browser tab outside it only muted until interacted with. */
function playWithMutedFallback(video: HTMLVideoElement) {
	video.play().catch(() => {
		video.muted = true;
		void video.play();
	});
}
