import { For, Show } from "solid-js";
import { formatClock } from "~/features/broadcast/broadcast-utils";
import type { ScannerClip } from "~/features/scanner/store/clips";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { broadcastClipOf, broadcastClipTitle } from "../broadcast-cast-clips";
import type { BroadcastClip } from "../broadcast-cast-types";
import styles from "./ClipPicker.module.css";

/**
 * The replays scene's footage: the OBS footage or one of the clips this browser's scanner cut, newest first. The
 * picked clip stays listed after the scanner dropped it, without its thumbnail.
 */
export function ClipPicker(props: {
	picked: BroadcastClip | null;
	clips: ScannerClip[];
	onPick: (clip: BroadcastClip | null) => void;
}) {
	const { t } = useTranslation(["broadcast"]);
	const options = () =>
		props.clips.map((clip) => ({
			clip: broadcastClipOf(clip),
			scannerClip: clip,
		}));
	const gonePicked = () =>
		props.picked !== null &&
		!options().some(({ clip }) => clip.id === props.picked!.id)
			? props.picked
			: null;

	return (
		<div
			role="radiogroup"
			aria-label={t("broadcast:dashboard.clips.label")}
			class={styles.list}
		>
			<label class={styles.option}>
				<input
					type="radio"
					name="broadcast-clip"
					checked={props.picked === null}
					onChange={() => props.onPick(null)}
				/>
				<span class={styles.title}>{t("broadcast:dashboard.clips.none")}</span>
			</label>
			<Show when={gonePicked()}>
				{(picked) => (
					<ClipOption
						clip={picked()}
						isPicked
						onPick={(clip) => props.onPick(clip)}
					/>
				)}
			</Show>
			<For each={options()} keyed={(option) => option.clip.id}>
				{(option) => (
					<ClipOption
						clip={option().clip}
						scannerClip={option().scannerClip}
						isPicked={props.picked?.id === option().clip.id}
						onPick={(clip) => props.onPick(clip)}
					/>
				)}
			</For>
		</div>
	);
}

function ClipOption(props: {
	clip: BroadcastClip;
	scannerClip?: ScannerClip;
	isPicked: boolean;
	onPick: (clip: BroadcastClip) => void;
}) {
	const { t } = useTranslation(["broadcast", "game-misc"]);
	const formatDistanceToNow = useFormatDistanceToNow();

	return (
		<label class={styles.option}>
			<input
				type="radio"
				name="broadcast-clip"
				checked={props.isPicked}
				onChange={() => props.onPick(props.clip)}
			/>
			<Show
				when={props.scannerClip?.thumbnail}
				fallback={<span class={styles.thumbnail} />}
			>
				{(thumbnail) => (
					<img src={thumbnail()} alt="" class={styles.thumbnail} />
				)}
			</Show>
			<span class="stack xxxs">
				<span class={styles.title}>{broadcastClipTitle(t, props.clip)}</span>
				<span class={styles.meta}>
					{[
						typeof props.scannerClip?.stage === "number"
							? t(`game-misc:STAGE_${props.scannerClip.stage}`)
							: null,
						formatClock(props.clip.durationMs),
						props.scannerClip
							? formatDistanceToNow(
									Temporal.Instant.fromEpochMilliseconds(
										props.scannerClip.createdAt,
									),
									{
										addSuffix: true,
									},
								)
							: null,
					]
						.filter(Boolean)
						.join(" · ")}
				</span>
			</span>
		</label>
	);
}
