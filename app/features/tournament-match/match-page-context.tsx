import type { JSX } from "@solidjs/web";
import { type Accessor, createContext, createMemo, useContext } from "solid-js";
import { TAB_KEYS } from "~/components/match-page/MatchTabs";
import type { LoggedInUser } from "~/features/auth/core/user";
import { useUser } from "~/features/auth/core/user";
import { useTournament } from "~/features/tournament/tournament-context";
import * as PickBan from "~/features/tournament-bracket/core/PickBan";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { tournamentTeamToActiveRosterUserIds } from "~/features/tournament-bracket/tournament-bracket-utils";
import { useMutation } from "~/hooks/useMutation";
import * as mutations from "./api/tournament-match-mutations";
import type {
	TournamentMatchQueryData,
	TournamentMatchReportedWeapons,
} from "./api/tournament-match-queries";
import * as LeagueScheduling from "./core/LeagueScheduling";
import { matchIsLocked, resolveJoinInfo } from "./tournament-match-utils";

/** The set of the match page (`queries.tournamentMatchDetails`) with its reported weapons (`queries.tournamentMatchReportedWeapons`). */
export type TournamentMatchData = TournamentMatchQueryData & {
	reportedWeapons: TournamentMatchReportedWeapons;
};

/** The tournament wide lite team (resolved seed) plus the roster and map pool the match query ships for its two teams. */
export type MatchPageTeam = NonNullable<ReturnType<Tournament["teamById"]>> &
	Pick<TournamentMatchData["teams"][number], "members" | "mapPool">;

type MatchTabKey = (typeof TAB_KEYS)[keyof typeof TAB_KEYS];

type MatchPageMapListEntry = NonNullable<
	TournamentMatchData["mapList"]
>[number];

interface MatchPageState {
	teams: [MatchPageTeam | null, MatchPageTeam | null];
	scores: [number, number];
	scoreSum: number;
	currentMap: MatchPageMapListEntry | undefined;
	tabs: MatchTabKey[];
	teamsMissingActiveRoster: string[];
	turnOfResult: ReturnType<typeof PickBan.turnOf>;
	isPickBanStep: boolean;
	/** The viewer may report or undo a score of the set right now. */
	canReportScore: boolean;
	matchIsLocked: boolean;
	waitingForPreviousMatch: boolean;
	/** The viewer's team of the set when they play for one. */
	ownTeamId: number | null;
	joinPool: string | null;
	joinPass: string | null;
}

type MatchPageContextValue = {
	data: TournamentMatchData;
	/** The tournament and set the mutations act on. */
	ref: Accessor<{ tournamentId: number; matchId: number }>;
	mutations: MatchPageMutations;
} & { [K in keyof MatchPageState]: Accessor<MatchPageState[K]> };

type MatchPageMutations = ReturnType<typeof useMatchPageMutations>;

const MatchPageContext = createContext<MatchPageContextValue | null>(null);

export function MatchPageProvider(props: {
	data: TournamentMatchData;
	children: JSX.Element;
}) {
	const tournament = useTournament();
	const user = useUser();
	// created here, as most of them change the tabs they are called from
	const pageMutations = useMatchPageMutations();

	const state = createMemo(() =>
		resolveMatchPageState({
			data: props.data,
			tournament: tournament(),
			user: user(),
		}),
	);

	const value: MatchPageContextValue = {
		get data() {
			return props.data;
		},
		ref: () => ({
			tournamentId: tournament().ctx.id,
			matchId: props.data.match.id,
		}),
		mutations: pageMutations,
		teams: () => state().teams,
		scores: () => state().scores,
		scoreSum: () => state().scoreSum,
		currentMap: () => state().currentMap,
		tabs: () => state().tabs,
		teamsMissingActiveRoster: () => state().teamsMissingActiveRoster,
		turnOfResult: () => state().turnOfResult,
		isPickBanStep: () => state().isPickBanStep,
		canReportScore: () => state().canReportScore,
		matchIsLocked: () => state().matchIsLocked,
		waitingForPreviousMatch: () => state().waitingForPreviousMatch,
		ownTeamId: () => state().ownTeamId,
		joinPool: () => state().joinPool,
		joinPass: () => state().joinPass,
	};

	return <MatchPageContext value={value}>{props.children}</MatchPageContext>;
}

