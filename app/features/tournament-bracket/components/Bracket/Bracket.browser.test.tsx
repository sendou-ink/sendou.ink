import type { JSX } from "@solidjs/web";
import { createSignal } from "solid-js";
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	onTestFinished,
	test,
	vi,
} from "vitest";
import { page } from "vitest/browser";
import { FUSE_STICKY_FOOTER_SELECTOR } from "~/components/fuse/Fuse";
import {
	TournamentLayoutContext,
	TournamentProvider,
} from "~/features/tournament/tournament-context";
import type { BracketData } from "~/features/tournament-bracket/core/engine/types";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import { render, renderByNavigation } from "~/utils/test-render";
import type { Bracket as BracketType } from "../../core/Bracket";
import * as Tiebreakers from "../../core/Bracket/Tiebreakers";
import { bracketScrollPositionPersisted } from "../../tournament-bracket-persisted";
import { EliminationBracketSide } from "./Elimination";
import { Bracket } from "./index";
import { RoundRobinBracket } from "./RoundRobin";
import { SwissBracket } from "./Swiss";

const CAST_ACCOUNT = {
	platform: "TWITCH",
	account: "caster",
	name: "Caster",
} as const;

type QueueEntryStub = typeof CAST_ACCOUNT & {
	isOnStream: boolean;
	isHeld: boolean;
};

const mockTournament = {
	ctx: {
		id: 1,
		name: "Test Tournament",
		isFinalized: 0,
		castAccounts: [CAST_ACCOUNT],
		teams: [
			{
				id: 1,
				name: "Team Alpha",
				seed: 1,
				members: [{ userId: 1, username: "Player1" }],
				droppedOut: 0,
			},
			{
				id: 2,
				name: "Team Beta",
				seed: 2,
				members: [{ userId: 2, username: "Player2" }],
				droppedOut: 0,
			},
			{
				id: 3,
				name: "Team Gamma",
				seed: 3,
				members: [{ userId: 3, username: "Player3" }],
				droppedOut: 0,
			},
			{
				id: 4,
				name: "Team Delta",
				seed: 4,
				members: [{ userId: 4, username: "Player4" }],
				droppedOut: 0,
			},
			{
				id: 5,
				name: "Team Epsilon",
				seed: 5,
				members: [{ userId: 5, username: "Player5" }],
				droppedOut: 0,
			},
			{
				id: 6,
				name: "Team Zeta",
				seed: 6,
				members: [{ userId: 6, username: "Player6" }],
				droppedOut: 0,
			},
			{
				id: 7,
				name: "Team Eta",
				seed: 7,
				members: [{ userId: 7, username: "Player7" }],
				droppedOut: 0,
			},
			{
				id: 8,
				name: "Team Theta",
				seed: 8,
				members: [{ userId: 8, username: "Player8" }],
				droppedOut: 0,
			},
		],
		settings: {
			bracketProgression: [
				{
					name: "Main Bracket",
					type: "double_elimination",
					requiresCheckIn: false,
					settings: {},
				},
			],
		},
		bracketProgressionOverrides: [],
	},
	participatedUserIds: [1, 2, 3, 4, 5, 6, 7, 8],
	streamingParticipantIds: [],
	brackets: [],
	bracketsMeta: [],
	bracketMetaByIdx: () => null,
	isLeague: false,
	teamById: (id: number) =>
		mockTournament.ctx.teams.find((t) => t.id === id) ?? null,
	teamMemberOfByUser: () => null,
	isOrganizer: vi.fn(() => false),
	isMatchHeldForCast: () => false,
	castChannelOfMatch: () => null,
	publicStreamQueueEntryByMatchId: vi.fn(
		(_matchId: number): QueueEntryStub | undefined => undefined,
	),
};

function createSingleEliminationData(): BracketData {
	return {
		stage: [
			{
				id: 1,
				name: "Main Bracket",
				number: 1,
				type: "single_elimination",
				settings: {},
			},
		],
		group: [{ id: 1, number: 1, stageId: 1 }],
		round: [
			{
				id: 1,
				groupId: 1,
				number: 1,
				stageId: 1,
				section: "winners",
				maps: { count: 3, type: "BEST_OF", pickBan: null },
			},
			{
				id: 2,
				groupId: 1,
				number: 2,
				stageId: 1,
				section: "winners",
				maps: { count: 3, type: "BEST_OF", pickBan: null },
			},
			{
				id: 3,
				groupId: 1,
				number: 3,
				stageId: 1,
				section: "winners",
				maps: { count: 5, type: "BEST_OF", pickBan: null },
			},
		],
		match: [
			{
				id: 1,
				number: 1,
				stageId: 1,
				groupId: 1,
				roundId: 1,
				opponent1: { id: 1, score: 2 },
				opponent2: { id: 8, score: 0 },
				winnerSide: "opponent1",
			},
			{
				id: 2,
				number: 2,
				stageId: 1,
				groupId: 1,
				roundId: 1,
				opponent1: { id: 4, score: 2 },
				opponent2: { id: 5, score: 1 },
				winnerSide: "opponent1",
			},
			{
				id: 3,
				number: 3,
				stageId: 1,
				groupId: 1,
				roundId: 1,
				opponent1: { id: 3, score: 0 },
				opponent2: { id: 6, score: 2 },
				winnerSide: "opponent2",
			},
			{
				id: 4,
				number: 4,
				stageId: 1,
				groupId: 1,
				roundId: 1,
				opponent1: { id: 2, score: 2 },
				opponent2: { id: 7, score: 0 },
				winnerSide: "opponent1",
			},
			{
				id: 5,
				number: 1,
				stageId: 1,
				groupId: 1,
				roundId: 2,
				opponent1: { id: 1, score: 2 },
				opponent2: { id: 4, score: 1 },
				winnerSide: "opponent1",
			},
			{
				id: 6,
				number: 2,
				stageId: 1,
				groupId: 1,
				roundId: 2,
				opponent1: { id: 6, score: 1 },
				opponent2: { id: 2, score: 2 },
				winnerSide: "opponent2",
			},
			{
				id: 7,
				number: 1,
				stageId: 1,
				groupId: 1,
				roundId: 3,
				opponent1: { id: 1 },
				opponent2: { id: 2 },
				winnerSide: null,
			},
		],
	};
}

