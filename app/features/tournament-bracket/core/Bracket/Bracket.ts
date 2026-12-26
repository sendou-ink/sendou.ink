import * as R from "remeda";
import type { Tables } from "~/db/tables";
import type { TournamentStageSettings } from "~/db/tables-json";
import * as Standings from "~/features/tournament/core/Standings";
import { TOURNAMENT } from "~/features/tournament/tournament-constants";
import type {
	BracketData,
	MatchData,
} from "~/features/tournament-bracket/core/engine/types";
import { invariant } from "~/utils/invariant";
import { logger } from "~/utils/logger";
import { showsOneGroupAtATime } from "../../tournament-bracket-utils";
import * as AbDivisions from "../AbDivisions";
import * as Engine from "../engine";
import * as Progression from "../Progression";
import type { Tournament } from "../Tournament";
import type { TournamentDataTeam } from "../Tournament.server";
import type { BracketMapCounts } from "../toMapList";
import * as Tiebreakers from "./Tiebreakers";

export interface CreateBracketArgs {
	id: number;
	idx: number;
	preview: boolean;
	data?: BracketData;
	type: Tables["TournamentStage"]["type"];
	participantsReady?: boolean;
	name: string;
	teamsPendingCheckIn?: number[];
	tournament: Tournament;
	createdAt?: number | null;
	sources?: {
		bracketIdx: number;
		placements: number[];
	}[];
	previewSeeding?: number[];
	settings: TournamentStageSettings | null;
	requiresCheckIn: boolean;
	startTime: Date | null;
}

export interface Standing {
	team: TournamentDataTeam;
	placement: number;
	groupId?: number;
	stats?: {
		setWins: number;
		setLosses: number;
		mapWins: number;
		mapLosses: number;
		koCount?: number;
		winsAgainstTied: number;
		lossesAgainstTied?: number;
		opponentSetWinPercentage?: number;
		opponentMapWinPercentage?: number;
	};
}

/** One team's stats in its group, gathered from the group's matches. */
interface GroupTeamStats {
	id: number;
	stats: NonNullable<Standing["stats"]>;
}

/** Teams leaving the bracket from a match: the placement tier (or for losers knocked out early, the elimination round) they leave with. */
export interface MatchExit {
	winnerTier?: number;
	loserTier?: number;
	/** 1 = the first round where teams get knocked out, see negative placements of `Progression.DBSource`. */
	loserRound?: number;
}

/** Brackets the winner and loser of a match continue to, for the matches where teams leave the bracket. */
export interface MatchExitDestinations {
	winner: number | null;
	loser: number | null;
}

/** Groups of the destination brackets the winner and loser of a match landed in. See {@link Bracket.matchExitGroups}. */
export interface MatchExitGroups {
	winner: number | null;
	loser: number | null;
}

/** {@link MatchExitGroups} keyed by match id, as shipped to the client. */
export type MatchExitGroupsById = Partial<Record<number, MatchExitGroups>>;

export interface TeamTrackRecord {
	wins: number;
	losses: number;
}

export abstract class Bracket {
	id;
	idx;
	preview;
	data;
	participantsReady;
	name;
	teamsPendingCheckIn;
	tournament;
	sources;
	createdAt;
	previewSeeding;
	settings;
	requiresCheckIn;
	startTime;
	private _matchStatuses: Map<number, Engine.MatchStatus> | undefined;
	private _simulatedData: { value: BracketData | undefined } | undefined;
	private _tiebreakers: Tiebreakers.Tiebreaker[] | undefined;
	private _standings: Standing[] | undefined;
	private _liveStandings: Standing[] | undefined;

	constructor({
		id,
		idx,
		preview,
		data,
		participantsReady,
		name,
		teamsPendingCheckIn,
		tournament,
		sources,
		createdAt,
		previewSeeding,
		settings,
		requiresCheckIn,
		startTime,
	}: CreateBracketArgs) {
		if (!data && !previewSeeding) {
			throw new Error("Bracket: previewSeeding or data required");
		}

		this.id = id;
		this.idx = idx;
		this.preview = preview;
		this.previewSeeding = previewSeeding;
		this.tournament = tournament;
		this.settings = settings;
		this.data = data ?? this.generateMatchesData(this.previewSeeding!);
		this.participantsReady = participantsReady;
		this.name = name;
		this.teamsPendingCheckIn = teamsPendingCheckIn;
		this.sources = sources;
		this.createdAt = createdAt;
		this.requiresCheckIn = requiresCheckIn;
		this.startTime = startTime;
	}

