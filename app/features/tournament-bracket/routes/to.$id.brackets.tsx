import {
	Check,
	Eye,
	EyeOff,
	Map as MapIcon,
	ShieldMinus,
	ShieldPlus,
	Stamp,
	UserCheck,
} from "lucide-react";
import * as React from "react";
import { ErrorBoundary } from "react-error-boundary";
import { useTranslation } from "react-i18next";
import {
	Outlet,
	useLoaderData,
	useLocation,
	useNavigationType,
	useOutletContext,
	useRevalidator,
} from "react-router";
import { Alert } from "~/components/Alert";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { VenueLocaleTime } from "~/components/VenueLocaleTime";
import { useUser } from "~/features/auth/core/user";
import { useTopicRevalidation } from "~/features/chat/chat-hooks";
import { TOURNAMENT } from "~/features/tournament/tournament-constants";
import {
	TournamentProvider,
	useTournament,
} from "~/features/tournament/tournament-context";
import { MatchStationsProvider } from "~/features/tournament-stations/match-stations-context";
import { tournamentStationsChannel } from "~/features/tournament-stations/tournament-stations-utils";
import { useHydrated } from "~/hooks/useHydrated";
import { useIsomorphicLayoutEffect } from "~/hooks/useIsomorphicLayoutEffect";
import { MOBILE_LAYOUT_QUERY } from "~/hooks/useLayoutSize";
import { useSearchParam } from "~/modules/search-params/hooks";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	useBracketExpanded,
	useTournamentPreparedMaps,
} from "../../tournament/routes/to.$id";
import { action } from "../actions/to.$id.brackets.server";
import { Bracket } from "../components/Bracket";
import { useBracketSpoilerCensor } from "../components/Bracket/useBracketSpoilerCensor";
import { BracketCheckIn } from "../components/BracketCheckIn";
import { BracketMapListDialog } from "../components/BracketMapListDialog";
import * as AbDivisions from "../core/AbDivisions";
import type { Bracket as BracketType } from "../core/Bracket";
import type { MatchExitGroupsById } from "../core/Bracket/Bracket";
import * as PreparedMaps from "../core/PreparedMaps";
import * as Progression from "../core/Progression";
import type { Tournament } from "../core/Tournament";
import {
	loader,
	type TournamentBracketsLoaderData,
} from "../loaders/to.$id.brackets.server";
import { tournamentBracketsSearchParams } from "../tournament-bracket-search-params";
import {
	tournamentBracketChannel,
	tournamentChannel,
} from "../tournament-bracket-utils";
import styles from "./to.$id.brackets.module.css";

export { action, loader };

export const handle: SendouRouteHandle = {
	mainBreakout: true,
};

export default function TournamentBracketsPage() {
	const data = useLoaderData<TournamentBracketsLoaderData>();
	const layoutTournament = useTournament();

	const tournament = React.useMemo(
		() =>
			data.bracket
				? layoutTournament.withBrackets([data.bracket], {
						participatedUsers: data.participatedUserIds,
						streams: data.streams,
					})
				: layoutTournament,
		[layoutTournament, data.bracket, data.participatedUserIds, data.streams],
	);

	return (
		<TournamentProvider tournament={tournament}>
			<MatchStationsProvider value={data.matchStations}>
				<TournamentBracketsView />
			</MatchStationsProvider>
		</TournamentProvider>
	);
}