function createByeHeavySingleEliminationData(): BracketData {
	return {
		stage: [
			{
				id: 1,
				name: "Main Bracket",
				number: 1,
				type: "single_elimination",
				settings: {},
			},
		],
		group: [{ id: 1, number: 1, stageId: 1 }],
		round: [
			{
				id: 1,
				groupId: 1,
				number: 1,
				stageId: 1,
				section: "winners",
				maps: { count: 3, type: "BEST_OF", pickBan: null },
			},
			{
				id: 2,
				groupId: 1,
				number: 2,
				stageId: 1,
				section: "winners",
				maps: { count: 3, type: "BEST_OF", pickBan: null },
			},
			{
				id: 3,
				groupId: 1,
				number: 3,
				stageId: 1,
				section: "winners",
				maps: { count: 5, type: "BEST_OF", pickBan: null },
			},
		],
		match: [
			// Round 1 - 5 teams in a bracket of 8, only one match is played
			{
				id: 1,
				number: 1,
				stageId: 1,
				groupId: 1,
				roundId: 1,
				opponent1: { id: 1 },
				opponent2: null,
				winnerSide: null,
			},
			{
				id: 2,
				number: 2,
				stageId: 1,
				groupId: 1,
				roundId: 1,
				opponent1: { id: 4, score: 1 },
				opponent2: { id: 5, score: 1 },
				winnerSide: null,
			},
			{
				id: 3,
				number: 3,
				stageId: 1,
				groupId: 1,
				roundId: 1,
				opponent1: { id: 2 },
				opponent2: null,
				winnerSide: null,
			},
			{
				id: 4,
				number: 4,
				stageId: 1,
				groupId: 1,
				roundId: 1,
				opponent1: { id: 3 },
				opponent2: null,
				winnerSide: null,
			},
			// Round 2 - Semis
			{
				id: 5,
				number: 1,
				stageId: 1,
				groupId: 1,
				roundId: 2,
				opponent1: { id: 1 },
				opponent2: { id: null },
				winnerSide: null,
			},
			{
				id: 6,
				number: 2,
				stageId: 1,
				groupId: 1,
				roundId: 2,
				opponent1: { id: 2 },
				opponent2: { id: 3 },
				winnerSide: null,
			},
			// Round 3 - Finals
			{
				id: 7,
				number: 1,
				stageId: 1,
				groupId: 1,
				roundId: 3,
				opponent1: { id: null },
				opponent2: { id: null },
				winnerSide: null,
			},
		],
	};
}

function createDoubleEliminationData(): BracketData {
	return {
		stage: [
			{
				id: 1,
				name: "Main Bracket",
				number: 1,
				type: "double_elimination",
				settings: {},
			},
		],
		group: [{ id: 1, number: 1, stageId: 1 }],
		round: [
			{
				id: 1,
				groupId: 1,
				number: 1,
				stageId: 1,
				section: "winners",
				maps: { count: 3, type: "BEST_OF", pickBan: null },
			},
			{
				id: 2,
				groupId: 1,
				number: 1,
				stageId: 1,
				section: "finals",
				maps: { count: 5, type: "BEST_OF", pickBan: null },
			},
			{
				id: 3,
				groupId: 1,
				number: 1,
				stageId: 1,
				section: "losers",
				maps: { count: 3, type: "BEST_OF", pickBan: null },
			},
			{
				id: 4,
				groupId: 1,
				number: 2,
				stageId: 1,
				section: "losers",
				maps: { count: 5, type: "BEST_OF", pickBan: null },
			},
		],
		match: [
			{
				id: 1,
				number: 1,
				stageId: 1,
				groupId: 1,
				roundId: 1,
				opponent1: { id: 1, score: 2 },
				opponent2: { id: 4, score: 0 },
				winnerSide: "opponent1",
			},
			{
				id: 2,
				number: 2,
				stageId: 1,
				groupId: 1,
				roundId: 1,
				opponent1: { id: 2, score: 2 },
				opponent2: { id: 3, score: 1 },
				winnerSide: "opponent1",
			},
			{
				id: 3,
				number: 1,
				stageId: 1,
				groupId: 1,
				roundId: 2,
				opponent1: { id: 1 },
				opponent2: { id: 2 },
				winnerSide: null,
			},
			{
				id: 4,
				number: 1,
				stageId: 1,
				groupId: 1,
				roundId: 3,
				opponent1: { id: 4, score: 1 },
				opponent2: { id: 3, score: 2 },
				winnerSide: "opponent2",
			},
			{
				id: 5,
				number: 1,
				stageId: 1,
				groupId: 1,
				roundId: 4,
				opponent1: { id: 3 },
				opponent2: { id: null },
				winnerSide: null,
			},
		],
	};
}

function createRoundRobinData(): BracketData {
	return {
		stage: [
			{
				id: 1,
				name: "Group Stage",
				number: 1,
				type: "round_robin",
				settings: { groupCount: 2 },
			},
		],
		group: [
			{ id: 1, number: 1, stageId: 1 },
			{ id: 2, number: 2, stageId: 1 },
		],
		round: [
			{
				id: 1,
				groupId: 1,
				number: 1,
				stageId: 1,
				section: null,
				maps: { count: 3, type: "BEST_OF", pickBan: null },
			},
			{
				id: 2,
				groupId: 1,
				number: 2,
				stageId: 1,
				section: null,
				maps: { count: 3, type: "BEST_OF", pickBan: null },
			},
			{
				id: 3,
				groupId: 1,
				number: 3,
				stageId: 1,
				section: null,
				maps: { count: 3, type: "BEST_OF", pickBan: null },
			},
			{
				id: 4,
				groupId: 2,
				number: 1,
				stageId: 1,
				section: null,
				maps: { count: 3, type: "BEST_OF", pickBan: null },
			},
			{
				id: 5,
				groupId: 2,
				number: 2,
				stageId: 1,
				section: null,
				maps: { count: 3, type: "BEST_OF", pickBan: null },
			},
			{
				id: 6,
				groupId: 2,
				number: 3,
				stageId: 1,
				section: null,
				maps: { count: 3, type: "BEST_OF", pickBan: null },
			},
		],
		match: [
			{
				id: 1,
				number: 1,
				stageId: 1,
				groupId: 1,
				roundId: 1,
				opponent1: { id: 1, score: 2 },
				opponent2: { id: 2, score: 0 },
				winnerSide: "opponent1",
			},
			{
				id: 2,
				number: 2,
				stageId: 1,
				groupId: 1,
				roundId: 2,
				opponent1: { id: 1, score: 2 },
				opponent2: { id: 3, score: 1 },
				winnerSide: "opponent1",
			},
			{
				id: 3,
				number: 3,
				stageId: 1,
				groupId: 1,
				roundId: 3,
				opponent1: { id: 2 },
				opponent2: { id: 3 },
				winnerSide: null,
			},
			{
				id: 4,
				number: 1,
				stageId: 1,
				groupId: 2,
				roundId: 4,
				opponent1: { id: 4, score: 2 },
				opponent2: { id: 5, score: 1 },
				winnerSide: "opponent1",
			},
			{
				id: 5,
				number: 2,
				stageId: 1,
				groupId: 2,
				roundId: 5,
				opponent1: { id: 4 },
				opponent2: { id: 6 },
				winnerSide: null,
			},
			{
				id: 6,
				number: 3,
				stageId: 1,
				groupId: 2,
				roundId: 6,
				opponent1: { id: 5 },
				opponent2: { id: 6 },
				winnerSide: null,
			},
		],
	};
}