	/** Evaluated on access as it depends on the current time and a bracket can be built (and cached) long before its start time. */
	get canBeStarted() {
		if (!this.participantsReady) return false;
		if (this.startTime && this.startTime > new Date()) return false;
		if (this.sources) return true;

		return this.tournament.regularCheckInHasEnded;
	}

	/** League bracket whose sets the teams schedule, false when it was started to be played in real time. */
	get hasScheduling() {
		return this.tournament.isLeague && !this.data.stage[0]?.settings.isRealtime;
	}

	/** Unplayed matches filled in with the expected results. Simulating is expensive so it happens on first access only. */
	get simulatedData(): BracketData | undefined {
		if (!this._simulatedData) {
			this._simulatedData = { value: this.createdSimulation() };
		}

		return this._simulatedData.value;
	}

	private createdSimulation() {
		if (
			this.type === "round_robin" ||
			this.type === "swiss" ||
			this.preview ||
			this.tournament.ctx.isFinalized
		)
			return;

		try {
			const simulation = Engine.resultSession(this.data);

			const teamOrder = this.teamOrderForSimulation();
			const bracketResetMatchIds = this.bracketResetMatchIds();

			let matchesToResolve = true;
			let loopCount = 0;
			while (matchesToResolve) {
				if (loopCount > 100) {
					logger.error("Bracket.createdSimulation: loopCount > 100");
					break;
				}
				matchesToResolve = false;
				loopCount++;

				// picked from the state the pass started with, the reports land after
				const results: Engine.ReportResultInput[] = [];
				for (const match of simulation.data.match) {
					// we have a result already
					if (match.winnerSide) {
						continue;
					}
					// no opponent yet, let's simulate this in a coming loop
					if (
						(match.opponent1 && !match.opponent1.id) ||
						(match.opponent2 && !match.opponent2.id)
					) {
						if (!bracketResetMatchIds.has(match.id)) {
							matchesToResolve = true;
						}

						continue;
					}
					// BYE
					if (match.opponent1 === null || match.opponent2 === null) {
						continue;
					}

					const winner =
						(teamOrder.get(match.opponent1.id!) ?? 0) <
						(teamOrder.get(match.opponent2.id!) ?? 0)
							? 1
							: 2;

					results.push({
						matchId: match.id,
						scores: winner === 1 ? [1, 0] : [0, 1],
						winnerSide: winner === 1 ? "opponent1" : "opponent2",
					});
				}

				for (const result of results) {
					simulation.report(result);
				}
			}

			return simulation.data;
		} catch (e) {
			logger.error("Bracket.createdSimulation: ", e);

			return;
		}
	}

	/** Double elimination bracket reset matches, played only if the losers bracket team wins the grand finals. */
	protected bracketResetMatchIds() {
		if (this.type !== "double_elimination") return new Set<number>();

		const bracketResetRoundIds = new Set(
			this.data.round
				.filter((round) => round.section === "finals" && round.number === 2)
				.map((round) => round.id),
		);

		return new Set(
			this.data.match
				.filter((match) => bracketResetRoundIds.has(match.roundId))
				.map((match) => match.id),
		);
	}

	private teamOrderForSimulation() {
		const result = new Map(this.tournament.ctx.teams.map((t, i) => [t.id, i]));

		for (const match of this.data.match) {
			if (!match.opponent1?.id || !match.opponent2?.id || !match.winnerSide) {
				continue;
			}

			const opponent1Seed = result.get(match.opponent1.id) ?? -1;
			const opponent2Seed = result.get(match.opponent2.id) ?? -1;
			if (opponent1Seed === -1 || opponent2Seed === -1) {
				logger.error("opponent1Seed or opponent2Seed not found");
				continue;
			}

			if (opponent1Seed < opponent2Seed && match.winnerSide === "opponent1") {
				continue;
			}

			if (opponent2Seed < opponent1Seed && match.winnerSide === "opponent2") {
				continue;
			}

			if (opponent1Seed < opponent2Seed) {
				result.set(match.opponent1.id, opponent1Seed + 0.1);
				result.set(match.opponent2.id, opponent1Seed);
			} else {
				result.set(match.opponent2.id, opponent2Seed + 0.1);
				result.set(match.opponent1.id, opponent2Seed);
			}
		}

		return result;
	}