/** The match page's derived state; every field but `data` and `mutations` is an accessor. */
export function useMatch() {
	const ctx = useContext(MatchPageContext);
	if (!ctx) {
		throw new Error("useMatch must be used within MatchPageProvider");
	}
	return ctx;
}

function useMatchPageMutations() {
	return {
		reportScore: useMutation(mutations.reportScore),
		undoReportScore: useMutation(mutations.undoReportScore),
		setActiveRoster: useMutation(mutations.setActiveRoster),
		updateReportedScore: useMutation(mutations.updateReportedScore),
		banPick: useMutation(mutations.banPick),
		reopenMatch: useMutation(mutations.reopenMatch),
		endSet: useMutation(mutations.endSet),
		acceptProposal: useMutation(mutations.acceptProposal),
		rejectReschedule: useMutation(mutations.rejectReschedule),
		requestTo: useMutation(mutations.requestTo),
		clearToRequest: useMutation(mutations.clearToRequest),
	};
}

function resolveMatchPageState({
	data,
	tournament,
	user,
}: {
	data: TournamentMatchData;
	tournament: Tournament;
	user: LoggedInUser | undefined;
}): MatchPageState {
	const opponentOneId = data.match.opponentOne?.id;
	const opponentTwoId = data.match.opponentTwo?.id;

	const teamById = (tournamentTeamId: number | null | undefined) => {
		if (!tournamentTeamId) return null;

		const team = tournament.teamById(tournamentTeamId);
		const withRoster = data.teams.find((t) => t.id === tournamentTeamId);
		if (!team || !withRoster) return null;

		return {
			...team,
			members: withRoster.members,
			mapPool: withRoster.mapPool,
		};
	};

	const teams: [MatchPageTeam | null, MatchPageTeam | null] = [
		teamById(opponentOneId),
		teamById(opponentTwoId),
	];
	const [teamOne, teamTwo] = teams;

	const scores: [number, number] = [
		data.match.opponentOne?.score ?? 0,
		data.match.opponentTwo?.score ?? 0,
	];
	const scoreSum = scores[0] + scores[1];

	const currentMap = data.mapList?.filter((m) => !m.bannedByTournamentTeamId)[
		scoreSum
	];

	const teamsMissingActiveRoster = resolveTeamsMissingActiveRoster(
		teams,
		tournament.minMembersPerTeam,
	);

	const turnOfResult =
		teamOne && teamTwo && data.match.roundMaps && !data.matchIsOver
			? PickBan.turnOf({
					results: data.results,
					maps: data.match.roundMaps,
					teams: [
						{ id: teamOne.id, seed: teamOne.seed },
						{ id: teamTwo.id, seed: teamTwo.seed },
					],
					mapList: data.mapList,
					pickBanEventCount: data.pickBanEventCount,
					matchId: data.match.id,
				})
			: null;
	const isPickBanStep =
		turnOfResult !== null && teamsMissingActiveRoster.length === 0;

	const isParticipant = data.match.players.some((p) => p.id === user?.id);
	const hasReportedMaps = data.results.length > 0;

	const lockedForCast = matchIsLocked({
		tournament,
		matchId: data.match.id,
		scores,
	});

	const waitingForPreviousMatch = data.match.status === "PENDING";
	const leagueBlocksPlay = LeagueScheduling.blocksPlay(data.schedule.phase);

	const joinInfo = resolveMatchJoinInfo({ tournament, data, teams });

	const canReportScore = resolveCanReportScore({
		tournament,
		user,
		teams,
		isParticipant,
		matchIsOver: data.matchIsOver,
		waitingForPreviousMatch,
	});

	const tabs = resolveVisibleTabs({
		canReportScore,
		canReportWeapons:
			isParticipant && tournament.weaponReportingOpen && hasReportedMaps,
		hasCurrentMap: Boolean(currentMap),
		hasMapNotes: data.hasMapNotes && Boolean(teamOne && teamTwo),
		hasMissingActiveRoster: teamsMissingActiveRoster.length > 0,
		hasReportedMaps,
		hasPickBanEvents: data.pickBanEventCount > 0,
		isPickBanStep,
		isAdminEligible:
			tournament.isOrganizerOrStreamer(user) && !tournament.ctx.isFinalized,
		leagueBlocksPlay,
		hasScheduleBoard:
			data.schedule.canSeeBoard &&
			LeagueScheduling.isBoardOpen(data.schedule.phase),
		lockedForCast,
		waitingForPreviousMatch,
	});

	return {
		teams,
		scores,
		scoreSum,
		currentMap,
		tabs,
		teamsMissingActiveRoster,
		turnOfResult,
		isPickBanStep,
		canReportScore,
		matchIsLocked: lockedForCast,
		waitingForPreviousMatch,
		ownTeamId: data.schedule.ownTeamId,
		joinPool: joinInfo?.pool ?? null,
		joinPass: joinInfo?.pass ?? null,
	};
}

