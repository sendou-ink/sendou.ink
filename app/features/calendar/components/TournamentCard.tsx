import { createMemo, createSignal, For, Loading, lazy, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { Flag } from "~/components/Flag";
import { Image, ModeImage } from "~/components/Image";
import { ShieldMinus, Users } from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { TierPill } from "~/components/TierPill";
import { BadgeDisplay } from "~/features/badges/components/BadgeDisplay";
import * as Seasons from "~/features/mmr/core/Seasons";
import * as trophyQueries from "~/features/trophies/api/trophy-queries";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import { useHydrated } from "~/hooks/useHydrated";
import { useSpoilerFree } from "~/hooks/useSpoilerFree";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import { navIconUrl, smallImageUrl } from "~/utils/urls";
import type { CalendarEvent, ShowcaseCalendarEvent } from "../calendar-types";
import { Tags } from "./Tags";
import styles from "./TournamentCard.module.css";

// lazy so the WebGL renderer stays out of every tournament card page's eager bundle; it only renders inside a popover
const Trophy = lazy(() => import("~/features/trophies/components/Trophy"), {
	export: "Trophy",
});

export function TournamentCard(props: {
	tournament: CalendarEvent | ShowcaseCalendarEvent;
	class?: string;
	timeFormat?: "relative" | "absolute";
}) {
	const isHydrated = useHydrated();
	const formatDistanceToNow = useFormatDistanceToNow();
	const { isCensored, reveal } = useSpoilerFree();

	const showcase = () =>
		props.tournament.type === "showcase" ? props.tournament : null;
	const calendar = () =>
		props.tournament.type === "calendar" ? props.tournament : null;
	const isHostedOnSendouInk = () =>
		typeof props.tournament.isRanked === "boolean";
	const modes = () => {
		const calendarModes = calendar()?.modes;
		return calendarModes && calendarModes.length > 0 ? calendarModes : null;
	};
	const firstPlacers = () => showcase()?.firstPlacers ?? [];

	const startDate = () => {
		const tournament = showcase();
		return tournament ? databaseTimestampToDate(tournament.startsAt) : null;
	};
	const rankedSeason = () => {
		const tournament = props.tournament;
		if (!tournament.isRanked) return null;

		return Seasons.current(
			tournament.type === "showcase"
				? databaseTimestampToDate(tournament.startsAt)
				: new Date(tournament.at),
		);
	};
	const hasVods = () => {
		const tournament = showcase();
		return Boolean(tournament && "hasVods" in tournament && tournament.hasVods);
	};

	return (
		<div
			class={[
				props.class,
				styles.container,
				{ [styles.containerTall]: firstPlacers().length > 0 },
			]}
			data-testid="tournament-card"
		>
			<a
				href={props.tournament.url}
				class={[styles.card, { [styles.cardRanked]: rankedSeason() !== null }]}
			>
				<div class="stack horizontal justify-between">
					{props.tournament.logoUrl ? (
						<div class={styles.imgContainer}>
							<img
								src={smallImageUrl(props.tournament.logoUrl)}
								width={32}
								height={32}
								class={styles.avatarImg}
								alt=""
								loading="lazy"
							/>
						</div>
					) : null}
					{props.tournament.organization ? (
						<div class={styles.org}>
							<span>{props.tournament.organization.name}</span>
						</div>
					) : null}
					{rankedSeason() ? (
						<RankedSeasonCorner nth={rankedSeason()!.nth} />
					) : null}
				</div>
				<div
					class={[
						styles.nameRow,
						{
							"mt-3": !isHostedOnSendouInk(),
							"mt-1": isHostedOnSendouInk(),
						},
					]}
				>
					<div
						class={[
							styles.name,
							"truncate",
							{
								[styles.nameWithTier]: Boolean(
									props.tournament.tier || props.tournament.tentativeTier,
								),
							},
						]}
					>
						{props.tournament.name}
					</div>
					{props.tournament.tier ? (
						<TierPill tier={props.tournament.tier} />
					) : props.tournament.tentativeTier ? (
						<TierPill tier={props.tournament.tentativeTier} isTentative />
					) : null}
				</div>
				{startDate() ? (
					(props.timeFormat ?? "relative") === "absolute" ? (
						<LocaleTime
							date={startDate()!}
							class={styles.time}
							options={{
								month: "short",
								day: "numeric",
								weekday: "short",
								hour: "numeric",
								minute: "numeric",
							}}
						/>
					) : (
						<time
							class={[styles.time, { invisible: !isHydrated() }]}
							datetime={startDate()!.toISOString()}
						>
							{isHydrated()
								? formatDistanceToNow(startDate()!, { addSuffix: true })
								: "Placeholder"}
						</time>
					)
				) : null}
				{calendar() ? (
					<div class="stack sm items-center my-2">
						<Tags tags={calendar()!.tags} small centered maxVisible={2} />
					</div>
				) : null}
				{firstPlacers().length > 0 ? (
					<TournamentFirstPlacers
						firstPlacers={firstPlacers()}
						censored={isCensored(props.tournament.id)}
					/>
				) : null}
			</a>
			<div class="stack horizontal justify-between items-center">
				{props.tournament.venue ? (
					<LanChip venue={props.tournament.venue} />
				) : null}
				{firstPlacers().length > 0 && isCensored(props.tournament.id) ? (
					<SpoilerRevealPill onReveal={() => reveal(props.tournament.id)} />
				) : null}
				{hasVods() ? <div class={styles.vodIndicator}>📺 VODs</div> : null}
				{modes() && !props.tournament.venue ? (
					<ModesRow modes={modes()!} />
				) : null}
				<div class={styles.pillsContainer}>
					{props.tournament.trophyId !== null ||
					(props.tournament.badges && props.tournament.badges.length > 0) ? (
						<PrizesPill
							badges={props.tournament.badges}
							trophyId={props.tournament.trophyId}
						/>
					) : null}
					{isHostedOnSendouInk() ? (
						<ParticipantsPill
							teamsCount={props.tournament.teamsCount}
							membersCount={props.tournament.membersCount}
							minMembersPerTeam={props.tournament.minMembersPerTeam}
						/>
					) : null}
				</div>
			</div>
		</div>
	);
}

function RankedSeasonCorner(props: { nth: number }) {
	const { t } = useTranslation(["common"]);
	const title = () => t("common:rankedSeason.title", { season: props.nth });

	return (
		<div class={styles.rankedSeasonCorner} title={title()}>
			<span aria-hidden="true">
				{t("common:rankedSeason.short", { season: props.nth })}
			</span>
			<span class={styles.visuallyHidden}>{title()}</span>
		</div>
	);
}

function LanChip(props: { venue: NonNullable<CalendarEvent["venue"]> }) {
	const { t } = useTranslation(["common"]);

	return (
		<div class={styles.lanChip} data-testid="lan-chip">
			<span class={styles.lanChipText}>
				{t("common:tag.name.LAN")}
				{props.venue.city ? ` · ${props.venue.city}` : null}
			</span>
			<Flag tiny countryCode={props.venue.countryCode} />
		</div>
	);
}

function TournamentFirstPlacers(props: {
	firstPlacers: ShowcaseCalendarEvent["firstPlacers"];
	censored: boolean;
}) {
	return (
		<div class={styles.firstPlacers}>
			{props.firstPlacers.length > 1 ? (
				<div class="stack md items-start">
					<For
						each={props.firstPlacers}
						keyed={(firstPlacer) =>
							`${firstPlacer.div}-${firstPlacer.teamName}`
						}
					>
						{(firstPlacer) => (
							<TournamentFirstPlacerTeamNameOnly
								placer={firstPlacer()}
								censored={props.censored}
							/>
						)}
					</For>
				</div>
			) : (
				<TournamentFirstPlacerWithMembers
					placer={props.firstPlacers[0]}
					censored={props.censored}
				/>
			)}
		</div>
	);
}

function TournamentFirstPlacerWithMembers(props: {
	placer: ShowcaseCalendarEvent["firstPlacers"][number];
	censored: boolean;
}) {
	const { t } = useTranslation(["front"]);

	return (
		<>
			<div class="stack xs horizontal items-center text-xs">
				{!props.censored && props.placer.logoUrl ? (
					<img
						src={smallImageUrl(props.placer.logoUrl)}
						alt=""
						width={24}
						class="rounded-full"
						loading="lazy"
					/>
				) : null}{" "}
				<div class="stack items-start">
					<span class={[styles.firstPlacersTeamName, "truncate"]}>
						{props.censored ? "???" : props.placer.teamName}
					</span>
					<div class="text-xxs text-lighter font-bold text-uppercase">
						{t("front:showcase.card.winner")}
						{props.placer.div ? ` (${props.placer.div})` : null}
					</div>
				</div>
			</div>
			<div
				class={[styles.firstPlacersMembers, "text-xxs stack items-start mt-1"]}
			>
				<For each={props.placer.members} keyed={(member) => member.id}>
					{(member) => (
						<div class="stack horizontal xs items-center">
							{!props.censored && member().country ? (
								<Flag tiny countryCode={member().country!} />
							) : null}
							<span class="truncate">
								{props.censored ? "???" : member().username}
							</span>
						</div>
					)}
				</For>
				{!props.censored && props.placer.notShownMembersCount > 0 ? (
					<div class="font-bold text-lighter">
						+{props.placer.notShownMembersCount}
					</div>
				) : null}
			</div>
		</>
	);
}

function TournamentFirstPlacerTeamNameOnly(props: {
	placer: ShowcaseCalendarEvent["firstPlacers"][number];
	censored: boolean;
}) {
	const { t } = useTranslation(["front"]);

	return (
		<div class="stack items-start">
			<span class={[styles.firstPlacersTeamName, "truncate"]}>
				{props.censored ? "???" : props.placer.teamName}
			</span>
			<div class="text-xxs text-lighter font-bold text-uppercase">
				{t("front:showcase.card.winner")}
				{props.placer.div ? ` (${props.placer.div})` : null}
			</div>
		</div>
	);
}

function SpoilerRevealPill(props: { onReveal: () => void }) {
	const { t } = useTranslation(["common"]);

	return (
		<SendouButton
			variant="outlined"
			size="miniscule"
			onClick={props.onReveal}
			icon={<ShieldMinus />}
		>
			{t("common:actions.reveal")}
		</SendouButton>
	);
}

function ParticipantsPill(props: {
	teamsCount: number;
	membersCount: number;
	minMembersPerTeam: number;
}) {
	const isSolo = () => props.minMembersPerTeam === 1;

	return (
		<div class={styles.participantsPill}>
			<Users />
			<span>
				{isSolo() ? props.teamsCount : props.membersCount}
				{isSolo() ? null : (
					<span class={styles.participantsTeamsCount}>/{props.teamsCount}</span>
				)}
			</span>
		</div>
	);
}

function ModesRow(props: { modes: NonNullable<CalendarEvent["modes"]> }) {
	return (
		<div class={styles.modesRow}>
			<For each={props.modes}>
				{(mode) => <ModeImage mode={mode} size={18} />}
			</For>
		</div>
	);
}

function PrizesPill(props: {
	badges: CalendarEvent["badges"];
	trophyId: CalendarEvent["trophyId"];
}) {
	const [wasOpened, setWasOpened] = createSignal(false);
	// read here and not in the popover's content, so that opening it again shows the trophy right away
	const trophyModel = createMemo(() =>
		wasOpened() && props.trophyId !== null
			? trophyQueries.trophyModel(props.trophyId)
			: null,
	);

	return (
		<SendouPopover
			onOpenChange={(isOpen) => {
				if (isOpen) setWasOpened(true);
			}}
			trigger={
				<SendouButton
					variant="minimal"
					size="miniscule"
					class={styles.badgePill}
				>
					<Image
						size={18}
						path={
							props.trophyId !== null
								? navIconUrl("trophies")
								: navIconUrl("badges")
						}
						alt="Badge prizes"
						class={styles.badgeNavIcon}
					/>
				</SendouButton>
			}
		>
			{props.trophyId !== null ? (
				<PrizeTrophy model={trophyModel()} />
			) : props.badges ? (
				<BadgeDisplay badges={props.badges} showText={false} compact />
			) : null}
		</SendouPopover>
	);
}

/** The trophy in 3D, its model loading as the popover first opens. */
function PrizeTrophy(props: { model: string | null }) {
	return (
		<Loading fallback={<div class={styles.trophySlot} aria-busy="true" />}>
			<Show
				when={props.model}
				fallback={<div class={styles.trophySlot} aria-busy="true" />}
			>
				{(model) => (
					<div class={styles.trophySlot} aria-busy="false">
						<Trophy model={model()} />
					</div>
				)}
			</Show>
		</Loading>
	);
}