function createSwissData(): BracketData {
	return {
		stage: [
			{
				id: 1,
				name: "Swiss Stage",
				number: 1,
				type: "swiss",
				settings: { groupCount: 1 },
			},
		],
		group: [{ id: 1, number: 1, stageId: 1 }],
		round: [
			{
				id: 1,
				groupId: 1,
				number: 1,
				stageId: 1,
				section: null,
				maps: { count: 3, type: "BEST_OF", pickBan: null },
			},
			{
				id: 2,
				groupId: 1,
				number: 2,
				stageId: 1,
				section: null,
				maps: { count: 3, type: "BEST_OF", pickBan: null },
			},
			{
				id: 3,
				groupId: 1,
				number: 3,
				stageId: 1,
				section: null,
				maps: { count: 3, type: "BEST_OF", pickBan: null },
			},
		],
		match: [
			{
				id: 1,
				number: 1,
				stageId: 1,
				groupId: 1,
				roundId: 1,
				opponent1: { id: 1, score: 2 },
				opponent2: { id: 8, score: 0 },
				winnerSide: "opponent1",
			},
			{
				id: 2,
				number: 2,
				stageId: 1,
				groupId: 1,
				roundId: 1,
				opponent1: { id: 2, score: 2 },
				opponent2: { id: 7, score: 1 },
				winnerSide: "opponent1",
			},
			{
				id: 3,
				number: 3,
				stageId: 1,
				groupId: 1,
				roundId: 1,
				opponent1: { id: 3, score: 1 },
				opponent2: { id: 6, score: 2 },
				winnerSide: "opponent2",
			},
			{
				id: 4,
				number: 4,
				stageId: 1,
				groupId: 1,
				roundId: 1,
				opponent1: { id: 4, score: 0 },
				opponent2: { id: 5, score: 2 },
				winnerSide: "opponent2",
			},
			{
				id: 5,
				number: 1,
				stageId: 1,
				groupId: 1,
				roundId: 2,
				opponent1: { id: 1 },
				opponent2: { id: 2 },
				winnerSide: null,
			},
			{
				id: 6,
				number: 2,
				stageId: 1,
				groupId: 1,
				roundId: 2,
				opponent1: { id: 5 },
				opponent2: { id: 6 },
				winnerSide: null,
			},
		],
	};
}

function createLargeSingleEliminationData(options?: {
	ongoingRoundIdx?: number;
}): BracketData {
	const { ongoingRoundIdx } = options ?? {};

	return {
		stage: [
			{
				id: 1,
				name: "Main Bracket",
				number: 1,
				type: "single_elimination",
				settings: {},
			},
		],
		group: [{ id: 1, number: 1, stageId: 1 }],
		round: [
			{
				id: 1,
				groupId: 1,
				number: 1,
				stageId: 1,
				section: "winners",
				maps: { count: 3, type: "BEST_OF", pickBan: null },
			},
			{
				id: 2,
				groupId: 1,
				number: 2,
				stageId: 1,
				section: "winners",
				maps: { count: 3, type: "BEST_OF", pickBan: null },
			},
			{
				id: 3,
				groupId: 1,
				number: 3,
				stageId: 1,
				section: "winners",
				maps: { count: 3, type: "BEST_OF", pickBan: null },
			},
			{
				id: 4,
				groupId: 1,
				number: 4,
				stageId: 1,
				section: "winners",
				maps: { count: 5, type: "BEST_OF", pickBan: null },
			},
		],
		match: [
			// Round 1 - 8 matches (all completed unless ongoingRoundIdx === 0)
			{
				id: 1,
				number: 1,
				stageId: 1,
				groupId: 1,
				roundId: 1,
				opponent1: { id: 1, score: ongoingRoundIdx === 0 ? 1 : 2 },
				opponent2: { id: 8, score: ongoingRoundIdx === 0 ? 1 : 0 },
				winnerSide: ongoingRoundIdx === 0 ? null : "opponent1",
			},
			{
				id: 2,
				number: 2,
				stageId: 1,
				groupId: 1,
				roundId: 1,
				opponent1: { id: 2, score: 2 },
				opponent2: { id: 7, score: 0 },
				winnerSide: "opponent1",
			},
			{
				id: 3,
				number: 3,
				stageId: 1,
				groupId: 1,
				roundId: 1,
				opponent1: { id: 3, score: 2 },
				opponent2: { id: 6, score: 1 },
				winnerSide: "opponent1",
			},
			{
				id: 4,
				number: 4,
				stageId: 1,
				groupId: 1,
				roundId: 1,
				opponent1: { id: 4, score: 2 },
				opponent2: { id: 5, score: 0 },
				winnerSide: "opponent1",
			},
			// Round 2 - 4 matches (all completed unless ongoingRoundIdx === 1)
			{
				id: 5,
				number: 1,
				stageId: 1,
				groupId: 1,
				roundId: 2,
				opponent1: { id: 1, score: ongoingRoundIdx === 1 ? 1 : 2 },
				opponent2: { id: 2, score: 1 },
				winnerSide: ongoingRoundIdx === 1 ? null : "opponent1",
			},
			{
				id: 6,
				number: 2,
				stageId: 1,
				groupId: 1,
				roundId: 2,
				opponent1: { id: 3, score: 1 },
				opponent2: { id: 4, score: 2 },
				winnerSide: "opponent2",
			},
			// Round 3 - Semifinals (completed unless ongoingRoundIdx === 2)
			{
				id: 7,
				number: 1,
				stageId: 1,
				groupId: 1,
				roundId: 3,
				opponent1: { id: 1, score: ongoingRoundIdx === 2 ? 1 : 2 },
				opponent2: { id: 4, score: ongoingRoundIdx === 2 ? 1 : 0 },
				winnerSide: ongoingRoundIdx === 2 ? null : "opponent1",
			},
			// Round 4 - Finals (ongoing by default)
			{
				id: 8,
				number: 1,
				stageId: 1,
				groupId: 1,
				roundId: 4,
				opponent1: { id: 1 },
				opponent2: { id: 4 },
				winnerSide: null,
			},
		],
	};
}

