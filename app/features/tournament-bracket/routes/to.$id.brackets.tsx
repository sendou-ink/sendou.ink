import { type RouteProps, revalidate, useLocation } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import {
	children,
	createEffect,
	createMemo,
	createSignal,
	Errored,
	For,
	isPending,
	Loading,
	lazy,
	Show,
} from "solid-js";
import { Alert } from "~/components/Alert";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import {
	Check,
	Eye,
	EyeOff,
	Map as MapIcon,
	ShieldMinus,
	ShieldPlus,
	Stamp,
} from "~/components/icons/lucide";
import { VenueLocaleTime } from "~/components/VenueLocaleTime";
import { useUser } from "~/features/auth/core/user";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import { useEventsTopic } from "~/features/events/events-hooks";
import * as tournamentQueries from "~/features/tournament/api/tournament-queries";
import { TOURNAMENT } from "~/features/tournament/tournament-constants";
import {
	TournamentProvider,
	useBracketExpanded,
	useTournament,
	useTournamentPreparedMaps,
} from "~/features/tournament/tournament-context";
import { MatchStationsProvider } from "~/features/tournament-stations/match-stations-context";
import { tournamentStationsChannel } from "~/features/tournament-stations/tournament-stations-utils";
import { useHydrated } from "~/hooks/useHydrated";
import { MOBILE_LAYOUT_QUERY } from "~/hooks/useLayoutSize";
import { useLocationKey } from "~/hooks/useLocationKey";
import { useNavigationType } from "~/hooks/useNavigationType";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	useLocationSearchParams,
	useSearchParam,
} from "~/modules/search-params/hooks";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { whenAttached } from "~/utils/when-attached";
import type { TournamentBracketData } from "../api/tournament-bracket-queries";
import * as queries from "../api/tournament-bracket-queries";
import {
	BracketsPageMutationsContext,
	useBracketsPageMutations,
} from "../brackets-page-context";
import { Bracket } from "../components/Bracket";
import { useBracketSpoilerCensor } from "../components/Bracket/useBracketSpoilerCensor";
import { BracketCheckIn } from "../components/BracketCheckIn";
import * as AbDivisions from "../core/AbDivisions";
import type { Bracket as BracketType } from "../core/Bracket";
import type { MatchExitGroupsById } from "../core/Bracket/Bracket";
import * as PreparedMaps from "../core/PreparedMaps";
import * as Progression from "../core/Progression";
import type { Tournament } from "../core/Tournament";
import { tournamentBracketsSearchParams } from "../tournament-bracket-search-params";
import {
	bracketCheckInIdxOfStatus,
	tournamentBracketChannel,
	tournamentChannel,
} from "../tournament-bracket-utils";
import styles from "./to.$id.brackets.module.css";

export const route = defineFileRoute("/to/:id/brackets", {
	preload: ({ params, location }) =>
		void queries.tournamentBracketView(
			params.id,
			tournamentBracketsSearchParams.parse(
				new URLSearchParams(location.search),
			),
		),
	info: { standalone: true },
});

const BracketMapListDialog = lazy(
	() => import("../components/BracketMapListDialog"),
	{ export: "BracketMapListDialog" },
);

export const handle: SendouRouteHandle = {
	mainBreakout: true,
};

export default function TournamentBracketsPage(
	props: RouteProps<"/to/:id/brackets"> & { children?: JSX.Element },
) {
	const view = useLocationSearchParams(tournamentBracketsSearchParams);
	const data = createLiveData(queries.tournamentBracketView, () => [
		props.params.id,
		view(),
	]);
	const layoutTournament = useTournament();
	const pageMutations = useBracketsPageMutations();

	const tournament = createMemo(() => {
		const bracketData = data();

		return bracketData.bracket
			? layoutTournament().withBrackets([bracketData.bracket], {
					streams: bracketData.streams,
				})
			: layoutTournament();
	});

	useLiveQueries([queries.tournamentBracketView.key]);

	return (
		<TournamentProvider tournament={tournament()}>
			<MatchStationsProvider value={data().matchStations}>
				<BracketsPageMutationsContext value={pageMutations}>
					<TournamentBracketsView data={data()}>
						{props.children}
					</TournamentBracketsView>
				</BracketsPageMutationsContext>
			</MatchStationsProvider>
		</TournamentProvider>
	);
}

