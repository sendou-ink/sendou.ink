import type { JSX } from "@solidjs/web";
import {
	type Accessor,
	children,
	createEffect,
	createMemo,
	For,
	omit,
	Show,
} from "solid-js";
import { Avatar } from "~/components/Avatar";
import {
	SendouButton,
	type SendouButtonProps,
} from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { Check, Vote, X } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import { SPLATTERCOLOR_SCREEN_ID } from "~/modules/in-game-lists/weapon-ids";
import type { CommonUser } from "~/utils/kysely.server";
import { stageBannerImageUrl } from "~/utils/urls";
import { ModeImage, SpecialWeaponImage } from "../Image";
import styles from "./MatchBanner.module.css";

interface BannerHost {
	name: string;
	avatarUrl?: string;
}

/** Station of a LAN tournament the match is played on. */
interface BannerStation {
	/** E.g. "3" for "Station 3". */
	shortName: string;
	name: string;
	locationNote: string | null;
}

export function MatchBannerContainer(props: { children: JSX.Element }) {
	return <div class={styles.root}>{props.children}</div>;
}

interface MatchBannerProps {
	stageId: StageId;
	mode: ModeShort;
	screenLegal?: boolean;
	joinPool?: string | null;
	joinPass?: string | null;
	host?: BannerHost | null;
	station?: BannerStation | null;
	/** Estimated time until the match starts e.g. "~15–25 min". */
	startsIn?: string | null;
	/** Shows a map that isn't the current one, labeled e.g. "Game 3 · upcoming". */
	preview?: string;
	children?: JSX.Element;
}

interface ShownStage {
	stageKey: string;
	stageId: StageId;
	previousStageId: StageId | null;
}

export function MatchBanner(props: MatchBannerProps) {
	const { t } = useTranslation(["game-misc", "common"]);
	const shown = createMemo<ShownStage>((previous) => {
		const stageKey = `${props.mode}-${props.stageId}`;
		if (previous?.stageKey === stageKey) return previous;

		return {
			stageKey,
			stageId: props.stageId,
			previousStageId: previous ? previous.stageId : null,
		};
	});

	// an optimistic guess of the next map settling rebuilds the keyed banner once more: the rebuilt one resumes
	// the swap animations where they were instead of playing them again
	let lastSwap: { stageKey: string; startedAt: number } | null = null;
	const swapStyle = (current: ShownStage) => {
		if (current.previousStageId === null) return undefined;
		if (lastSwap?.stageKey !== current.stageKey) {
			lastSwap = { stageKey: current.stageKey, startedAt: performance.now() };
		}

		return {
			"--swap-elapsed": `${Math.round(performance.now() - lastSwap.startedAt)}ms`,
		};
	};

	return (
		// keyed so a map change remounts it and plays the swap animations once
		<Show when={shown()} keyed>
			{(current) => (
				<div
					class={[
						styles.banner,
						{ [styles.previewed]: Boolean(props.preview) },
					]}
					style={swapStyle(current)}
					data-testid="stage-banner"
				>
					<div class={styles.backdrop}>
						{current.previousStageId !== null ? (
							<div
								class={styles.backdropImage}
								style={{
									"--stage-img": `url(${stageBannerImageUrl(current.previousStageId)})`,
								}}
							/>
						) : null}
						<div
							class={[
								styles.backdropImage,
								{
									[styles.backdropImageSwapped]:
										current.previousStageId !== null,
								},
							]}
							style={{
								"--stage-img": `url(${stageBannerImageUrl(current.stageId)})`,
							}}
						/>
					</div>
					<div
						class={[
							styles.map,
							styles.thickText,
							{ [styles.textSwapped]: current.previousStageId !== null },
						]}
						data-testid={`banner-map-${props.mode}-${current.stageId}`}
					>
						<ModeImage mode={props.mode} size={24} />
						{t(`common:modes.short.${props.mode}`)}{" "}
						{t(`game-misc:STAGE_${current.stageId}`)}
					</div>
					<div
						class={[
							styles.info,
							styles.thickText,
							{ [styles.textSwapped]: current.previousStageId !== null },
						]}
					>
						{props.children}
					</div>

					{props.preview ? (
						<div class={styles.previewLabel} data-testid="banner-map-preview">
							{props.preview}
						</div>
					) : null}
					{props.joinPool || props.station || props.startsIn ? (
						<JoinInfo
							pool={props.joinPool}
							pass={props.joinPass}
							host={props.host}
							station={props.station}
							startsIn={props.startsIn}
						/>
					) : null}
					{props.screenLegal !== undefined ? (
						<ScreenNotice screenLegal={props.screenLegal} />
					) : null}
				</div>
			)}
		</Show>
	);
}

