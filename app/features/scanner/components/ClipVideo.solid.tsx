// twin-of: ClipVideo.tsx@8dcd1ddab7ab
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import { clipVolumePersisted } from "./clip-volume";

/** Autoplaying clip player that starts at, and remembers, the last volume and mute state used. */
export function ClipVideo(props: {
	src: string;
	class?: string;
	ref?: (video: HTMLVideoElement) => void;
	controls?: boolean;
	autoPlay?: boolean;
	/** seconds a newly loaded source starts at */
	startAt?: number;
	onDurationChange?: (duration: number) => void;
}) {
	return (
		// biome-ignore lint/a11y/useMediaCaption: game footage has no captions
		<video
			ref={(video) => {
				applySavedVolume(video);
				props.ref?.(video);
			}}
			class={props.class}
			src={props.src}
			controls={props.controls ?? true}
			autoplay={props.autoPlay ?? true}
			playsinline
			onLoadedMetadata={(event) => {
				if (props.startAt !== undefined) {
					event.currentTarget.currentTime = props.startAt;
				}
			}}
			onVolumeChange={(event) =>
				PersistedState.write(clipVolumePersisted, {
					volume: event.currentTarget.volume,
					muted: event.currentTarget.muted,
				})
			}
			onDurationChange={(event) => {
				const { duration } = event.currentTarget;
				if (Number.isFinite(duration)) props.onDurationChange?.(duration);
			}}
		/>
	);
}

function applySavedVolume(video: HTMLVideoElement) {
	const { volume, muted } = PersistedState.read(clipVolumePersisted);
	video.volume = volume;
	video.muted = muted;
}