function TournamentBracketsView(props: {
	data: TournamentBracketData;
	children?: JSX.Element;
}) {
	const { t } = useTranslation(["common", "tournament"]);
	const tournament = useTournament();

	const bracket = () => tournament().bracketByIdx(props.data.bracketIdx);
	useRevalidateOnUnknownTeams(bracket);

	useEventsTopic(
		() => tournamentChannel(tournament().ctx.id),
		() => !tournament().ctx.isFinalized,
	);
	// own room per bracket (and group) so another's live scores do not make this view refetch
	useEventsTopic(
		() =>
			tournamentBracketChannel({
				tournamentId: tournament().ctx.id,
				bracketIdx: props.data.bracketIdx,
				groupId: props.data.groupId,
			}),
		() => !tournament().ctx.isFinalized,
	);
	useEventsTopic(
		() => tournamentStationsChannel(tournament().ctx.id),
		() => tournament().isLan && !tournament().ctx.isFinalized,
	);

	const bracketCheckInIdx = () =>
		bracketCheckInIdxOfStatus(props.data.teamProgressStatus);

	const {
		censored,
		canToggle,
		reveal: revealSpoiler,
		hide: hideSpoiler,
	} = useBracketSpoilerCensor();

	const waitingForTeamsText = (
		bracketToDescribe: BracketType,
		bracketIdx: number,
	) => {
		if (bracketIdx > 0) {
			return bracketToDescribe.requiresCheckIn
				? t("tournament:bracket.waiting.checkin", {
						count: TOURNAMENT.ENOUGH_TEAMS_TO_START,
					})
				: t("tournament:bracket.waiting.advanced", {
						count: TOURNAMENT.ENOUGH_TEAMS_TO_START,
					});
		}

		if (tournament().regularCheckInStartInThePast) {
			return t("tournament:bracket.waiting.checkin", {
				count: TOURNAMENT.ENOUGH_TEAMS_TO_START,
			});
		}

		return t("tournament:bracket.waiting", {
			count: TOURNAMENT.ENOUGH_TEAMS_TO_START,
		});
	};

	const teamsSourceText = (bracketToDescribe: BracketType) => {
		const progression = tournament().ctx.settings.bracketProgression;
		const sources = progression[bracketToDescribe.idx].sources;
		if (!sources || sources.length === 0) return null;

		const sourceDescriptions = Progression.sortedSourcesForSeeding(
			sources,
			progression,
		).map((source) => {
			const sourceBracket = progression[source.bracketIdx];

			if (source.placements.length === 0) {
				return t("tournament:bracket.sources.earlyAdvancers", {
					bracket: sourceBracket.name,
					count: sourceBracket.settings?.advanceThreshold,
				});
			}

			if (source.placements.every((placement) => placement < 0)) {
				return t("tournament:bracket.sources.eliminated", {
					bracket: sourceBracket.name,
					count: Math.abs(Math.min(...source.placements)),
				});
			}

			const isTopN =
				!source.rest &&
				Math.min(...source.placements) === 1 &&
				Math.max(...source.placements) === source.placements.length;
			if (isTopN) {
				return t("tournament:bracket.sources.top", {
					bracket: sourceBracket.name,
					count: Math.max(...source.placements),
				});
			}

			return t("tournament:bracket.sources.placements", {
				bracket: sourceBracket.name,
				placements: Progression.placementsToString(
					source.placements,
					source.rest,
				),
			});
		});

		return t("tournament:bracket.sources.header", {
			sources: sourceDescriptions.join(", "),
		});
	};

	let viewElement: HTMLDivElement | undefined;

	return (
		<div ref={viewElement}>
			{props.children}
			{bracketCheckInIdx() !== null ? (
				<div class="stack horizontal mb-4 items-center">
					<BracketCheckIn bracketIdx={bracketCheckInIdx()!} />
				</div>
			) : null}
			<BracketTabs
				loadedBracketIdx={props.data.bracketIdx}
				divisionIdx={props.data.divisionIdx}
				actions={
					<BracketToolbar
						bracket={bracket()}
						bracketIdx={props.data.bracketIdx}
						spoilerToggle={
							censored() ? (
								<SendouButton
									onClick={revealSpoiler}
									icon={<ShieldMinus />}
									variant="minimal"
									size="small"
								>
									{t("common:spoilerFree.showResults")}
								</SendouButton>
							) : canToggle() ? (
								<SendouButton
									onClick={hideSpoiler}
									icon={<ShieldPlus />}
									variant="minimal"
									size="small"
								>
									{t("common:spoilerFree.hideResults")}
								</SendouButton>
							) : null
						}
					/>
				}
			>
				<Show when={bracket()}>
					{(shownBracket) => (
						<BracketTabContent
							bracket={shownBracket()}
							bracketIdx={props.data.bracketIdx}
							groupId={props.data.groupId}
							exitGroups={props.data.exitGroups}
							waitingForTeamsText={waitingForTeamsText}
							teamsSourceText={teamsSourceText}
						/>
					)}
				</Show>
			</BracketTabs>
			<ScrollToMatchOnLoad viewElement={() => viewElement} />
		</div>
	);
}