function createMockBracket(
	type: "single_elimination" | "double_elimination" | "round_robin" | "swiss",
	data: BracketData,
): BracketType {
	return {
		id: 1,
		idx: 0,
		preview: false,
		data,
		type,
		name: "Main Bracket",
		canBeStarted: false,
		tournament: mockTournament as any,
		settings: type === "swiss" ? { roundCount: 3 } : null,
		sources: undefined,
		previewSeeding: undefined,
		createdAt: null,
		requiresCheckIn: false,
		startTime: null,
		simulatedMatch: () => undefined,
		matchExitDestinations: () => new Map(),
		liveStandings: mockLiveStandings(data),
		tiebreakers: Tiebreakers.forStage(type),
		participantTournamentTeamIds: [1, 2, 3, 4, 5, 6, 7, 8],
	} as unknown as BracketType;
}

/** Mirrors what the real implementation returns for a bracket where no match has finished yet: every participant, in seed order, with blank stats. */
function mockLiveStandings(data: BracketData) {
	return data.group.flatMap((group) => {
		const teamIds = new Set<number>();
		for (const match of data.match) {
			if (match.groupId !== group.id) continue;

			if (match.opponent1?.id) teamIds.add(match.opponent1.id);
			if (match.opponent2?.id) teamIds.add(match.opponent2.id);
		}

		return Array.from(teamIds)
			.map((id) => mockTournament.ctx.teams.find((team) => team.id === id)!)
			.filter(Boolean)
			.sort((a, b) => a.seed - b.seed)
			.map((team, i) => ({
				team,
				placement: i + 1,
				groupId: group.id,
				stats: {
					setWins: 0,
					setLosses: 0,
					mapWins: 0,
					mapLosses: 0,
					koCount: 0,
					winsAgainstTied: 0,
					lossesAgainstTied: 0,
				},
			}));
	});
}

// the rounds of a side side by side, below 600px they are pages (see "Round pager")
beforeEach(async () => {
	await page.viewport(1280, 800);
});

function renderWithRouter(ui: () => JSX.Element) {
	return render(ui, { wrapper: TournamentContexts });
}

/** What the tournament layout provides: the tournament and its bracket expanded state. */
function TournamentContexts(props: { children: JSX.Element }) {
	return (
		<TournamentProvider tournament={mockTournament as unknown as Tournament}>
			<TournamentLayoutContext
				value={{
					bracketExpanded: () => true,
					setBracketExpanded: vi.fn(),
					preparedMaps: () => undefined,
					vods: () => [],
				}}
			>
				{props.children}
			</TournamentLayoutContext>
		</TournamentProvider>
	);
}

describe("Single Elimination Bracket", () => {
	test("renders single elimination bracket with rounds", async () => {
		const data = createSingleEliminationData();
		const bracket = createMockBracket("single_elimination", data);

		const screen = await renderWithRouter(() => (
			<EliminationBracketSide bracket={bracket} type="single" isExpanded />
		));

		// 8-team bracket has Round 1, Semis, Finals
		await expect.element(screen.getByText("Round 1")).toBeVisible();
		await expect.element(screen.getByText("Semis")).toBeVisible();
		await expect.element(screen.getByText("Finals")).toBeVisible();
	});

	test("renders team names in matches", async () => {
		const data = createSingleEliminationData();
		const bracket = createMockBracket("single_elimination", data);

		const screen = await renderWithRouter(() => (
			<EliminationBracketSide bracket={bracket} type="single" isExpanded />
		));

		await expect.element(screen.getByText("Team Alpha").first()).toBeVisible();
		await expect.element(screen.getByText("Team Beta").first()).toBeVisible();
		await expect.element(screen.getByText("Team Gamma").first()).toBeVisible();
		await expect.element(screen.getByText("Team Delta").first()).toBeVisible();
	});

	test("renders match scores", async () => {
		const data = createSingleEliminationData();
		const bracket = createMockBracket("single_elimination", data);

		const screen = await renderWithRouter(() => (
			<EliminationBracketSide bracket={bracket} type="single" isExpanded />
		));

		const scores = screen.container.querySelectorAll(
			'[data-testid="match-score"]',
		);
		expect(scores.length).toBeGreaterThan(0);
	});

	test("marks only the winner of each decided match", async () => {
		const data = createSingleEliminationData();
		const bracket = createMockBracket("single_elimination", data);

		const screen = await renderWithRouter(() => (
			<EliminationBracketSide bracket={bracket} type="single" isExpanded />
		));

		const winnerIds = Array.from(
			screen.container.querySelectorAll<HTMLElement>("[data-winner]"),
		).map((row) => Number(row.dataset.participantId));

		expect(winnerIds).toEqual([1, 4, 6, 2, 1, 2]);
	});

	test("renders match identifiers with round and number", async () => {
		const data = createSingleEliminationData();
		const bracket = createMockBracket("single_elimination", data);

		const screen = await renderWithRouter(() => (
			<EliminationBracketSide bracket={bracket} type="single" isExpanded />
		));

		await expect.element(screen.getByText("1.1")).toBeVisible();
		await expect.element(screen.getByText("1.2")).toBeVisible();
	});

	test("hides early completed rounds when isExpanded is false", async () => {
		const data = createLargeSingleEliminationData();
		const bracket = createMockBracket("single_elimination", data);

		const screen = await renderWithRouter(() => (
			<EliminationBracketSide
				bracket={bracket}
				type="single"
				isExpanded={false}
			/>
		));

		// Round 1 and Round 2 should be hidden (completed, not in last 2)
		const round1Elements = screen.container.querySelectorAll(
			'[data-round-id="1"]',
		);
		const round2Elements = screen.container.querySelectorAll(
			'[data-round-id="2"]',
		);
		expect(round1Elements.length).toBe(0);
		expect(round2Elements.length).toBe(0);

		// Semis and Finals should be visible (last 2 rounds)
		await expect.element(screen.getByText("Semis")).toBeVisible();
		await expect.element(screen.getByText("Finals")).toBeVisible();
	});

	test("always shows at least last 2 rounds when isExpanded is false", async () => {
		const data = createLargeSingleEliminationData();
		const bracket = createMockBracket("single_elimination", data);

		const screen = await renderWithRouter(() => (
			<EliminationBracketSide
				bracket={bracket}
				type="single"
				isExpanded={false}
			/>
		));

		const roundColumns = screen.container.querySelectorAll(
			'[data-testid="round-column"]',
		);
		expect(roundColumns.length).toBe(2);
	});

	test("shows all rounds when isExpanded is true", async () => {
		const data = createLargeSingleEliminationData();
		const bracket = createMockBracket("single_elimination", data);

		const screen = await renderWithRouter(() => (
			<EliminationBracketSide bracket={bracket} type="single" isExpanded />
		));

		await expect.element(screen.getByText("Round 1")).toBeVisible();
		await expect.element(screen.getByText("Round 2")).toBeVisible();
		await expect.element(screen.getByText("Semis")).toBeVisible();
		await expect.element(screen.getByText("Finals")).toBeVisible();
	});

	test("compacts first round when fewer than half of its matches are played", async () => {
		const data = createByeHeavySingleEliminationData();
		const bracket = createMockBracket("single_elimination", data);

		const screen = await renderWithRouter(() => (
			<EliminationBracketSide bracket={bracket} type="single" isExpanded />
		));

		// one slot per round 2 match instead of one per potential round 1 match
		const firstRoundMatchWrappers = screen.container.querySelectorAll(
			'[data-round-id="1"] :is([data-testid="match-wrapper"], [data-testid="match-bye"])',
		);
		expect(firstRoundMatchWrappers.length).toBe(2);

		// played match connects to its destination with a straight line
		const straightLines = screen.container.querySelectorAll(
			'[data-round-id="1"] [data-line-type="straight"]',
		);
		expect(straightLines.length).toBeGreaterThan(0);

		await expect.element(screen.getByText("Team Delta")).toBeVisible();
		await expect.element(screen.getByText("Team Epsilon")).toBeVisible();
	});

	test("does not compact first round when at least half of its matches are played", async () => {
		const data = createSingleEliminationData();
		const bracket = createMockBracket("single_elimination", data);

		const screen = await renderWithRouter(() => (
			<EliminationBracketSide bracket={bracket} type="single" isExpanded />
		));

		const firstRoundMatchWrappers = screen.container.querySelectorAll(
			'[data-round-id="1"] :is([data-testid="match-wrapper"], [data-testid="match-bye"])',
		);
		expect(firstRoundMatchWrappers.length).toBe(4);
	});

	test("shows early round with ongoing match even when isExpanded is false", async () => {
		const data = createLargeSingleEliminationData({ ongoingRoundIdx: 0 });
		const bracket = createMockBracket("single_elimination", data);

		const screen = await renderWithRouter(() => (
			<EliminationBracketSide
				bracket={bracket}
				type="single"
				isExpanded={false}
			/>
		));

		// Round 1 should be visible because it has an ongoing match
		await expect.element(screen.getByText("Round 1")).toBeVisible();
	});
});