	simulatedMatch(matchId: number) {
		if (!this.simulatedData) return;

		return this.simulatedData.match.find((match) => match.id === matchId);
	}

	/** Whether reporting a game in this bracket also records if the game was a KO win. */
	get collectsKos() {
		return false;
	}

	abstract get type(): Tables["TournamentStage"]["type"];

	/** Stats teams with equal placement-deciding results are ranked by, in order. Also the standings table's columns. */
	get tiebreakers(): Tiebreakers.Tiebreaker[] {
		if (!this._tiebreakers) {
			this._tiebreakers = Tiebreakers.forStage(
				this.type,
				this.settings?.tiebreakers,
			);
		}

		return this._tiebreakers;
	}

	/** Settled standings, teams still playing left out. Safe for deciding who advances. */
	get standings(): Standing[] {
		if (!this._standings) {
			this._standings = this.calculateStandings();
		}

		return this._standings;
	}

	protected abstract calculateStandings(): Standing[];

	/** From the bracket's own stage settings rather than the progression's (editable at any time), so it can't drift. */
	get swissRoundCount() {
		return Engine.swissRoundCount(this.data);
	}

	get participantTournamentTeamIds() {
		if (this.preview && this.previewSeeding) return this.previewSeeding;

		return R.unique(
			this.data.match
				.flatMap((match) => [match.opponent1?.id, match.opponent2?.id])
				.filter(Boolean),
		) as number[];
	}

	/** Includes teams still playing: for display, not for deciding who advances. */
	get liveStandings(): Standing[] {
		if (!this._liveStandings) {
			this._liveStandings = this.calculateLiveStandings();
		}

		return this._liveStandings;
	}

	protected calculateLiveStandings(): Standing[] {
		return this.standings;
	}

	protected matchesOfRound(roundId: number) {
		return this.data.match.filter((match) => match.roundId === roundId);
	}

	protected hasNonByeMatch(roundId: number) {
		return this.matchesOfRound(roundId).some(
			(match) => match.opponent1 && match.opponent2,
		);
	}

	/** Exits of the matches teams leave the bracket from, keyed by match id. Only elimination brackets have them. */
	protected matchExits(): Map<number, MatchExit> {
		return new Map();
	}

	/** How many teams leave an elimination bracket with each placement tier once every match is played, e.g. [1, 1, 2, 4] for 8 teams (1st, 2nd, tied 3rd, tied 5th). */
	exitTierSizes(): number[] {
		const exits = this.matchExits();

		const tierOfEveryTeam = this.data.match
			.flatMap((match) => {
				const exit = exits.get(match.id);
				const isPlayed = match.opponent1 && match.opponent2;
				const hasTeam = match.opponent1 || match.opponent2;

				return [
					hasTeam ? exit?.winnerTier : undefined,
					isPlayed ? exit?.loserTier : undefined,
				];
			})
			.filter((tier) => typeof tier === "number");

		return R.times(
			Math.max(0, ...tierOfEveryTeam),
			(idx) => tierOfEveryTeam.filter((tier) => tier === idx + 1).length,
		);
	}

	/** Brackets the teams leaving the bracket from each match continue to, keyed by match id. Matches whose teams go nowhere are left out. */
	matchExitDestinations(): Map<number, MatchExitDestinations> {
		const progression = this.tournament.ctx.settings.bracketProgression;
		const destination = (placement: number | undefined) =>
			typeof placement === "number"
				? Progression.destinationByPlacement({
						sourceBracketIdx: this.idx,
						placement,
						progression,
					})
				: null;

		const result = new Map<number, MatchExitDestinations>();
		for (const [matchId, exit] of this.matchExits()) {
			const winner = destination(exit.winnerTier);
			const loser =
				destination(
					typeof exit.loserRound === "number" ? -exit.loserRound : undefined,
				) ?? destination(exit.loserTier);

			if (winner === null && loser === null) continue;

			result.set(matchId, { winner, loser });
		}

		return result;
	}

