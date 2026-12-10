import clsx from "clsx";
import { Mic, MicOff, TriangleAlert } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import * as R from "remeda";
import { SendouButton } from "~/components/elements/Button";
import type { BroadcastAudioFeed } from "~/features/broadcast/broadcast-types";
import type * as AudioFeeds from "~/features/broadcast/core/AudioFeeds";
import { useActionSubmit } from "~/hooks/useActionSubmit";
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
export function CasterMixer({
	casters,
	areCastersMuted,
	feedStore,
	ref,
}: {
	casters: BroadcastCaster[];
	areCastersMuted: boolean;
	feedStore: AudioFeeds.Store;
	ref?: React.Ref<HTMLElement>;
}) {
	const { t } = useTranslation(["broadcast"]);
	const feeds = useFeeds(feedStore);
	const mixedCasters = castersOnFeed(casters);

	if (mixedCasters.length === 0) return null;

	return (
		<section
			ref={ref}
			className="stack sm"
			aria-label={t("broadcast:dashboard.mixer.header")}
		>
			<div className="stack horizontal sm items-center justify-between">
				<span className="text-sm font-semi-bold">
					{t("broadcast:dashboard.mixer.header")}
				</span>
				<MuteAllButton areCastersMuted={areCastersMuted} />
			</div>
			<div className={styles.mixer}>
				{mixedCasters.map((caster) => (
					<CasterStrip
						key={caster.userId}
						caster={caster}
						isMuted={areCastersMuted}
						feed={feeds.get(caster.userId) ?? null}
					/>
				))}
			</div>
		</section>
	);
}

/** Warns of the casters whose VDO.ninja stream OBS hears as down, nothing while every one is connected. */
export function CasterFeedsHealth({
	casters,
	feedStore,
	onClick,
}: {
	casters: BroadcastCaster[];
	feedStore: AudioFeeds.Store;
	onClick: () => void;
}) {
	const { t } = useTranslation(["broadcast"]);
	const feeds = useFeeds(feedStore);
	const disconnected = casters.filter(
		(caster) =>
			caster.vdoNinjaUrl &&
			feedStatus(feeds.get(caster.userId)) === "disconnected",
	);

	if (disconnected.length === 0) return null;

	return (
		<SendouButton
			size="small"
			variant="outlined-destructive"
			icon={<TriangleAlert />}
			onClick={onClick}
			testId="broadcast-casters-disconnected"
		>
			{t("broadcast:dashboard.health.castersDisconnected", {
				names: disconnected.map((caster) => caster.name).join(", "),
			})}
		</SendouButton>
	);
}

function MuteAllButton({ areCastersMuted }: { areCastersMuted: boolean }) {
	const { t } = useTranslation(["broadcast"]);
	const { submit } = useActionSubmit(broadcastActionSchema);

	return (
		<SendouButton
			size="small"
			variant={areCastersMuted ? "destructive" : "outlined"}
			icon={areCastersMuted ? <MicOff /> : <Mic />}
			onClick={() =>
				submit("SET_CASTERS_MUTED", { areCastersMuted: !areCastersMuted })
			}
			testId="broadcast-mute-casters"
		>
			{areCastersMuted
				? t("broadcast:dashboard.mixer.unmuteAll")
				: t("broadcast:dashboard.mixer.muteAll")}
		</SendouButton>
	);
}

function CasterStrip({
	caster,
	isMuted,
	feed,
}: {
	caster: BroadcastCaster;
	isMuted: boolean;
	feed: BroadcastAudioFeed | null;
}) {
	const { t } = useTranslation(["broadcast"]);
	const status = feedStatus(feed);

	return (
		<div
			className={styles.strip}
			data-status={status}
			data-testid={`broadcast-caster-strip-${caster.userId}`}
		>
			<Fader
				caster={caster}
				isMuted={isMuted}
				loudness={feed?.isConnected ? feed.loudness : 0}
			/>
			<span className={clsx(styles.name, "truncate")} title={caster.name}>
				{caster.name}
			</span>
			<span className={styles.status}>
				{t(`broadcast:dashboard.mixer.${status}`)}
			</span>
		</div>
	);
}

/**
 * The caster's volume next to their level meter, saved (at most every so often) as it moves without saving the
 * casters form. VDO.ninja measures the caster before the volume, so the meter applies the fader itself, following it
 * as it moves.
 */
function Fader({
	caster,
	isMuted,
	loudness,
}: {
	caster: BroadcastCaster;
	isMuted: boolean;
	loudness: number;
}) {
	const { t } = useTranslation(["broadcast"]);
	const { submit } = useActionSubmit(broadcastActionSchema);
	const { volume, change, release } = useVolumeFader({
		saved: caster.volume,
		save: (newVolume) =>
			submit("SET_CASTER_VOLUME", { userId: caster.userId, volume: newVolume }),
	});
	const level = R.clamp((loudness * volume) / 100 / FULL_METER_LOUDNESS, {
		min: 0,
		max: 1,
	});

	return (
		<>
			<div className={styles.channels}>
				<div
					className={styles.meter}
					data-muted={isMuted || undefined}
					style={{ "--level": level } as React.CSSProperties}
					data-testid={`broadcast-caster-meter-${caster.userId}`}
					aria-hidden
				>
					<div className={styles.meterLevel} />
				</div>
				<input
					type="range"
					className={styles.fader}
					min={0}
					max={100}
					value={volume}
					onChange={(event) => change(Number(event.target.value))}
					onPointerUp={release}
					onKeyUp={release}
					onBlur={release}
					aria-label={t("broadcast:dashboard.mixer.volume", {
						name: caster.name,
					})}
					data-testid={`broadcast-caster-volume-${caster.userId}`}
				/>
			</div>
			<span className={styles.volume}>{volume}%</span>
		</>
	);
}

function useFeeds(feedStore: AudioFeeds.Store) {
	return React.useSyncExternalStore(
		feedStore.subscribe,
		feedStore.getSnapshot,
		() => NO_FEEDS,
	);
}

/** `unknown` while no OBS page reports the caster, e.g. none is open. */
function feedStatus(feed: BroadcastAudioFeed | null | undefined): FeedStatus {
	if (!feed) return "unknown";

	return feed.isConnected ? "connected" : "disconnected";
}