/** Location state accepted by the brackets page (e.g. from the match page's "Back to bracket" link). */
export interface BracketsPageState {
	scrollToMatchId?: number;
}

/**
 * Returning from a match page (or following the header status indicator) lands at that match's spot in the bracket instead of the top: where the bracket was left if the match shows there, otherwise centered on the match.
 */
function ScrollToMatchOnLoad(props: {
	viewElement: () => HTMLElement | undefined;
}) {
	const location = useLocation();
	const navigationType = useNavigationType();
	const locationKey = useLocationKey();

	// location key: following the same link again while on the page scrolls again
	createEffect(
		() => ({
			scrollToMatchId: (location.state as BracketsPageState | null)
				?.scrollToMatchId,
			key: locationKey(),
			navigationType: navigationType(),
		}),
		({ scrollToMatchId, navigationType: type }) => {
			// back/forward and reload restore where the user left off instead
			if (type === "POP") return;
			if (typeof scrollToMatchId !== "number") return;

			let frame = 0;
			// a frame after the page is in, so the bracket has restored the spot it was left at
			const cancel = whenAttached(props.viewElement, () => {
				frame = requestAnimationFrame(() => scrollToMatch(scrollToMatchId));
			});

			return () => {
				cancel();
				cancelAnimationFrame(frame);
			};
		},
	);

	return null;
}