function TournamentBracketsView() {
	const { t } = useTranslation(["common", "tournament"]);
	const tournament = useTournament();
	const data = useLoaderData<TournamentBracketsLoaderData>();
	const ctx = useOutletContext();

	useScrollToMatchOnLoad();

	const bracket = tournament.bracketByIdx(data.bracketIdx);
	useRevalidateOnUnknownTeams(bracket);

	useTopicRevalidation(
		tournamentChannel(tournament.ctx.id),
		!tournament.ctx.isFinalized,
	);
	// own room per bracket (and group) so another's live scores do not make this view refetch
	useTopicRevalidation(
		tournamentBracketChannel({
			tournamentId: tournament.ctx.id,
			bracketIdx: data.bracketIdx,
			groupId: data.groupId,
		}),
		!tournament.ctx.isFinalized,
	);
	useTopicRevalidation(
		tournamentStationsChannel(tournament.ctx.id),
		tournament.isLan && !tournament.ctx.isFinalized,
	);

	// "WAITING_FOR_BRACKET" so that the team is also told ahead of time when the check-in opens
	const bracketCheckInIdx =
		(data.teamProgressStatus?.type === "CHECKIN" ||
			data.teamProgressStatus?.type === "WAITING_FOR_BRACKET") &&
		typeof data.teamProgressStatus.bracketIdx === "number"
			? data.teamProgressStatus.bracketIdx
			: null;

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

		if (tournament.regularCheckInStartInThePast) {
			return t("tournament:bracket.waiting.checkin", {
				count: TOURNAMENT.ENOUGH_TEAMS_TO_START,
			});
		}

		return t("tournament:bracket.waiting", {
			count: TOURNAMENT.ENOUGH_TEAMS_TO_START,
		});
	};

	const teamsSourceText = (bracketToDescribe: BracketType) => {
		const progression = tournament.ctx.settings.bracketProgression;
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

	return (
		<div>
			<Outlet context={ctx} />
			{bracketCheckInIdx !== null ? (
				<div className="stack horizontal mb-4 items-center">
					<BracketCheckIn bracketIdx={bracketCheckInIdx} />
				</div>
			) : null}
			<BracketTabs
				loadedBracketIdx={data.bracketIdx}
				divisionIdx={data.divisionIdx}
				actions={
					<BracketToolbar
						bracket={bracket}
						bracketIdx={data.bracketIdx}
						spoilerToggle={
							censored ? (
								<SendouButton
									onClick={revealSpoiler}
									icon={<ShieldMinus />}
									variant="minimal"
									size="small"
								>
									{t("common:spoilerFree.showResults")}
								</SendouButton>
							) : canToggle ? (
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
				{bracket ? (
					<BracketTabContent
						bracket={bracket}
						bracketIdx={data.bracketIdx}
						groupId={data.groupId}
						exitGroups={data.exitGroups}
						waitingForTeamsText={waitingForTeamsText}
						teamsSourceText={teamsSourceText}
					/>
				) : null}
			</BracketTabs>
		</div>
	);
}

/** Location state accepted by the brackets page (e.g. from the match page's "Back to bracket" link). */
export interface BracketsPageState {
	/** If set, the referenced match is scrolled into view on load. */
	scrollToMatchId?: number;
}

/** Returning from a match page (or following the header status indicator) lands at that match's spot in the bracket instead of the top: where the bracket was left if the match shows there, otherwise centered on the match. */
function useScrollToMatchOnLoad() {
	const location = useLocation();
	const navigationType = useNavigationType();
	const scrollToMatchId = (location.state as BracketsPageState | null)
		?.scrollToMatchId;

	// location.key: following the same link again while on the page scrolls again
	useIsomorphicLayoutEffect(() => {
		// back/forward and reload restore where the user left off instead
		if (navigationType === "POP") return;
		if (typeof scrollToMatchId !== "number") return;

		// links carrying the state set `preventScrollReset`, the window is ours to position
		const match = document.querySelector(
			`[data-match-id="${scrollToMatchId}"]`,
		);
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
	}, [scrollToMatchId, location.key, navigationType]);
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
function useRevalidateOnUnknownTeams(bracket: BracketType | null) {
	const { revalidate } = useRevalidator();
	const hasUnknownTeams =
		bracket?.participantTournamentTeamIds.some(
			(teamId) => !bracket.tournament.teamById(teamId),
		) ?? false;

	React.useEffect(() => {
		if (hasUnknownTeams) revalidate();
	}, [hasUnknownTeams, revalidate]);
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

function BracketStarter({
	bracket,
	bracketIdx,
	isDisabled,
}: {
	bracket: BracketType;
	bracketIdx: number;
	isDisabled?: boolean;
}) {
	const [dialogOpen, setDialogOpen] = React.useState(false);
	const isHydrated = useHydrated();

	const close = React.useCallback(() => {
		setDialogOpen(false);
	}, []);

	return (
		<>
			{isHydrated && dialogOpen ? (
				<BracketMapListDialog
					close={close}
					bracket={bracket}
					bracketIdx={bracketIdx}
				/>
			) : null}
			<SendouButton
				variant="outlined"
				size="small"
				data-testid="finalize-bracket-button"
				onClick={() => setDialogOpen(true)}
				isDisabled={isDisabled}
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

function MapPreparer({
	bracket,
	bracketIdx,
}: {
	bracket: BracketType;
	bracketIdx: number;
}) {
	const [dialogOpen, setDialogOpen] = React.useState(false);
	const isHydrated = useHydrated();
	const prepared = useTournamentPreparedMaps();
	const tournament = useTournament();

	const hasPreparedMaps = Boolean(
		PreparedMaps.resolvePreparedForTheBracket({
			bracketIdx,
			preparedByBracket: prepared,
			tournament,
		}),
	);

	const close = React.useCallback(() => {
		setDialogOpen(false);
	}, []);

	return (
		<>
			{isHydrated && dialogOpen ? (
				<BracketMapListDialog
					close={close}
					bracket={bracket}
					bracketIdx={bracketIdx}
					isPreparing
				/>
			) : null}
			<div className="stack sm horizontal items-center">
				{hasPreparedMaps ? (
					<Check
						className="color-success w-6"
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
 * Only the bracket the loader shipped is rendered; switching navigates to load the new one, the previous
 * staying up until it arrives. A league switches only within the loader's division.
 */
function BracketTabs({
	loadedBracketIdx,
	divisionIdx,
	actions,
	children,
}: {
	loadedBracketIdx: number;
	divisionIdx: number | null;
	actions: React.ReactNode;
	children: React.ReactNode;
}) {
	const tournament = useTournament();
	const [, setIdxParam] = useSearchParam(tournamentBracketsSearchParams, "idx");

	const visibleBrackets = tournament.visibleBracketsMetaOfDivision(divisionIdx);

	const bracketNameForTab = (name: string) => name.replace("bracket", "");

	return (
		<SendouTabs
			selectedKey={String(loadedBracketIdx)}
			onSelectionChange={(key) => setIdxParam(Number(key))}
		>
			<SendouTabList actions={actions}>
				{visibleBrackets.map((bracket) => (
					<SendouTab
						key={bracket.name}
						id={String(bracket.idx)}
						number={tournament.teamsCountOfBracket(bracket.idx)}
					>
						{bracketNameForTab(bracket.name)}
					</SendouTab>
				))}
			</SendouTabList>
			{visibleBrackets.map((bracket) => (
				<SendouTabPanel key={bracket.idx} id={String(bracket.idx)}>
					{children}
				</SendouTabPanel>
			))}
		</SendouTabs>
	);
}

function BracketTabContent({
	bracket,
	bracketIdx,
	groupId,
	exitGroups,
	waitingForTeamsText,
	teamsSourceText,
}: {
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
			<AbDivisionsImbalanceAlert bracket={bracket} />
			{tournament.bracketsMeta[bracketIdx].enoughTeams ? (
				<Bracket
					bracket={bracket}
					bracketIdx={bracketIdx}
					groupId={groupId}
					exitGroups={exitGroups}
				/>
			) : (
				<div>
					<div className="text-center text-lg font-semi-bold text-lighter mt-6">
						{waitingForTeamsText(bracket, bracketIdx)}
					</div>
					{bracket.sources ? (
						<div className="text-center text-sm font-semi-bold text-lighter mt-2">
							{teamsSourceText(bracket)}
						</div>
					) : null}
					{bracket.requiresCheckIn ? (
						<div className="text-center text-sm font-semi-bold text-lighter mt-2 text-warning">
							Bracket requires check-in{" "}
							{bracket.startTime ? (
								<span>
									(open{" "}
									<VenueLocaleTime
										date={tournament.bracketCheckInStartsAt(bracketIdx)!}
										to={bracket.startTime}
										options={{
											hour: "numeric",
											minute: "numeric",
											weekday: "long",
										}}
										venueTimezone={tournament.venue?.timezone}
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

function AbDivisionsImbalanceAlert({ bracket }: { bracket: BracketType }) {
	const tournament = useTournament();
	const user = useUser();

	if (
		!bracket.preview ||
		!tournament.isOrganizer(user) ||
		!tournament.regularCheckInHasEnded
	) {
		return null;
	}

	const abDivisionsStartError = getAbDivisionsStartError(bracket, tournament);
	if (!abDivisionsStartError) {
		return null;
	}

	return (
		<div className="stack items-center mb-4">
			<Alert variation="WARNING">
				<div data-testid="ab-divisions-imbalance-alert">
					{abDivisionsStartError}
				</div>
			</Alert>
		</div>
	);
}

/**
 * Controls of the shown bracket in the tab row, so they take no room from it: the organizer's of an unstarted bracket
 * (how many teams are in and what blocks starting it behind a chip, preparing maps, starting), finalizing,
 * the spoiler toggle and hiding the finished rounds.
 */
function BracketToolbar({
	bracket,
	bracketIdx,
	spoilerToggle,
}: {
	bracket: BracketType | null;
	bracketIdx: number;
	spoilerToggle: React.ReactNode;
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const user = useUser();
	const location = useLocation();
	const isHydrated = useHydrated();

	const isOrganizerOfPreview = Boolean(
		bracket?.preview && tournament.isOrganizer(user),
	);
	const showsStatus =
		isOrganizerOfPreview &&
		tournament.regularCheckInStartInThePast &&
		tournament.bracketsMeta[bracketIdx].enoughTeams;
	const showsMapPreparer =
		isOrganizerOfPreview && !bracket?.canBeStarted && isHydrated;
	const showsStarter = showsStatus && bracket?.canBeStarted;
	const canFinalize = tournament.canFinalize(user);
	const canCompactify =
		bracket &&
		bracket.type !== "round_robin" &&
		!bracket.preview &&
		tournament.bracketsMeta[bracketIdx].enoughTeams;

	if (
		!bracket ||
		(!showsStatus &&
			!showsMapPreparer &&
			!canFinalize &&
			!spoilerToggle &&
			!canCompactify)
	) {
		return null;
	}

	const abDivisionsStartError = showsStarter
		? getAbDivisionsStartError(bracket, tournament)
		: null;

	return (
		<div className={styles.toolbar}>
			{showsStatus ? (
				<BracketTeamsStatus bracket={bracket} bracketIdx={bracketIdx} />
			) : null}
			{showsMapPreparer ? (
				// Error Boundary because preparing maps is optional, so no need to make the whole page inaccessible if it fails
				<ErrorBoundary fallback={null}>
					<MapPreparer bracket={bracket} bracketIdx={bracketIdx} />
				</ErrorBoundary>
			) : null}
			{showsStarter ? (
				tournament.isDraft ? (
					<DraftBracketStartPopover />
				) : (
					<BracketStarter
						bracket={bracket}
						bracketIdx={bracketIdx}
						isDisabled={Boolean(abDivisionsStartError)}
					/>
				)
			) : null}
			{canFinalize ? (
				<LinkButton
					// keeps the selected bracket, which the loader reads from the search params
					to={{ pathname: "finalize", search: location.search }}
					testId="finalize-tournament-button"
					icon={<Stamp />}
					size="small"
				>
					{t("tournament:actions.finalize.button")}
				</LinkButton>
			) : null}
			{spoilerToggle}
			{canCompactify ? <CompactifyButton /> : null}
		</div>
	);
}

/** Organizer's chip of how many teams are in an unstarted bracket, opening to when it can be started. */
function BracketTeamsStatus({
	bracket,
	bracketIdx,
}: {
	bracket: BracketType;
	bracketIdx: number;
}) {
	const tournament = useTournament();

	const participantsCount = bracket.participantTournamentTeamIds.length;
	const totalTeamsAvailableForTheBracket =
		tournament.eligibleTeamsCountOfBracket(bracketIdx);
	const checkedOutCount = totalTeamsAvailableForTheBracket - participantsCount;
	const hasCheckIn = bracket.isStartingBracket || bracket.requiresCheckIn;
	const checkedInTeamsCount = bracket.participantTournamentTeamIds.filter(
		(teamId) => !bracket.teamsPendingCheckIn?.includes(teamId),
	).length;

	const chipText = hasCheckIn
		? `${checkedInTeamsCount}/${totalTeamsAvailableForTheBracket}`
		: String(participantsCount);
	const statusText = hasCheckIn
		? `${checkedInTeamsCount}/${totalTeamsAvailableForTheBracket} teams checked in`
		: checkedOutCount > 0
			? `${participantsCount} teams (${checkedOutCount} checked out)`
			: `${participantsCount} teams`;

	return (
		<SendouPopover
			popoverClassName={styles.statusPopover}
			trigger={
				<SendouButton
					variant="outlined"
					size="small"
					icon={<UserCheck />}
					aria-label={statusText}
					data-testid="bracket-teams-status"
				>
					{chipText}
				</SendouButton>
			}
		>
			<div className="font-semi-bold">{statusText}</div>
			{!bracket.canBeStarted ? (
				<BracketStartSchedule bracket={bracket} bracketIdx={bracketIdx} />
			) : null}
		</SendouPopover>
	);
}

const SCHEDULE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
	weekday: "short",
	hour: "numeric",
	minute: "numeric",
};

/** When the bracket's check-in opens and when it can be started, or that it waits for teams from its source brackets. */
function BracketStartSchedule({
	bracket,
	bracketIdx,
}: {
	bracket: BracketType;
	bracketIdx: number;
}) {
	const tournament = useTournament();

	const now = new Date();
	const startTime = bracket.isStartingBracket
		? tournament.ctx.startsAt
		: bracket.startTime;

	if (!startTime || startTime <= now) {
		return (
			<div className={styles.schedule}>
				Teams pending from the source brackets
			</div>
		);
	}

	const checkInStartsAt =
		!bracket.isStartingBracket && bracket.requiresCheckIn
			? tournament.bracketCheckInStartsAt(bracketIdx)
			: null;

	return (
		<div className={styles.schedule}>
			{checkInStartsAt && checkInStartsAt > now ? (
				<span>
					Check-in opens{" "}
					<VenueLocaleTime
						date={checkInStartsAt}
						options={SCHEDULE_TIME_OPTIONS}
						venueTimezone={tournament.venue?.timezone}
						inline
					/>
				</span>
			) : null}
			<span>
				Can be started{" "}
				<VenueLocaleTime
					date={startTime}
					options={SCHEDULE_TIME_OPTIONS}
					venueTimezone={tournament.venue?.timezone}
					inline
				/>
			</span>
		</div>
	);
}

function CompactifyButton() {
	const { bracketExpanded, setBracketExpanded } = useBracketExpanded();

	return (
		<SendouButton
			onClick={() => {
				setBracketExpanded(!bracketExpanded);
			}}
			variant="minimal"
			size="miniscule"
			className={styles.compactifyButton}
			icon={bracketExpanded ? <EyeOff /> : <Eye />}
		>
			{bracketExpanded ? "Compactify" : "Show all"}
		</SendouButton>
	);
}
