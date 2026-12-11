// twin-of: StreamCard.tsx@4237a515b24f
import type { JSX } from "@solidjs/web";
import * as R from "remeda";
import { type ComponentProps, children, For } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { SpecialWeaponImage } from "~/components/Image";
import { Check, User, X } from "~/components/icons/lucide";
import { UserCard } from "~/features/user-card/components/UserCard";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { SPLATTERCOLOR_SCREEN_ID } from "~/modules/in-game-lists/weapon-ids";
import * as LiveStream from "../core/LiveStream";
import {
	STREAM_PLATFORM_NAMES,
	STREAM_PLATFORMS,
	type StreamAccount,
	type StreamPlatform,
} from "../live-streams-constants";
import styles from "./StreamCard.module.css";
import { StreamPlatformIcon } from "./StreamPlatformIcon";
import { StreamWatchLinks } from "./StreamWatchLinks";

const PLATFORM_CLASS_NAMES: Record<StreamPlatform, string> = {
	TWITCH: styles.twitch,
	YOUTUBE: styles.youtube,
};

type CardStream = StreamAccount & {
	videoId: string | null;
	thumbnailUrl: string;
	viewerCount: number;
};

/**
 * A streamer's live streams: thumbnail of the most viewed one with a link per platform and the viewer count
 * over it, `title` and `aside` side by side below. Without the thumbnail the links and viewer count go below.
 * `screenLegal` marks the thumbnail with whether Splattercolor Screen can be played in the streamed match.
 */
export function StreamCard(props: {
	streamer: LiveStream.StreamerStreams<CardStream>;
	title: JSX.Element;
	aside?: JSX.Element;
	footer?: JSX.Element;
	withThumbnail?: boolean;
	screenLegal?: boolean;
	testId?: string;
}) {
	const aside = children(() => props.aside);
	const withThumbnail = () => props.withThumbnail ?? true;
	const mostViewed = () => props.streamer.streams[0];
	const streamsInPlatformOrder = () =>
		R.sortBy(props.streamer.streams, (stream) =>
			STREAM_PLATFORMS.indexOf(stream.platform),
		);

	return (
		<div class={styles.card} data-testid={props.testId}>
			{withThumbnail() ? (
				<div class={styles.thumbnailContainer}>
					<a
						href={LiveStream.url(mostViewed())}
						target="_blank"
						rel="noreferrer"
					>
						<img
							alt=""
							src={LiveStream.thumbnailSrc(mostViewed())}
							width={320}
							height={180}
							class={styles.thumbnail}
						/>
					</a>
					<div class={[styles.overlay, styles.platforms]}>
						<For
							each={streamsInPlatformOrder()}
							keyed={(stream) => LiveStream.key(stream)}
						>
							{(stream) => (
								<a
									href={LiveStream.url(stream())}
									target="_blank"
									rel="noreferrer"
									aria-label={STREAM_PLATFORM_NAMES[stream().platform]}
									title={STREAM_PLATFORM_NAMES[stream().platform]}
									class={[
										styles.platformLink,
										PLATFORM_CLASS_NAMES[stream().platform],
									]}
								>
									<StreamPlatformIcon
										platform={stream().platform}
										class={styles.platformIcon}
									/>
								</a>
							)}
						</For>
					</div>
					<ViewerCount
						count={props.streamer.viewerCount}
						class={`${styles.overlay} ${styles.overlayViewerCount}`}
					/>
					{props.screenLegal !== undefined ? (
						<ScreenLegality screenLegal={props.screenLegal} />
					) : null}
				</div>
			) : null}
			<div class={styles.info}>
				<div class={styles.title}>{props.title}</div>
				{aside() ? <div class={styles.aside}>{aside()}</div> : null}
			</div>
			{props.footer}
			{withThumbnail() ? null : (
				<div class={styles.compactLinks}>
					<StreamWatchLinks streams={streamsInPlatformOrder()} />
					<ViewerCount count={props.streamer.viewerCount} />
				</div>
			)}
		</div>
	);
}

/** Avatar and name of the streamer, opening their user card. */
export function StreamCardUser(props: {
	user: ComponentProps<typeof Avatar>["user"] & {
		id: number;
		username: string;
	};
}) {
	return (
		<UserCard userId={props.user.id}>
			<span class={styles.user}>
				<Avatar size="xxs" user={props.user} />
				<span class="truncate">{props.user.username}</span>
			</span>
		</UserCard>
	);
}

function ScreenLegality(props: { screenLegal: boolean }) {
	const { t } = useTranslation(["common", "weapons"]);

	const label = () =>
		t(
			props.screenLegal
				? "common:streams.screen.allowed"
				: "common:streams.screen.banned",
			{ special: t("weapons:SPECIAL_19") },
		);

	return (
		<span
			class={[styles.overlay, styles.screenLegality]}
			title={label()}
			data-testid={
				props.screenLegal ? "stream-screen-allowed" : "stream-screen-banned"
			}
		>
			<SpecialWeaponImage
				specialWeaponId={SPLATTERCOLOR_SCREEN_ID}
				size={18}
				alt={label()}
			/>
			{props.screenLegal ? (
				<Check class={styles.screenLegal} aria-hidden="true" />
			) : (
				<X class={styles.screenBanned} aria-hidden="true" />
			)}
		</span>
	);
}

function ViewerCount(props: { count: number; class?: string }) {
	return (
		<span class={[styles.viewerCount, props.class]}>
			<User />
			{props.count}
		</span>
	);
}