	/**
	 * Groups the winner and loser of each decided match landed in (or are projected in, if not started), keyed by match id.
	 * Only destinations shown one group at a time count. Needs their match data, so not available in views that only got `bracketsMeta`.
	 */
	matchExitGroups(): Map<number, MatchExitGroups> {
		const groupIdOfTeam = (
			bracketIdx: number | null,
			tournamentTeamId: number | null | undefined,
		) => {
			if (bracketIdx === null || typeof tournamentTeamId !== "number") {
				return null;
			}

			const destination = this.tournament.bracketByIdx(bracketIdx);
			if (!destination || !showsOneGroupAtATime(destination)) return null;

			const teamMatch = destination.data.match.find(
				(match) =>
					match.opponent1?.id === tournamentTeamId ||
					match.opponent2?.id === tournamentTeamId,
			);

			return teamMatch?.groupId ?? null;
		};

		const result = new Map<number, MatchExitGroups>();
		for (const [matchId, destinations] of this.matchExitDestinations()) {
			const match = this.data.match.find(
				(candidate) => candidate.id === matchId,
			);
			if (!match?.winnerSide) continue;

			const winnerId = match[match.winnerSide]?.id;
			const loserId =
				match[match.winnerSide === "opponent1" ? "opponent2" : "opponent1"]?.id;

			const winner = groupIdOfTeam(destinations.winner, winnerId);
			const loser = groupIdOfTeam(destinations.loser, loserId);
			if (winner === null && loser === null) continue;

			result.set(matchId, { winner, loser });
		}

		return result;
	}

	/** Teams start their tournament from this bracket. There can be more than one. */
	get isStartingBracket() {
		return !this.sources || this.sources.length === 0;
	}

	/**
	 * Effective seed = the better of a team's own seed and the best seed it defeated in this bracket,
	 * so cross-group placement ties break in the overtaker's favor.
	 */
	protected effectiveSeedResolver(): (tournamentTeamId: number) => number {
		const teamSeed = (tournamentTeamId: number) => {
			const seed = this.tournament.teamById(tournamentTeamId)?.seed;
			return typeof seed === "number" ? seed : Number.POSITIVE_INFINITY;
		};

		const bestBeatenSeed = new Map<number, number>();
		for (const match of this.data.match) {
			if (!match.winnerSide) continue;

			const winner =
				match.winnerSide === "opponent1" ? match.opponent1 : match.opponent2;
			const loser =
				match.winnerSide === "opponent1" ? match.opponent2 : match.opponent1;
			if (typeof winner?.id !== "number" || typeof loser?.id !== "number") {
				continue;
			}

			const loserSeed = teamSeed(loser.id);
			const currentBest =
				bestBeatenSeed.get(winner.id) ?? Number.POSITIVE_INFINITY;
			if (loserSeed < currentBest) {
				bestBeatenSeed.set(winner.id, loserSeed);
			}
		}

		return (tournamentTeamId) =>
			Math.min(
				teamSeed(tournamentTeamId),
				bestBeatenSeed.get(tournamentTeamId) ?? Number.POSITIVE_INFINITY,
			);
	}