describe("Collapsed rounds", () => {
	test("stands in for the rounds hidden as finished and shows them when pressed", async () => {
		const data = createLargeSingleEliminationData();
		const bracket = createMockBracket("single_elimination", data);
		const onExpand = vi.fn();

		const screen = await renderWithRouter(() => (
			<EliminationBracketSide
				bracket={bracket}
				type="single"
				isExpanded={false}
				onExpand={onExpand}
			/>
		));

		await screen.getByTestId("collapsed-rounds").click();

		expect(onExpand).toHaveBeenCalledOnce();
	});

	test("is not shown when every round is", async () => {
		const data = createLargeSingleEliminationData();
		const bracket = createMockBracket("single_elimination", data);

		const screen = await renderWithRouter(() => (
			<EliminationBracketSide bracket={bracket} type="single" isExpanded />
		));

		expect(
			screen.container.querySelector('[data-testid="collapsed-rounds"]'),
		).toBeNull();
	});
});

describe("Bracket canvas", () => {
	const scrollMemoryKeyOf = (bracket: BracketType) =>
		`${bracket.tournament.ctx.id}-0-${bracket.data.group[0]?.id}`;

	// the view remembers where it was left on unmount, which would leak into the next test
	const forgetView = () => {
		const bracket = createMockBracket(
			"single_elimination",
			createLargeSingleEliminationData(),
		);
		PersistedState.writeMapEntry(
			bracketScrollPositionPersisted,
			scrollMemoryKeyOf(bracket),
			null,
		);
	};
	beforeEach(forgetView);
	afterEach(forgetView);

	const renderCanvas = (bracket: BracketType) =>
		renderWithRouter(() => (
			<MainLikeContainer>
				<Bracket bracket={bracket} bracketIdx={0} />
			</MainLikeContainer>
		));

	test("keeps clear of the sticky ad on a page reached by a link", async () => {
		const ad = document.body.appendChild(createStickyAd());
		// the breakout container is the tournament layout's, there before the page is
		document.body.dataset.mainBreakout = "true";
		onTestFinished(() => {
			ad.remove();
			delete document.body.dataset.mainBreakout;
		});
		const bracket = createMockBracket(
			"single_elimination",
			createSingleEliminationData(),
		);

		const screen = await renderByNavigation(
			() => <Bracket bracket={bracket} bracketIdx={0} />,
			{ wrapper: TournamentContexts },
		);

		await expect
			.poll(() => {
				const canvas = screen.container.querySelector<HTMLElement>(
					'[style*="--sticky-footer-ad-height"]',
				);

				return Number.parseFloat(
					canvas?.style.getPropertyValue("--sticky-footer-ad-height") ?? "0",
				);
			})
			.toBeGreaterThanOrEqual(90);
	});

	test("shows no controls for a bracket that fits at 100%", async () => {
		await page.viewport(1280, 800);
		const bracket = createMockBracket(
			"single_elimination",
			createSingleEliminationData(),
		);

		const screen = await renderCanvas(bracket);

		await expect.element(screen.getByTestId("brackets-viewer")).toBeVisible();
		await expect
			.element(screen.getByTestId("bracket-canvas-controls"))
			.not.toBeInTheDocument();
	});

	test("opens a bracket that fits at 60% or more zoomed out to fit", async () => {
		await page.viewport(1280, 420);
		const bracket = createMockBracket(
			"single_elimination",
			createLargeSingleEliminationData(),
		);

		const screen = await renderCanvas(bracket);

		const zoomLabel = screen.getByTestId("bracket-zoom-reset");
		await expect.element(zoomLabel).toBeVisible();
		const percent = Number.parseInt(zoomLabel.element().textContent ?? "", 10);
		expect(percent).toBeGreaterThanOrEqual(60);
		expect(percent).toBeLessThan(100);
		await expect
			.element(screen.getByTestId("bracket-minimap"))
			.not.toBeInTheDocument();
	});

	test("opens a bracket too big to fit readably at 100% with a minimap that moves the view", async () => {
		await page.viewport(1280, 280);
		const bracket = createMockBracket(
			"single_elimination",
			createLargeSingleEliminationData(),
		);

		const screen = await renderCanvas(bracket);

		await expect
			.element(screen.getByTestId("bracket-zoom-reset"))
			.toHaveTextContent("100%");
		const minimap = screen.getByTestId("bracket-minimap");
		await expect.element(minimap).toBeVisible();

		const box = minimap.element().getBoundingClientRect();
		minimap.element().dispatchEvent(
			new PointerEvent("pointerdown", {
				bubbles: true,
				clientX: box.left + box.width / 2,
				clientY: box.bottom - 5,
				pointerId: 1,
			}),
		);

		const scroller = screen.getByTestId("brackets-viewer").element();
		await expect.poll(() => scroller.scrollTop).toBeGreaterThan(0);
	});

	test("zoom buttons step through the levels and the percentage resets to 100%", async () => {
		await page.viewport(1280, 280);
		const bracket = createMockBracket(
			"single_elimination",
			createLargeSingleEliminationData(),
		);

		const screen = await renderCanvas(bracket);
		const zoomLabel = screen.getByTestId("bracket-zoom-reset");
		await expect.element(zoomLabel).toHaveTextContent("100%");

		await screen.getByRole("button", { name: "Zoom out" }).click();
		await expect.element(zoomLabel).toHaveTextContent("90%");

		await screen.getByRole("button", { name: "Zoom in" }).click();
		await screen.getByRole("button", { name: "Zoom in" }).click();
		await expect.element(zoomLabel).toHaveTextContent("110%");

		await zoomLabel.click();
		await expect.element(zoomLabel).toHaveTextContent("100%");
	});

	test("below 600px no controls show even when the bracket pokes out of its box", async () => {
		await page.viewport(375, 800);
		const bracket = createMockBracket(
			"single_elimination",
			createLargeSingleEliminationData(),
		);

		const screen = await renderCanvas(bracket);
		const scroller = screen.getByTestId("brackets-viewer").element();
		const content = scroller.querySelector<HTMLElement>("[data-bracket-zoom]")!;
		content.style.marginBlockEnd = "-400px";
		await new Promise((resolve) =>
			requestAnimationFrame(() => requestAnimationFrame(resolve)),
		);

		await expect
			.element(screen.getByTestId("bracket-canvas-controls"))
			.not.toBeInTheDocument();
		expect(
			roundStrip(screen.container).getBoundingClientRect().width,
		).toBeGreaterThan(200);
	});

	test("restores the zoom the bracket was left at", async () => {
		await page.viewport(1280, 280);
		const bracket = createMockBracket(
			"single_elimination",
			createLargeSingleEliminationData(),
		);
		PersistedState.writeMapEntry(
			bracketScrollPositionPersisted,
			scrollMemoryKeyOf(bracket),
			{ left: 0, top: 0, windowY: 0, zoom: 0.5 },
		);

		const screen = await renderCanvas(bracket);

		await expect
			.element(screen.getByTestId("bracket-zoom-reset"))
			.toHaveTextContent("50%");
	});
});