function resolveVisibleTabs({
	canReportScore,
	canReportWeapons,
	hasCurrentMap,
	hasMapNotes,
	hasMissingActiveRoster,
	hasReportedMaps,
	hasPickBanEvents,
	isPickBanStep,
	isAdminEligible,
	leagueBlocksPlay,
	hasScheduleBoard,
	lockedForCast,
	waitingForPreviousMatch,
}: {
	canReportScore: boolean;
	canReportWeapons: boolean;
	hasCurrentMap: boolean;
	/** The viewer has map notes of the current map. */
	hasMapNotes: boolean;
	hasMissingActiveRoster: boolean;
	hasReportedMaps: boolean;
	hasPickBanEvents: boolean;
	isPickBanStep: boolean;
	isAdminEligible: boolean;
	leagueBlocksPlay: boolean;
	hasScheduleBoard: boolean;
	lockedForCast: boolean;
	waitingForPreviousMatch: boolean;
}): MatchTabKey[] {
	const tabs: MatchTabKey[] = [TAB_KEYS.ROSTERS];

	if (hasScheduleBoard) {
		tabs.push(TAB_KEYS.SCHEDULE);
	}
	if (
		!leagueBlocksPlay &&
		!waitingForPreviousMatch &&
		(isPickBanStep ||
			(canReportScore &&
				hasCurrentMap &&
				!hasMissingActiveRoster &&
				!lockedForCast) ||
			canReportWeapons)
	) {
		tabs.push(TAB_KEYS.ACTION);
	}
	if (hasMapNotes && hasCurrentMap) {
		tabs.push(TAB_KEYS.NOTES);
	}
	if (isAdminEligible) {
		tabs.push(TAB_KEYS.ADMIN);
	}
	// over with no reports nor pick/ban events = drop-out / forfeit, no results to show
	if (hasReportedMaps || hasPickBanEvents) {
		tabs.push(TAB_KEYS.RESULT);
	}

	return tabs;
}

// from the match query's data, as the tournament query's bracket data can be stale on the
// client (revalidation aborted mid-flight, skipped by same-tournament navigations) and hide the action tab
function resolveCanReportScore({
	tournament,
	user,
	teams,
	isParticipant,
	matchIsOver,
	waitingForPreviousMatch,
}: {
	tournament: Tournament;
	user: LoggedInUser | undefined;
	teams: [MatchPageTeam | null, MatchPageTeam | null];
	isParticipant: boolean;
	matchIsOver: boolean;
	waitingForPreviousMatch: boolean;
}) {
	const [teamOne, teamTwo] = teams;
	if (!teamOne || !teamTwo) return false;
	if (waitingForPreviousMatch || matchIsOver) return false;

	return isParticipant || tournament.canReportAnyScore(user);
}

function resolveMatchJoinInfo({
	tournament,
	data,
	teams,
}: {
	tournament: Tournament;
	data: TournamentMatchData;
	teams: [MatchPageTeam | null, MatchPageTeam | null];
}): { pool: string; pass: string } | null {
	if (!data.canJoin) return null;

	const [teamOne, teamTwo] = teams;
	if (!teamOne || !teamTwo) return null;

	return resolveJoinInfo({
		tournament,
		teams: [teamOne, teamTwo],
		bracketContext: data.bracketContext,
	});
}

function resolveTeamsMissingActiveRoster(
	teams: [MatchPageTeam | null, MatchPageTeam | null],
	minMembersPerTeam: number,
): string[] {
	return teams
		.filter((team): team is MatchPageTeam => team !== null)
		.filter(
			(team) => !tournamentTeamToActiveRosterUserIds(team, minMembersPerTeam),
		)
		.map((team) => team.name);
}