	/**
	 * Standings of a stage played in groups (round robin, swiss): every group's teams ranked by the stats
	 * `teamStatsOfGroup` gathers from the group's matches (dropped out teams last, then the tiebreakers, then seed),
	 * merged across the groups like `mergedGroupStandings`.
	 */
	protected groupStageStandings({
		includeUnfinishedGroups,
		teamStatsOfGroup,
	}: {
		includeUnfinishedGroups: boolean;
		teamStatsOfGroup: (
			matches: MatchData[],
			placedLastTeamIds: Set<number>,
		) => GroupTeamStats[];
	}): Standing[] {
		const placedLastTeamIds = this.droppedOutTeamIdsPlacedLast();

		const standings = this.data.group.flatMap((group) => {
			const matches = this.data.match.filter(
				(match) => match.groupId === group.id,
			);
			if (!includeUnfinishedGroups && !groupIsFinished(matches)) return [];

			return (
				teamStatsOfGroup(matches, placedLastTeamIds)
					// client-side the layout's teams can lag behind freshly loaded match data, mostly preview tournaments (prevent crash)
					.filter((team) => this.tournament.teamById(team.id))
					.sort((a, b) => {
						// TIEBREAKER 0) dropped out teams are last
						const aDroppedOut = placedLastTeamIds.has(a.id);
						const bDroppedOut = placedLastTeamIds.has(b.id);

						if (aDroppedOut && !bDroppedOut) return 1;
						if (!aDroppedOut && bDroppedOut) return -1;

						const tiebreakerResult = Tiebreakers.compare(
							this.tiebreakers,
							a.stats,
							b.stats,
						);
						if (tiebreakerResult !== 0) return tiebreakerResult;

						// initial seeding made by the TO
						const aSeed = Number(this.tournament.teamById(a.id)?.seed);
						const bSeed = Number(this.tournament.teamById(b.id)?.seed);

						if (aSeed < bSeed) return -1;
						if (aSeed > bSeed) return 1;

						return 0;
					})
					.map((team, i) => ({
						team: this.tournament.teamById(team.id)!,
						placement: i + 1,
						groupId: group.id,
						stats: team.stats,
					}))
			);
		});

		return this.standingsWithoutNonParticipants(
			Standings.reNumberPlacements(this.sortedAcrossGroups(standings)),
		);
	}

	/**
	 * One elimination group's standings as is. Many are merged like round robin groups: by placement,
	 * then effective seed, then group. Placements are renumbered across the groups once every team is placed.
	 */
	protected mergedGroupStandings(standingsByGroup: Standing[][]): Standing[] {
		if (standingsByGroup.length <= 1) return standingsByGroup[0] ?? [];

		const sorted = this.sortedAcrossGroups(
			standingsByGroup.flatMap((standings, groupIdx) =>
				standings.map((standing) => ({
					...standing,
					groupId: this.data.group[groupIdx].id,
				})),
			),
		);

		const everyTeamPlaced =
			sorted.length === this.participantTournamentTeamIds.length;

		return everyTeamPlaced ? Standings.reNumberPlacements(sorted) : sorted;
	}

	private sortedAcrossGroups<T extends Standing & { groupId: number }>(
		standings: T[],
	): T[] {
		const effectiveSeed = this.effectiveSeedResolver();

		return standings.sort((a, b) => {
			if (a.placement !== b.placement) return a.placement - b.placement;

			const aEffectiveSeed = effectiveSeed(a.team.id);
			const bEffectiveSeed = effectiveSeed(b.team.id);
			if (aEffectiveSeed !== bEffectiveSeed) {
				return aEffectiveSeed - bEffectiveSeed;
			}

			return a.groupId - b.groupId;
		});
	}

	/**
	 * Teams knocked out in the first `roundCount` rounds of the section of each group, the ones that made
	 * it further first. A double elimination losers bracket's first round of only BYEs is not counted.
	 */
	protected sourceByElimination({
		section,
		roundCount,
	}: {
		section: "winners" | "losers";
		roundCount: number;
	}) {
		const sourceRounds = this.data.group.flatMap((group, groupIdx) => {
			const groupRounds = this.data.round
				.filter(
					(round) => round.groupId === group.id && round.section === section,
				)
				.sort((a, b) => a.number - b.number);

			const firstRoundIsOnlyByes =
				section === "losers" &&
				groupRounds.length > 0 &&
				this.data.match
					.filter((match) => match.roundId === groupRounds[0].id)
					.every(
						(match) => match.opponent1 === null || match.opponent2 === null,
					);

			return groupRounds
				.slice(0, roundCount + (firstRoundIsOnlyByes ? 1 : 0))
				.map((round, roundIdx) => ({ round, roundIdx, groupIdx }));
		});

		const teams: number[] = [];
		let relevantMatchesFinished = true;
		for (const { round } of sourceRounds.sort(
			// teams who made it further in the bracket get higher seed
			(a, b) => b.roundIdx - a.roundIdx || a.groupIdx - b.groupIdx,
		)) {
			const roundsMatches = this.data.match.filter(
				(match) => match.roundId === round.id,
			);

			for (const match of roundsMatches) {
				// BYE
				if (!match.opponent1 || !match.opponent2) {
					continue;
				}
				if (!match.winnerSide) {
					relevantMatchesFinished = false;
					continue;
				}

				const loser =
					match.winnerSide === "opponent1" ? match.opponent2 : match.opponent1;
				invariant(loser?.id, "Loser id not found");

				teams.push(loser.id);
			}
		}

		return {
			relevantMatchesFinished,
			teams,
		};
	}