/**
 * Warms the cache with the remaining maps' banners so the transition to the next one has its image.
 * Call in a component body; the links are added to the document's head once mounted.
 */
export function preloadStageBanners(stageIds: Accessor<StageId[]>) {
	createEffect(stageIds, (ids) => {
		for (const stageId of new Set(ids)) {
			preloadImage(stageBannerImageUrl(stageId));
		}
	});
}

function preloadImage(href: string) {
	const alreadyPreloaded = Array.from(
		document.head.querySelectorAll<HTMLLinkElement>('link[rel="preload"]'),
	).some((existing) => existing.getAttribute("href") === href);
	if (alreadyPreloaded) return;

	const link = document.createElement("link");
	link.rel = "preload";
	link.as = "image";
	link.href = href;
	link.setAttribute("fetchpriority", "low");
	document.head.appendChild(link);
}

export function MultiMatchBanner(props: { stageIds: StageId[] }) {
	return (
		<div class={[styles.banner, styles.multiBanner]}>
			<For each={props.stageIds} keyed={false}>
				{(stageId) => (
					<div
						class={styles.segment}
						style={{
							"--stage-img": `url(${stageBannerImageUrl(stageId())})`,
						}}
					/>
				)}
			</For>
		</div>
	);
}

interface IconBannerProps {
	icon: JSX.Element;
	header: JSX.Element;
	subtitle?: string;
	screenLegal?: boolean;
	joinPool?: string | null;
	joinPass?: string | null;
	host?: BannerHost | null;
	station?: BannerStation | null;
	/** Estimated time until the match starts e.g. "~15–25 min". */
	startsIn?: string | null;
	topRight?: JSX.Element;
	testId?: string;
}

export function IconBanner(props: IconBannerProps) {
	const topRight = children(() => props.topRight);

	return (
		<div class={styles.iconBanner} data-testid={props.testId}>
			{props.icon}
			<div class={styles.iconBannerHeader}>{props.header}</div>
			{props.subtitle ? (
				<div class={styles.iconBannerSubtitle}>{props.subtitle}</div>
			) : null}
			{props.joinPool || props.station || props.startsIn ? (
				<JoinInfo
					pool={props.joinPool}
					pass={props.joinPass}
					host={props.host}
					station={props.station}
					startsIn={props.startsIn}
				/>
			) : null}
			{props.screenLegal !== undefined ? (
				<ScreenNotice screenLegal={props.screenLegal} />
			) : null}
			{topRight() ? (
				<div class={styles.iconBannerBottomRight}>{topRight()}</div>
			) : null}
		</div>
	);
}