describe("Round pager", () => {
	beforeEach(async () => {
		await page.viewport(375, 800);
	});

	test("opens at the round being played, the rounds before it plain lists", async () => {
		const data = createLargeSingleEliminationData({ ongoingRoundIdx: 1 });
		const bracket = createMockBracket("single_elimination", data);

		const screen = await renderWithRouter(() => (
			<MainLikeContainer>
				<EliminationBracketSide bracket={bracket} type="single" isExpanded />
			</MainLikeContainer>
		));

		await expect
			.poll(() => roundIdsBeforeFocus(screen.container))
			.toEqual(["1"]);
		expect(roundStrip(screen.container).scrollLeft).toBeGreaterThan(0);
	});

	test("opens at the round being played on a page reached by a link", async () => {
		const data = createLargeSingleEliminationData({ ongoingRoundIdx: 1 });
		const bracket = createMockBracket("single_elimination", data);

		const screen = await renderByNavigation(
			() => (
				<MainLikeContainer>
					<EliminationBracketSide bracket={bracket} type="single" isExpanded />
				</MainLikeContainer>
			),
			{ wrapper: TournamentContexts },
		);

		await expect
			.poll(() => roundStrip(screen.container).scrollLeft)
			.toBeGreaterThan(0);
		expect(roundIdsBeforeFocus(screen.container)).toEqual(["1"]);
	});

	test("goes back to the first round when the finished rounds are hidden and shown again", async () => {
		const data = createLargeSingleEliminationData({ ongoingRoundIdx: 2 });
		const bracket = createMockBracket("single_elimination", data);

		const screen = await renderWithRouter(() => (
			<MainLikeContainer>
				<ExpandToggle bracket={bracket} />
			</MainLikeContainer>
		));
		await expect
			.poll(() => roundIdsBeforeFocus(screen.container))
			.toEqual(["1", "2"]);

		await screen.getByRole("button", { name: "Toggle" }).click();
		await expect.poll(() => roundIdsBeforeFocus(screen.container)).toEqual([]);
		await screen.getByRole("button", { name: "Toggle" }).click();

		await expect.poll(() => pagerRoundColumns(screen.container).length).toBe(4);
		expect(roundIdsBeforeFocus(screen.container)).toEqual([]);
		expect(roundStrip(screen.container).scrollLeft).toBe(0);
	});

	test("a swipe settling on another round lines the tree up from it", async () => {
		const data = createLargeSingleEliminationData({ ongoingRoundIdx: 1 });
		const bracket = createMockBracket("single_elimination", data);

		const screen = await renderWithRouter(() => (
			<MainLikeContainer>
				<EliminationBracketSide bracket={bracket} type="single" isExpanded />
			</MainLikeContainer>
		));
		await expect
			.poll(() => roundIdsBeforeFocus(screen.container))
			.toEqual(["1"]);

		const strip = roundStrip(screen.container);
		strip.scrollTo({
			left: 2 * pagerRoundColumns(screen.container)[0]!.offsetWidth,
		});

		await expect
			.poll(() => roundIdsBeforeFocus(screen.container))
			.toEqual(["1", "2"]);
	});
});

/** Hides and shows the finished rounds like the Compactify button does. */
function ExpandToggle(props: { bracket: BracketType }) {
	const [isExpanded, setIsExpanded] = createSignal(true);

	return (
		<>
			<button type="button" onClick={() => setIsExpanded(!isExpanded())}>
				Toggle
			</button>
			<EliminationBracketSide
				bracket={props.bracket}
				type="single"
				isExpanded={isExpanded()}
			/>
		</>
	);
}

/** Stands in for the ad Fuse appends to `<body>`. */
function createStickyAd() {
	const ad = document.createElement("div");
	ad.className = FUSE_STICKY_FOOTER_SELECTOR.slice(1);
	ad.style.height = "90px";

	return ad;
}

/** A query container as wide as the screen like `<main>`, which the strip's columns size against (`cqw`); the test root shrinks to fit its content. */
function MainLikeContainer(props: { children: JSX.Element }) {
	return (
		<div style={{ width: "100vw", "container-type": "inline-size" }}>
			{props.children}
		</div>
	);
}