	/**
	 * Dropped out teams are placed last so the teams below move up and advance in their place. Not once
	 * the team plays the bracket it advanced to: its spot is taken, so the group stage standings stay as played.
	 */
	protected droppedOutTeamIdsPlacedLast() {
		return new Set(
			this.tournament.ctx.teams
				.filter(
					(team) =>
						team.droppedOut &&
						!this.tournament.teamPlaysFollowUpOf(this.idx, team.id),
				)
				.map((team) => team.id),
		);
	}

	protected standingsWithoutNonParticipants(standings: Standing[]): Standing[] {
		const participatedUserIds = this.tournament.participatedUserIds;
		// views that did not load participated user ids show full rosters
		if (!participatedUserIds) return standings;

		return standings.map((standing) => {
			return {
				...standing,
				team: {
					...standing.team,
					memberUserIds: standing.team.memberUserIds.filter((userId) =>
						participatedUserIds.has(userId),
					),
				},
			};
		});
	}

	generateMatchesData(teams: number[]): BracketData {
		if (teams.length >= TOURNAMENT.ENOUGH_TEAMS_TO_START) {
			const abDivisions =
				this.type === "round_robin" && this.settings?.hasAbDivisions === true
					? this.abDivisionsForPreview(
							teams,
							Engine.roundRobinGroupCount(this.settings, teams.length),
						)
					: undefined;

			return Engine.create({
				type: this.type,
				seeding: teams,
				settings: abDivisions
					? this.settings
					: {
							...this.settings,
							hasAbDivisions: false,
						},
				independentRounds: this.tournament.isLeague,
				abDivisions,
			});
		}

		return { stage: [], group: [], round: [], match: [] };
	}

	private abDivisionsForPreview(
		teams: number[],
		groupCount: number,
	): (0 | 1)[] | undefined {
		const assignments = teams.map((teamId) => {
			const team = this.tournament.teamById(teamId);
			return team?.abDivision ?? null;
		});

		const allAssigned = assignments.every(
			(value) => value === 0 || value === 1,
		);
		if (
			allAssigned &&
			AbDivisions.validate({
				abDivisionsBySeedOrder: assignments,
				groupCount,
			}).ok
		) {
			return assignments as (0 | 1)[];
		}

		const fakeAssignments: (0 | 1)[] = teams.map((_, index) =>
			index % 2 === 0 ? 0 : 1,
		);
		if (
			AbDivisions.validate({
				abDivisionsBySeedOrder: fakeAssignments,
				groupCount,
			}).ok
		) {
			return fakeAssignments;
		}

		return undefined;
	}

	get isUnderground() {
		return Progression.isUnderground(
			this.idx,
			this.tournament.ctx.settings.bracketProgression,
		);
	}

	/** No further match can change the standings. */
	get standingsAreFinal() {
		return this.everyMatchOver;
	}

	get everyMatchOver() {
		if (this.preview) return false;

		for (const match of this.data.match) {
			// BYE
			if (match.opponent1 === null || match.opponent2 === null) {
				continue;
			}
			if (!match.winnerSide) {
				return false;
			}
		}

		return true;
	}

	get enoughTeams() {
		return (
			this.participantTournamentTeamIds.length >=
			TOURNAMENT.ENOUGH_TEAMS_TO_START
		);
	}

	abstract source(options: { placements: number[]; rest?: boolean }): {
		relevantMatchesFinished: boolean;
		teams: number[];
	};