function JoinInfo(props: {
	pool?: string | null;
	pass?: string | null;
	host?: BannerHost | null;
	station?: BannerStation | null;
	startsIn?: string | null;
}) {
	const { t } = useTranslation(["q", "common"]);

	return (
		<div class={styles.joinInfo}>
			<Show when={props.station}>
				{(station) => (
					<div class={styles.joinInfoItem}>
						<div class={styles.joinInfoLabel}>{t("q:match.station")}</div>
						<SendouPopover
							trigger={
								<SendouButton
									variant="minimal"
									class={`${styles.joinInfoValue} ${styles.joinInfoButton}`}
									testId="match-station"
								>
									{station().shortName}
								</SendouButton>
							}
						>
							<div class="stack xs">
								<div class="font-bold">{station().name}</div>
								{station().locationNote ? (
									<div class="text-sm text-lighter">
										{station().locationNote}
									</div>
								) : null}
							</div>
						</SendouPopover>
					</div>
				)}
			</Show>
			{props.startsIn ? (
				<div class={styles.joinInfoItem}>
					<div class={styles.joinInfoLabel}>{t("q:match.startsIn")}</div>
					<div class={styles.joinInfoValue} data-testid="match-eta">
						{props.startsIn}
					</div>
				</div>
			) : null}
			{props.pool ? (
				<div class={styles.joinInfoItem}>
					<div class={styles.joinInfoLabel}>{t("q:match.pool")}</div>
					<div class={styles.joinInfoValue}>{props.pool}</div>
				</div>
			) : null}
			{props.pass ? (
				<div class={styles.joinInfoItem}>
					<div class={styles.joinInfoLabel}>{t("q:match.password.short")}</div>
					<div class={styles.joinInfoValue} data-testid="room-pass">
						{props.pass}
					</div>
				</div>
			) : null}
			<Show when={props.host}>
				{(host) => (
					<div class={styles.joinInfoItem}>
						<div class={styles.joinInfoLabel}>{t("common:host")}</div>
						<div class={styles.joinInfoValue}>
							<Avatar
								url={host().avatarUrl}
								identiconInput={host().name}
								size="xxs"
								title={host().name}
							/>
						</div>
					</div>
				)}
			</Show>
		</div>
	);
}

function ScreenNotice(props: { screenLegal: boolean }) {
	const { t } = useTranslation(["weapons", "q"]);

	const imgSize = 24;

	return (
		<SendouPopover
			trigger={
				<SendouButton
					variant="minimal"
					class={styles.notice}
					testId={props.screenLegal ? "screen-allowed" : "screen-banned"}
					aria-label={props.screenLegal ? "Screen allowed" : "Screen banned"}
				>
					<SpecialWeaponImage
						specialWeaponId={SPLATTERCOLOR_SCREEN_ID}
						size={imgSize}
					/>
					{props.screenLegal ? (
						<Check size={imgSize} class={styles.legalIcon} />
					) : (
						<X size={imgSize} class={styles.illegalIcon} />
					)}
				</SendouButton>
			}
		>
			{props.screenLegal
				? t("q:match.screen.allowed", {
						special: t("weapons:SPECIAL_19"),
					})
				: t("q:match.screen.ban", {
						special: t("weapons:SPECIAL_19"),
					})}
		</SendouPopover>
	);
}

/** Trigger for the small popovers on a banner's info row, e.g. who voted for the map. */
export function MatchBannerInfoBadge(
	props: {
		children: JSX.Element;
	} & SendouButtonProps,
) {
	const rest = omit(props, "children");

	return (
		<SendouButton variant="minimal" class={styles.infoBadge} {...rest}>
			{props.children}
		</SendouButton>
	);
}

/** How many players voted for the map being played, listing them in a popover. Nothing when no one did. */
export function MatchBannerVotersBadge(props: {
	voters: Array<Pick<CommonUser, "id" | "username" | "avatar">>;
}) {
	const { t } = useTranslation(["q"]);

	return (
		<Show when={props.voters.length > 0}>
			<SendouPopover
				trigger={
					<MatchBannerInfoBadge testId="map-voters-badge">
						{props.voters.length} <Vote />
					</MatchBannerInfoBadge>
				}
			>
				<div class="stack sm">
					<div class="text-sm text-lighter font-semi-bold">
						{t("q:match.mapVoters.header")}
					</div>
					<For each={props.voters}>
						{(voter) => (
							<div class="stack sm horizontal items-center xs">
								<Avatar user={voter} size="xxs" />
								{voter.username}
							</div>
						)}
					</For>
				</div>
			</SendouPopover>
		</Show>
	);
}