function scrollToMatch(scrollToMatchId: number) {
	// links carrying the state set `preventScrollReset`, the window is ours to position
	const match = document.querySelector(`[data-match-id="${scrollToMatchId}"]`);
	if (!match) {
		window.scrollTo(0, 0);
		return;
	}

	// the bracket restored the spot it was left at (see `useBracketScrollMemory`), which shows the match when coming from it
	if (isInView(match)) return;

	const isMobile = window.matchMedia(MOBILE_LAYOUT_QUERY).matches;
	const canvas = isMobile
		? null
		: match.closest<HTMLElement>("[data-bracket-scroller]");
	if (!canvas) {
		// below 600px the side already opened at the match's round, its strip snapping a round at a time
		match.scrollIntoView({
			block: "center",
			inline: isMobile ? "nearest" : "center",
		});
		return;
	}

	// the match centered in the bracket canvas, the page scrolled as far as it takes to show all of the canvas
	const matchRect = match.getBoundingClientRect();
	const canvasRect = canvas.getBoundingClientRect();
	canvas.scrollLeft +=
		matchRect.left +
		matchRect.width / 2 -
		(canvasRect.left + canvas.clientLeft + canvas.clientWidth / 2);
	canvas.scrollTop +=
		matchRect.top +
		matchRect.height / 2 -
		(canvasRect.top + canvas.clientTop + canvas.clientHeight / 2);
	canvas.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function isInView(element: Element) {
	const rect = element.getBoundingClientRect();
	const container = element
		.closest("[data-bracket-container]")
		?.getBoundingClientRect();
	if (!container) return false;

	return (
		rect.bottom > Math.max(0, container.top) &&
		rect.top < Math.min(window.innerHeight, container.bottom) &&
		rect.right > Math.max(0, container.left) &&
		rect.left < Math.min(window.innerWidth, container.right)
	);
}

/** The layout does not revalidate on navigations within the tournament, so it can lack teams registered since it loaded. */
function useRevalidateOnUnknownTeams(bracket: () => BracketType | null) {
	const hasUnknownTeams = createMemo(() => {
		// the bracket and the layout refetched by one broadcast land one after the other
		if (isPending(bracket)) return false;

		const shown = bracket();

		return (
			shown?.participantTournamentTeamIds.some(
				(teamId) => !shown.tournament.teamById(teamId),
			) ?? false
		);
	});

	createEffect(
		() => hasUnknownTeams(),
		(hasUnknown) => {
			if (hasUnknown) void revalidate(tournamentQueries.TOURNAMENT_LAYOUT_KEYS);
		},
	);
}

function getAbDivisionsStartError(
	bracket: BracketType,
	tournament: Tournament,
): string | null {
	if (
		bracket.type !== "round_robin" ||
		!bracket.settings?.hasAbDivisions ||
		!bracket.isStartingBracket ||
		!bracket.previewSeeding ||
		bracket.previewSeeding.length === 0
	) {
		return null;
	}

	const groupCount = new Set(bracket.data.round.map((r) => r.groupId)).size;
	const abDivisionsBySeedOrder = bracket.previewSeeding.map(
		(teamId) => tournament.teamById(teamId)?.abDivision,
	);

	const result = AbDivisions.validate({
		abDivisionsBySeedOrder,
		groupCount,
	});

	return result.ok ? null : result.error;
}

function BracketStarter(props: {
	bracket: BracketType;
	bracketIdx: number;
	isDisabled?: boolean;
}) {
	const [dialogOpen, setDialogOpen] = createSignal(false);
	const isHydrated = useHydrated();

	const close = () => {
		setDialogOpen(false);
	};

	return (
		<>
			{isHydrated() && dialogOpen() ? (
				<Loading fallback={null}>
					<BracketMapListDialog
						close={close}
						bracket={props.bracket}
						bracketIdx={props.bracketIdx}
					/>
				</Loading>
			) : null}
			<SendouButton
				variant="outlined"
				size="small"
				data-testid="finalize-bracket-button"
				onClick={() => setDialogOpen(true)}
				isDisabled={props.isDisabled}
			>
				Start the bracket
			</SendouButton>
		</>
	);
}

function DraftBracketStartPopover() {
	const { t } = useTranslation(["calendar"]);

	return (
		<SendouPopover
			popoverClassName="text-xs"
			trigger={
				<SendouButton
					variant="outlined"
					size="small"
					data-testid="finalize-bracket-button"
				>
					Start the bracket
				</SendouButton>
			}
		>
			{t("calendar:forms.draftBracketStartBlocked")}
		</SendouPopover>
	);
}

function MapPreparer(props: { bracket: BracketType; bracketIdx: number }) {
	const [dialogOpen, setDialogOpen] = createSignal(false);
	const isHydrated = useHydrated();
	const prepared = useTournamentPreparedMaps();
	const tournament = useTournament();

	const hasPreparedMaps = () =>
		Boolean(
			PreparedMaps.resolvePreparedForTheBracket({
				bracketIdx: props.bracketIdx,
				preparedByBracket: prepared(),
				tournament: tournament(),
			}),
		);

	const close = () => {
		setDialogOpen(false);
	};

	return (
		<>
			{isHydrated() && dialogOpen() ? (
				<Loading fallback={null}>
					<BracketMapListDialog
						close={close}
						bracket={props.bracket}
						bracketIdx={props.bracketIdx}
						isPreparing
					/>
				</Loading>
			) : null}
			<div class="stack sm horizontal items-center">
				{hasPreparedMaps() ? (
					<Check
						class="color-success w-6"
						data-testid="prepared-maps-check-icon"
					/>
				) : null}
				<SendouButton
					size="small"
					variant="outlined"
					icon={<MapIcon />}
					onClick={() => setDialogOpen(true)}
					data-testid="prepare-maps-button"
				>
					Prepare maps
				</SendouButton>
			</div>
		</>
	);
}

/**
 * Only the bracket the query shipped is rendered; switching navigates to load the new one, the previous
 * staying up until it arrives. A league switches only within the query's division.
 */
function BracketTabs(props: {
	loadedBracketIdx: number;
	divisionIdx: number | null;
	actions: JSX.Element;
	children: JSX.Element;
}) {
	const tournament = useTournament();
	const [, setIdxParam] = useSearchParam(tournamentBracketsSearchParams, "idx");

	const visibleBrackets = () =>
		tournament().visibleBracketsMetaOfDivision(props.divisionIdx);

	const bracketNameForTab = (name: string) => name.replace("bracket", "");

	return (
		<SendouTabs
			selectedKey={String(props.loadedBracketIdx)}
			onSelectionChange={(key) => setIdxParam(Number(key))}
		>
			<SendouTabList actions={props.actions}>
				<For each={visibleBrackets()} keyed={(bracket) => bracket.name}>
					{(bracket) => (
						<SendouTab
							id={String(bracket().idx)}
							number={tournament().teamsCountOfBracket(bracket().idx)}
						>
							{bracketNameForTab(bracket().name)}
						</SendouTab>
					)}
				</For>
			</SendouTabList>
			<For each={visibleBrackets()} keyed={(bracket) => bracket.idx}>
				{(bracket) => (
					<SendouTabPanel id={String(bracket().idx)}>
						{props.children}
					</SendouTabPanel>
				)}
			</For>
		</SendouTabs>
	);
}

function BracketTabContent(props: {
	bracket: BracketType;
	bracketIdx: number;
	groupId: number | null;
	exitGroups: MatchExitGroupsById;
	waitingForTeamsText: (bracket: BracketType, bracketIdx: number) => string;
	teamsSourceText: (bracket: BracketType) => string | null;
}) {
	const tournament = useTournament();

	return (
		<>
			<AbDivisionsImbalanceAlert bracket={props.bracket} />
			<OrganizerBracketBar
				bracket={props.bracket}
				bracketIdx={props.bracketIdx}
			/>
			{tournament().bracketsMeta[props.bracketIdx].enoughTeams ? (
				<Bracket
					bracket={props.bracket}
					bracketIdx={props.bracketIdx}
					groupId={props.groupId}
					exitGroups={props.exitGroups}
				/>
			) : (
				<div>
					<div class="text-center text-lg font-semi-bold text-lighter mt-6">
						{props.waitingForTeamsText(props.bracket, props.bracketIdx)}
					</div>
					{props.bracket.sources ? (
						<div class="text-center text-sm font-semi-bold text-lighter mt-2">
							{props.teamsSourceText(props.bracket)}
						</div>
					) : null}
					{props.bracket.requiresCheckIn ? (
						<div class="text-center text-sm font-semi-bold text-lighter mt-2 text-warning">
							Bracket requires check-in{" "}
							{props.bracket.startTime ? (
								<span>
									(open{" "}
									<VenueLocaleTime
										date={
											tournament().bracketCheckInStartsAt(props.bracketIdx)!
										}
										to={props.bracket.startTime}
										options={{
											hour: "numeric",
											minute: "numeric",
											weekday: "long",
										}}
										venueTimezone={tournament().venue?.timezone}
										inline
									/>
									)
								</span>
							) : null}
						</div>
					) : null}
				</div>
			)}
		</>
	);
}

function AbDivisionsImbalanceAlert(props: { bracket: BracketType }) {
	const tournament = useTournament();
	const user = useUser();

	const abDivisionsStartError = () => {
		if (
			!props.bracket.preview ||
			!tournament().isOrganizer(user()) ||
			!tournament().regularCheckInHasEnded
		) {
			return null;
		}

		return getAbDivisionsStartError(props.bracket, tournament());
	};

	return (
		<Show when={abDivisionsStartError()}>
			{(error) => (
				<div class="stack items-center mb-4">
					<Alert variation="WARNING">
						<div data-testid="ab-divisions-imbalance-alert">{error()}</div>
					</Alert>
				</div>
			)}
		</Show>
	);
}

/**
 * Controls of the shown bracket in the tab row, so they take no room from it: finalizing,
 * the spoiler toggle and hiding the finished rounds.
 */
function BracketToolbar(props: {
	bracket: BracketType | null;
	bracketIdx: number;
	spoilerToggle: JSX.Element;
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const user = useUser();
	const location = useLocation();
	const spoilerToggle = children(() => props.spoilerToggle);

	const canFinalize = () => tournament().canFinalize(user());
	const canCompactify = () =>
		props.bracket &&
		props.bracket.type !== "round_robin" &&
		!props.bracket.preview &&
		tournament().bracketsMeta[props.bracketIdx].enoughTeams;

	return (
		<Show
			when={
				props.bracket && (canFinalize() || spoilerToggle() || canCompactify())
			}
		>
			<div class={styles.toolbar}>
				{canFinalize() ? (
					<LinkButton
						// keeps the selected bracket, which the page reads from the search params
						to={`/to/${tournament().ctx.id}/brackets/finalize${location.search}`}
						testId="finalize-tournament-button"
						icon={<Stamp />}
						size="small"
					>
						<span class={styles.finalizeLabelLong}>
							{t("tournament:actions.finalize.button")}
						</span>
						<span class={styles.finalizeLabelShort}>
							{t("tournament:actions.finalize.action")}
						</span>
					</LinkButton>
				) : null}
				{spoilerToggle()}
				{canCompactify() ? <CompactifyButton /> : null}
			</div>
		</Show>
	);
}

/** Organizer's controls of an unstarted bracket: how many teams are in and what blocks starting it, next to preparing maps and starting. */
function OrganizerBracketBar(props: {
	bracket: BracketType;
	bracketIdx: number;
}) {
	const tournament = useTournament();
	const user = useUser();
	const isHydrated = useHydrated();

	const showsStatus = () =>
		tournament().regularCheckInStartInThePast &&
		tournament().bracketsMeta[props.bracketIdx].enoughTeams;
	const showsMapPreparer = () => !props.bracket.canBeStarted && isHydrated();

	const abDivisionsStartError = () =>
		getAbDivisionsStartError(props.bracket, tournament());
	const participantsCount = () =>
		props.bracket.participantTournamentTeamIds.length;
	const totalTeamsAvailableForTheBracket = () =>
		tournament().eligibleTeamsCountOfBracket(props.bracketIdx);
	const checkedOutCount = () =>
		totalTeamsAvailableForTheBracket() - participantsCount();
	const hasCheckIn = () =>
		props.bracket.isStartingBracket || props.bracket.requiresCheckIn;
	const checkedInTeamsCount = () =>
		props.bracket.participantTournamentTeamIds.filter(
			(teamId) => !props.bracket.teamsPendingCheckIn?.includes(teamId),
		).length;

	return (
		<Show
			when={
				props.bracket.preview &&
				tournament().isOrganizer(user()) &&
				(showsStatus() || showsMapPreparer())
			}
		>
			<div class={styles.organizerBar}>
				{showsStatus() ? (
					<div class={styles.organizerBarStatus}>
						<div class="font-semi-bold">
							{hasCheckIn()
								? `${checkedInTeamsCount()}/${totalTeamsAvailableForTheBracket()} teams checked in`
								: checkedOutCount() > 0
									? `${participantsCount()} teams (${checkedOutCount()} checked out)`
									: `${participantsCount()} teams`}
						</div>
						{!props.bracket.canBeStarted ? (
							<BracketStartSchedule
								bracket={props.bracket}
								bracketIdx={props.bracketIdx}
							/>
						) : null}
					</div>
				) : null}
				<div class={styles.organizerBarActions}>
					{showsMapPreparer() ? (
						// Error Boundary because preparing maps is optional, so no need to make the whole page inaccessible if it fails
						<Errored fallback={null}>
							<MapPreparer
								bracket={props.bracket}
								bracketIdx={props.bracketIdx}
							/>
						</Errored>
					) : null}
					{showsStatus() && props.bracket.canBeStarted ? (
						tournament().isDraft ? (
							<DraftBracketStartPopover />
						) : (
							<BracketStarter
								bracket={props.bracket}
								bracketIdx={props.bracketIdx}
								isDisabled={Boolean(abDivisionsStartError())}
							/>
						)
					) : null}
				</div>
			</div>
		</Show>
	);
}

const ORGANIZER_BAR_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
	weekday: "short",
	hour: "numeric",
	minute: "numeric",
};

/** When the bracket's check-in opens and when it can be started, or that it waits for teams from its source brackets. */
function BracketStartSchedule(props: {
	bracket: BracketType;
	bracketIdx: number;
}) {
	const tournament = useTournament();

	const now = () => new Date();
	const startTime = () =>
		props.bracket.isStartingBracket
			? tournament().ctx.startsAt
			: props.bracket.startTime;

	const checkInStartsAt = () =>
		!props.bracket.isStartingBracket && props.bracket.requiresCheckIn
			? tournament().bracketCheckInStartsAt(props.bracketIdx)
			: null;

	return (
		<Show
			when={startTime() && startTime()! > now() ? startTime() : null}
			fallback={
				<div class={styles.organizerBarSchedule}>
					Teams pending from the source brackets
				</div>
			}
		>
			{(shownStartTime) => (
				<div class={styles.organizerBarSchedule}>
					{checkInStartsAt() && checkInStartsAt()! > now() ? (
						<span>
							Check-in opens{" "}
							<VenueLocaleTime
								date={checkInStartsAt()!}
								options={ORGANIZER_BAR_TIME_OPTIONS}
								venueTimezone={tournament().venue?.timezone}
								inline
							/>
						</span>
					) : null}
					<span>
						Can be started{" "}
						<VenueLocaleTime
							date={shownStartTime()}
							options={ORGANIZER_BAR_TIME_OPTIONS}
							venueTimezone={tournament().venue?.timezone}
							inline
						/>
					</span>
				</div>
			)}
		</Show>
	);
}

function CompactifyButton() {
	const { t } = useTranslation(["common", "tournament"]);
	const { bracketExpanded, setBracketExpanded } = useBracketExpanded();

	return (
		<SendouButton
			onClick={() => {
				setBracketExpanded(!bracketExpanded());
			}}
			variant="minimal"
			size="miniscule"
			class={styles.compactifyButton}
			icon={bracketExpanded() ? <EyeOff /> : <Eye />}
		>
			{bracketExpanded()
				? t("tournament:bracket.compactify")
				: t("common:actions.showAll")}
		</SendouButton>
	);
}