function pagerRoundColumns(container: Element) {
	return Array.from(
		container.querySelectorAll<HTMLElement>('[data-testid="round-column"]'),
	);
}

function roundStrip(container: Element) {
	return pagerRoundColumns(container)[0]!.parentElement!;
}

function roundIdsBeforeFocus(container: Element) {
	return pagerRoundColumns(container)
		.filter((column) => column.dataset.beforeFocus !== undefined)
		.map((column) => column.dataset.roundId);
}

describe("Double Elimination Bracket", () => {
	test("renders winners bracket side", async () => {
		const data = createDoubleEliminationData();
		const bracket = createMockBracket("double_elimination", data);

		const screen = await renderWithRouter(() => (
			<EliminationBracketSide bracket={bracket} type="winners" isExpanded />
		));

		await expect.element(screen.getByText("Grand Finals")).toBeVisible();
	});

	test("renders losers bracket side", async () => {
		const data = createDoubleEliminationData();
		const bracket = createMockBracket("double_elimination", data);

		const screen = await renderWithRouter(() => (
			<EliminationBracketSide bracket={bracket} type="losers" isExpanded />
		));

		// Small 4-team losers bracket has LB Semis and LB Finals
		await expect.element(screen.getByText("LB Semis")).toBeVisible();
	});

	test("renders team names in winners bracket", async () => {
		const data = createDoubleEliminationData();
		const bracket = createMockBracket("double_elimination", data);

		const screen = await renderWithRouter(() => (
			<EliminationBracketSide bracket={bracket} type="winners" isExpanded />
		));

		await expect.element(screen.getByText("Team Alpha").first()).toBeVisible();
		await expect.element(screen.getByText("Team Beta").first()).toBeVisible();
	});

	test("renders match headers with GF prefix for grand finals", async () => {
		const data = createDoubleEliminationData();
		const bracket = createMockBracket("double_elimination", data);

		const screen = await renderWithRouter(() => (
			<EliminationBracketSide bracket={bracket} type="winners" isExpanded />
		));

		const headerBoxTexts = Array.from(
			screen.container.querySelectorAll('[data-testid="match-header-box"]'),
		).map((headerBox) => headerBox.textContent);
		expect(headerBoxTexts.some((text) => text?.includes("GF"))).toBe(true);
		expect(headerBoxTexts.some((text) => text?.includes("1.1"))).toBe(true);
	});
});

describe("Round Robin Bracket", () => {
	test("renders group headers", async () => {
		const data = createRoundRobinData();
		const bracket = createMockBracket("round_robin", data);

		const screen = await renderWithRouter(() => (
			<RoundRobinBracket bracket={bracket} />
		));

		await expect.element(screen.getByText("Group A")).toBeVisible();
		await expect.element(screen.getByText("Group B")).toBeVisible();
	});

	test("renders round headers within groups", async () => {
		const data = createRoundRobinData();
		const bracket = createMockBracket("round_robin", data);

		const screen = await renderWithRouter(() => (
			<RoundRobinBracket bracket={bracket} />
		));

		const round1Headers = screen.getByText("Round 1");
		await expect.element(round1Headers.first()).toBeVisible();
	});

	test("renders teams in group matches", async () => {
		const data = createRoundRobinData();
		const bracket = createMockBracket("round_robin", data);

		const screen = await renderWithRouter(() => (
			<RoundRobinBracket bracket={bracket} />
		));

		await expect.element(screen.getByText("Team Alpha").first()).toBeVisible();
		await expect.element(screen.getByText("Team Beta").first()).toBeVisible();
		await expect.element(screen.getByText("Team Delta").first()).toBeVisible();
	});

	test("renders match identifiers with group prefix", async () => {
		const data = createRoundRobinData();
		const bracket = createMockBracket("round_robin", data);

		const screen = await renderWithRouter(() => (
			<RoundRobinBracket bracket={bracket} />
		));

		await expect.element(screen.getByText(/A1\.1/)).toBeVisible();
		await expect.element(screen.getByText(/B1\.1/)).toBeVisible();
	});

	test("renders placements table for each group", async () => {
		const data = createRoundRobinData();
		const bracket = createMockBracket("round_robin", data);

		const screen = await renderWithRouter(() => (
			<RoundRobinBracket bracket={bracket} />
		));

		const tables = screen.container.querySelectorAll(
			'[data-testid="rr-standings-table"]',
		);
		expect(tables.length).toBe(2);
	});

	test("below 600px the rounds keep their full width instead of a round pager strip", async () => {
		await page.viewport(375, 800);
		const bracket = createMockBracket("round_robin", createRoundRobinData());

		const screen = await renderWithRouter(() => (
			<MainLikeContainer>
				<Bracket bracket={bracket} bracketIdx={0} />
			</MainLikeContainer>
		));

		await expect.element(screen.getByText("Group A")).toBeVisible();
		const strip = roundStrip(screen.container);
		expect(getComputedStyle(strip).overflowX).toBe("visible");
		for (const column of pagerRoundColumns(screen.container)) {
			expect(column.getBoundingClientRect().width).toBe(170);
		}
	});
});

