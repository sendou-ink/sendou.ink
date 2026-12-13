import type { JSX } from "@solidjs/web";
import * as R from "remeda";
import { For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { Mic, MicOff, TriangleAlert } from "~/components/icons/lucide";
import type { BroadcastAudioFeed } from "~/features/broadcast/broadcast-types";
import type * as AudioFeeds from "~/features/broadcast/core/AudioFeeds";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useExternalStore } from "~/hooks/useExternalStore";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useVolumeFader } from "../broadcast-cast-hooks";
import { broadcastActionSchema } from "../broadcast-cast-schemas";
import type { BroadcastCaster } from "../broadcast-cast-types";
import { castersOnFeed } from "../broadcast-cast-utils";
import styles from "./CasterMixer.module.css";

/** Loudness (as VDO.ninja reports it, after the fader) the meter is full at, leaving headroom over a caster speaking up. */
const FULL_METER_LOUDNESS = 100;
const NO_FEEDS: ReadonlyMap<number, BroadcastAudioFeed> = new Map();

type FeedStatus = "connected" | "disconnected" | "unknown";

/**
 * A strip per caster with a VDO.ninja link: their volume on air, changed as the fader moves, next to how loud they
 * are on air (what OBS hears of them at that volume), to match the casters' levels by. One whose stream is down
 * stands out, so a dropped caster is noticed before going back on air. All of them can be muted at once, their
 * volumes staying as they are and their meters turning gray.
 */
export function CasterMixer(props: {
	casters: BroadcastCaster[];
	areCastersMuted: boolean;
	feedStore: AudioFeeds.Store;
	ref?: (element: HTMLElement) => void;
}) {
	const { t } = useTranslation(["broadcast"]);
	const feeds = useFeeds(() => props.feedStore);
	const mixedCasters = () => castersOnFeed(props.casters);

	return (
		<Show when={mixedCasters().length > 0}>
			<section
				ref={(element) => props.ref?.(element)}
				class="stack sm"
				aria-label={t("broadcast:dashboard.mixer.header")}
			>
				<div class="stack horizontal sm items-center justify-between">
					<span class="text-sm font-semi-bold">
						{t("broadcast:dashboard.mixer.header")}
					</span>
					<MuteAllButton areCastersMuted={props.areCastersMuted} />
				</div>
				<div class={styles.mixer}>
					<For each={mixedCasters()} keyed={(caster) => caster.userId}>
						{(caster) => (
							<CasterStrip
								caster={caster()}
								isMuted={props.areCastersMuted}
								feed={feeds().get(caster().userId) ?? null}
							/>
						)}
					</For>
				</div>
			</section>
		</Show>
	);
}

/** Warns of the casters whose VDO.ninja stream OBS hears as down, nothing while every one is connected. */
export function CasterFeedsHealth(props: {
	casters: BroadcastCaster[];
	feedStore: AudioFeeds.Store;
	onClick: () => void;
}) {
	const { t } = useTranslation(["broadcast"]);
	const feeds = useFeeds(() => props.feedStore);
	const disconnected = () =>
		props.casters.filter(
			(caster) =>
				caster.vdoNinjaUrl &&
				feedStatus(feeds().get(caster.userId)) === "disconnected",
		);

	return (
		<Show when={disconnected().length > 0}>
			<SendouButton
				size="small"
				variant="outlined-destructive"
				icon={<TriangleAlert />}
				onClick={() => props.onClick()}
				testId="broadcast-casters-disconnected"
			>
				{t("broadcast:dashboard.health.castersDisconnected", {
					names: disconnected()
						.map((caster) => caster.name)
						.join(", "),
				})}
			</SendouButton>
		</Show>
	);
}

function MuteAllButton(props: { areCastersMuted: boolean }) {
	const { t } = useTranslation(["broadcast"]);
	const { submit } = useActionSubmit(broadcastActionSchema);

	return (
		<SendouButton
			size="small"
			variant={props.areCastersMuted ? "destructive" : "outlined"}
			icon={props.areCastersMuted ? <MicOff /> : <Mic />}
			onClick={() =>
				submit("SET_CASTERS_MUTED", {
					areCastersMuted: !props.areCastersMuted,
				})
			}
			testId="broadcast-mute-casters"
		>
			{props.areCastersMuted
				? t("broadcast:dashboard.mixer.unmuteAll")
				: t("broadcast:dashboard.mixer.muteAll")}
		</SendouButton>
	);
}

function CasterStrip(props: {
	caster: BroadcastCaster;
	isMuted: boolean;
	feed: BroadcastAudioFeed | null;
}) {
	const { t } = useTranslation(["broadcast"]);
	const status = () => feedStatus(props.feed);

	return (
		<div
			class={styles.strip}
			data-status={status()}
			data-testid={`broadcast-caster-strip-${props.caster.userId}`}
		>
			<Fader
				caster={props.caster}
				isMuted={props.isMuted}
				loudness={props.feed?.isConnected ? props.feed.loudness : 0}
			/>
			<span class={[styles.name, "truncate"]} title={props.caster.name}>
				{props.caster.name}
			</span>
			<span class={styles.status}>
				{t(`broadcast:dashboard.mixer.${status()}`)}
			</span>
		</div>
	);
}

/**
 * The caster's volume next to their level meter, saved (at most every so often) as it moves without saving the
 * casters form. VDO.ninja measures the caster before the volume, so the meter applies the fader itself, following it
 * as it moves.
 */
function Fader(props: {
	caster: BroadcastCaster;
	isMuted: boolean;
	loudness: number;
}) {
	const { t } = useTranslation(["broadcast"]);
	const { submit } = useActionSubmit(broadcastActionSchema);
	const { volume, change, release } = useVolumeFader({
		saved: () => props.caster.volume,
		save: (newVolume) =>
			submit("SET_CASTER_VOLUME", {
				userId: props.caster.userId,
				volume: newVolume,
			}),
	});
	const level = () =>
		R.clamp((props.loudness * volume()) / 100 / FULL_METER_LOUDNESS, {
			min: 0,
			max: 1,
		});

	return (
		<>
			<div class={styles.channels}>
				<div
					class={styles.meter}
					data-muted={props.isMuted ? "true" : undefined}
					style={{ "--level": level() } as JSX.CSSProperties}
					data-testid={`broadcast-caster-meter-${props.caster.userId}`}
					aria-hidden="true"
				>
					<div class={styles.meterLevel} />
				</div>
				<input
					type="range"
					class={styles.fader}
					min={0}
					max={100}
					value={volume()}
					onInput={(event) => change(Number(event.currentTarget.value))}
					onPointerUp={release}
					onKeyUp={release}
					onBlur={release}
					aria-label={t("broadcast:dashboard.mixer.volume", {
						name: props.caster.name,
					})}
					data-testid={`broadcast-caster-volume-${props.caster.userId}`}
				/>
			</div>
			<span class={styles.volume}>{volume()}%</span>
		</>
	);
}

/** The store's feeds, none on the server and as the page hydrates. */
function useFeeds(feedStore: () => AudioFeeds.Store) {
	return useExternalStore(
		(listener) => feedStore().subscribe(listener),
		() => feedStore().getSnapshot(),
		() => NO_FEEDS,
	);
}

/** `unknown` while no OBS page reports the caster, e.g. none is open. */
function feedStatus(feed: BroadcastAudioFeed | null | undefined): FeedStatus {
	if (!feed) return "unknown";

	return feed.isConnected ? "connected" : "disconnected";
}