	/**
	 * Settled teams are matched by the tier of the match they left the bracket from, the same tier the
	 * bracket shows as the match's destination. Raw placements leave gaps (1,3,5) until every team is placed,
	 * so matching them before that would advance the wrong teams. Teams without an exit fall back to their
	 * placement, normalized (1,3,5 -> 1,2,3) once the full standings resolve.
	 *
	 * Finished as soon as every match teams leave with a sourced tier from is decided, so the follow-up
	 * can start while the rest of the bracket is still played.
	 */
	protected sourceByStandings(placements: number[], rest: boolean) {
		const standings = this.standings;
		const everyTeamPlaced =
			standings.length === this.participantTournamentTeamIds.length &&
			this.participantTournamentTeamIds.length > 0;

		const matchesPlacement = (placement: number) =>
			Progression.sourceClaimsPlacement({ placements, rest }, placement);

		const consecutivePlacement = this.placementNormalizer(standings);
		const placementNormalized = (placement: number) =>
			everyTeamPlaced ? consecutivePlacement(placement) : placement;

		const exits = this.matchExits();
		const exitTierByTeamId = this.exitTierByTeamId(exits);
		const tierOf = (standing: Standing) =>
			exitTierByTeamId.get(standing.team.id) ??
			placementNormalized(standing.placement);

		const sourcedExitMatches = this.data.match.filter((match) => {
			const exit = exits.get(match.id);

			return [exit?.winnerTier, exit?.loserTier].some(
				(tier) => typeof tier === "number" && matchesPlacement(tier),
			);
		});
		const everySourcedExitDecided =
			sourcedExitMatches.length > 0 && sourcedExitMatches.every(isDecided);

		return {
			relevantMatchesFinished: everyTeamPlaced || everySourcedExitDecided,
			teams: standings
				.filter((s) => matchesPlacement(tierOf(s)))
				.map((s) => s.team.id),
		};
	}

	/** Maps the raw placements of the standings to consecutive ones e.g. 1,3,5 -> 1,2,3 */
	protected placementNormalizer(standings: Standing[]) {
		const uniquePlacements = R.unique(standings.map((s) => s.placement));

		return (placement: number) => uniquePlacements.indexOf(placement) + 1;
	}

	/** Tier of the decided match each team left the bracket from, keyed by tournament team id. */
	private exitTierByTeamId(exits: Map<number, MatchExit>) {
		const result = new Map<number, number>();

		for (const match of this.data.match) {
			const exit = exits.get(match.id);
			const winnerSide = winnerSideOf(match);
			if (!exit || !winnerSide) continue;

			const winnerId = match[winnerSide]?.id;
			const loserId =
				match[winnerSide === "opponent1" ? "opponent2" : "opponent1"]?.id;

			if (typeof winnerId === "number" && typeof exit.winnerTier === "number") {
				result.set(winnerId, exit.winnerTier);
			}
			if (typeof loserId === "number" && typeof exit.loserTier === "number") {
				result.set(loserId, exit.loserTier);
			}
		}

		return result;
	}

	/** Statuses of every match of the bracket, keyed by match id. */
	matchStatuses() {
		if (!this._matchStatuses) {
			this._matchStatuses = Engine.matchStatuses(this.data);
		}

		return this._matchStatuses;
	}

	/** Status of one match of the bracket. */
	matchStatus(matchId: number) {
		const status = this.matchStatuses().get(matchId);
		invariant(status, `Match not found: ${matchId}`);

		return status;
	}

	abstract defaultRoundBestOfs(data: BracketData): BracketMapCounts;
}

/** Every match of the group played out or a BYE. */
function groupIsFinished(matches: MatchData[]) {
	return matches.every(
		(match) =>
			match.opponent1 === null ||
			match.opponent2 === null ||
			Boolean(match.winnerSide),
	);
}

/** The side that won, or the side advancing past a BYE once its team is known. Null while undecided. */
function winnerSideOf(match: MatchData) {
	if (match.winnerSide) return match.winnerSide;
	if (match.opponent1 && match.opponent2) return null;

	const advancingSide = match.opponent1
		? "opponent1"
		: match.opponent2
			? "opponent2"
			: null;
	if (!advancingSide) return null;

	return typeof match[advancingSide]?.id === "number" ? advancingSide : null;
}

function isDecided(match: MatchData) {
	if (!match.opponent1 && !match.opponent2) return true;

	return winnerSideOf(match) !== null;
}