describe("Swiss Bracket", () => {
	test("renders round headers", async () => {
		const data = createSwissData();
		const bracket = createMockBracket("swiss", data);

		const screen = await renderWithRouter(() => (
			<SwissBracket bracket={bracket} bracketIdx={0} />
		));

		await expect.element(screen.getByText("Round 1")).toBeVisible();
		await expect.element(screen.getByText("Round 2")).toBeVisible();
	});

	test("renders team names in matches", async () => {
		const data = createSwissData();
		const bracket = createMockBracket("swiss", data);

		const screen = await renderWithRouter(() => (
			<SwissBracket bracket={bracket} bracketIdx={0} />
		));

		await expect.element(screen.getByText("Team Alpha").first()).toBeVisible();
		await expect.element(screen.getByText("Team Beta").first()).toBeVisible();
	});

	test("renders completed match scores", async () => {
		const data = createSwissData();
		const bracket = createMockBracket("swiss", data);

		const screen = await renderWithRouter(() => (
			<SwissBracket bracket={bracket} bracketIdx={0} />
		));

		const scores = screen.container.querySelectorAll(
			'[data-testid="match-score"]',
		);
		expect(scores.length).toBeGreaterThan(0);
	});

	test("renders placements table", async () => {
		const data = createSwissData();
		const bracket = createMockBracket("swiss", data);

		const screen = await renderWithRouter(() => (
			<SwissBracket bracket={bracket} bracketIdx={0} />
		));

		const table = screen.container.querySelector(
			'[data-testid="rr-standings-table"]',
		);
		expect(table).not.toBeNull();
	});

	test("renders match identifiers with group prefix", async () => {
		const data = createSwissData();
		const bracket = createMockBracket("swiss", data);

		const screen = await renderWithRouter(() => (
			<SwissBracket bracket={bracket} bracketIdx={0} />
		));

		await expect.element(screen.getByText(/A1\.1/)).toBeVisible();
	});

	describe("rounds without matches yet", () => {
		const WAITING_FOR_ORGANIZER =
			"Waiting for the organizer to start the round";
		const WAITING_FOR_PREVIOUS = "Waiting for the previous round to finish";

		afterEach(() => {
			mockTournament.isOrganizer.mockReset();
		});

		const renderRounds = ({
			isOrganizer,
			isRoundOneFinished,
		}: {
			isOrganizer: boolean;
			isRoundOneFinished: boolean;
		}) => {
			mockTournament.isOrganizer.mockReturnValue(isOrganizer);
			const data = createSwissData();

			return renderWithRouter(() => (
				<SwissBracket
					bracket={createMockBracket("swiss", {
						...data,
						match: data.match
							.filter((match) => match.roundId === 1)
							.map((match) =>
								isRoundOneFinished ? match : { ...match, winnerSide: null },
							),
					})}
					bracketIdx={0}
				/>
			));
		};

		test.each([
			{
				why: "a viewer waits for the organizer once the previous round is over",
				isOrganizer: false,
				isRoundOneFinished: true,
				expected: [WAITING_FOR_ORGANIZER, WAITING_FOR_PREVIOUS],
				hasStartButton: false,
			},
			{
				why: "an organizer gets the start button and no text for the round they can start",
				isOrganizer: true,
				isRoundOneFinished: true,
				expected: [WAITING_FOR_PREVIOUS],
				hasStartButton: true,
			},
			{
				why: "everyone waits for a previous round still being played",
				isOrganizer: true,
				isRoundOneFinished: false,
				expected: [WAITING_FOR_PREVIOUS, WAITING_FOR_PREVIOUS],
				hasStartButton: false,
			},
		])(
			"$why",
			async ({ isOrganizer, isRoundOneFinished, expected, hasStartButton }) => {
				const screen = await renderRounds({ isOrganizer, isRoundOneFinished });

				await expect.element(screen.getByText("Round 3")).toBeVisible();
				expect(
					screen
						.getByText(/^Waiting for the/)
						.elements()
						.map((element) => element.textContent),
				).toEqual(expected);
				expect(
					screen.getByTestId("start-round-button").elements(),
				).toHaveLength(hasStartButton ? 1 : 0);
			},
		);
	});
});

describe("Bracket container component", () => {
	test("renders single elimination through main Bracket component", async () => {
		const data = createSingleEliminationData();
		const bracket = createMockBracket("single_elimination", data);

		const screen = await renderWithRouter(() => (
			<Bracket bracket={bracket} bracketIdx={0} />
		));

		await expect.element(screen.getByTestId("brackets-viewer")).toBeVisible();
	});

	test("renders double elimination through main Bracket component", async () => {
		const data = createDoubleEliminationData();
		const bracket = createMockBracket("double_elimination", data);

		const screen = await renderWithRouter(() => (
			<Bracket bracket={bracket} bracketIdx={0} />
		));

		await expect.element(screen.getByTestId("brackets-viewer")).toBeVisible();
	});

	test("renders round robin through main Bracket component", async () => {
		const data = createRoundRobinData();
		const bracket = createMockBracket("round_robin", data);

		const screen = await renderWithRouter(() => (
			<Bracket bracket={bracket} bracketIdx={0} />
		));

		await expect.element(screen.getByTestId("brackets-viewer")).toBeVisible();
	});

	test("renders swiss through main Bracket component", async () => {
		const data = createSwissData();
		const bracket = createMockBracket("swiss", data);

		const screen = await renderWithRouter(() => (
			<Bracket bracket={bracket} bracketIdx={0} />
		));

		await expect.element(screen.getByTestId("brackets-viewer")).toBeVisible();
	});
});

describe("Cast badge", () => {
	const FINALS_MATCH_ID = 7;

	afterEach(() => {
		mockTournament.publicStreamQueueEntryByMatchId.mockReset();
	});

	const renderFinals = ({
		entry,
		startedAt,
	}: {
		entry: Pick<QueueEntryStub, "isOnStream" | "isHeld">;
		startedAt: Temporal.Instant | null;
	}) => {
		mockTournament.publicStreamQueueEntryByMatchId.mockImplementation(
			(matchId) =>
				matchId === FINALS_MATCH_ID ? { ...CAST_ACCOUNT, ...entry } : undefined,
		);
		const data = createSingleEliminationData();

		return renderWithRouter(() => (
			<EliminationBracketSide
				bracket={createMockBracket("single_elimination", {
					...data,
					match: data.match.map((match) =>
						match.id === FINALS_MATCH_ID ? { ...match, startedAt } : match,
					),
				})}
				type="single"
				isExpanded
			/>
		));
	};

	test.each([
		{
			why: "a queued match",
			entry: { isOnStream: false, isHeld: false },
			startedAt: Temporal.Instant.fromEpochMilliseconds(1 * 1000),
			expected: "📺 Cast",
		},
		{
			why: "a held match",
			entry: { isOnStream: false, isHeld: true },
			startedAt: null,
			expected: "🔒 Cast",
		},
		{
			why: "a match put on stream before it can start",
			entry: { isOnStream: true, isHeld: false },
			startedAt: null,
			expected: "📺 Cast",
		},
	])("shows on $why", async ({ entry, startedAt, expected }) => {
		const screen = await renderFinals({ entry, startedAt });

		await expect
			.element(screen.getByTestId("bracket-match-cast"))
			.toHaveTextContent(expected);
	});

	test("says a held match starts once it goes on stream", async () => {
		const screen = await renderFinals({
			entry: { isOnStream: false, isHeld: true },
			startedAt: null,
		});

		await screen.getByTestId("bracket-match-cast").click();

		await expect
			.element(
				screen.getByText(
					"To be cast on Caster. It starts once it goes on stream.",
				),
			)
			.toBeVisible();
	});

	test("gives way to the live badge once the on-stream match has started", async () => {
		const screen = await renderFinals({
			entry: { isOnStream: true, isHeld: false },
			startedAt: Temporal.Instant.fromEpochMilliseconds(1 * 1000),
		});

		await expect.element(screen.getByText("Finals")).toBeVisible();
		await expect
			.element(screen.getByTestId("bracket-match-cast"))
			.not.toBeInTheDocument();
	});
});
