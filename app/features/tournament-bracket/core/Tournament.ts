import * as R from "remeda";
import type { Tables } from "~/db/tables";
import type {
	TeamPickSettings,
	TournamentStageSettings,
} from "~/db/tables-json";
import type { StreamAccount } from "~/features/live-streams/live-streams-constants";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import * as TeamPick from "~/features/tournament/core/TeamPick";
import type { TournamentTierNumber } from "~/features/tournament/core/tiering";
import { TOURNAMENT } from "~/features/tournament/tournament-constants";
import type { TournamentStatus } from "~/features/tournament/tournament-urls";
import {
	modesIncluded,
	seedsByStartingBracket,
	sortTeamsBySeeding,
	tournamentInWeaponReportingWindow,
	tournamentIsRanked,
} from "~/features/tournament/tournament-utils";
import type { MatchData } from "~/features/tournament-bracket/core/engine/types";
import * as Progression from "~/features/tournament-bracket/core/Progression";
import * as StreamQueue from "~/features/tournament-stream-queue/core/StreamQueue";
import { rankedModesShort } from "~/modules/in-game-lists/modes";
import type { ModeShort } from "~/modules/in-game-lists/types";
import { hasPermission } from "~/modules/permissions/utils";
import { latest } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import { logger } from "~/utils/logger";
import { assertUnreachable } from "~/utils/types";
import {
	groupNumberToLetters,
	isEliminationType,
} from "../tournament-bracket-utils";
import { type Bracket, createBracket } from "./Bracket";
import * as CheckIn from "./CheckIn";
import * as Engine from "./engine";
import { eliminationGroupCount } from "./engine/create/settings";
import { calculateTeamStatus } from "./engine/swiss/team-status";
import { getRounds } from "./rounds";
import * as Seeding from "./Seeding";
import type { TournamentData } from "./Tournament.server";

export type OptionalIdObject = { id: number } | undefined;

/** Bracket state derivable only from its match data, shipped to views that render without it. */
export type BracketDerivedMeta = {
	/** Stage id of a started bracket, placeholder id of a bracket that has not been started. */
	id: number;
	createdAt: Temporal.Instant | null;
	preview: boolean;
	everyMatchOver: boolean;
	participantTournamentTeamIds: number[];
	teamsPendingCheckIn: number[] | null;
	previewSeeding: number[] | null;
};

/** A bracket's identity and state without its match data. See {@link Tournament.bracketsMeta}. */
export type BracketMeta = BracketDerivedMeta & {
	idx: number;
	name: string;
	type: Tables["TournamentStage"]["type"];
	sources: Progression.ParsedBracket["sources"];
	settings: TournamentStageSettings | null;
	requiresCheckIn: boolean;
	startTime: Temporal.Instant | null;
	isUnderground: boolean;
	isStartingBracket: boolean;
	enoughTeams: boolean;
};

/** One bracket as a query ships it, ready to be revived by {@link Tournament.withBrackets}. */
export type SerializedBracket = {
	id: number;
	idx: number;
	preview: boolean;
	data: TournamentData["data"];
	type: Tables["TournamentStage"]["type"];
	participantsReady?: boolean;
	name: string;
	teamsPendingCheckIn?: number[];
	createdAt: Temporal.Instant | null;
	sources?: { bracketIdx: number; placements: number[] }[];
	previewSeeding?: number[];
	settings: TournamentStageSettings | null;
	requiresCheckIn: boolean;
	startTime: Temporal.Instant | null;
};

/** One live stream of the tournament: a participant's stream or an official cast stream. */
export type TournamentStream = StreamAccount & {
	videoId: string | null;
	thumbnailUrl: string;
	viewerCount: number;
	userId: number | null;
	teamId: number | null;
	user: {
		id: number;
		username: string;
		customUrl: string | null;
		avatar: string | null;
	} | null;
};

type TournamentArgs = {
	/** Match data of every bracket. Absent in the views that only got {@link bracketsMeta}. */
	data?: TournamentData["data"];
	ctx: TournamentData["ctx"];
	/** Derived bracket state, when the match data it was derived from is not shipped. */
	bracketsMeta?: BracketDerivedMeta[];
	/** Brackets whose match data this view loaded on its own. */
	brackets?: SerializedBracket[];
	/** User ids of everyone who played at least one map. */
	participatedUsers?: number[];
	/** Live streams of the tournament. Absent in the views whose query does not ship them. */
	streams?: TournamentStream[];
	/** Tier of each league division (starting bracket) that has one. Absent in the views whose query does not ship them. */
	divisionTiers?: Array<{ bracketIdx: number; tier: TournamentTierNumber }>;
};

/** The progress status of a team member in a running tournament, as resolved by {@link Tournament.teamMemberOfProgressStatus}. */
export type TournamentTeamMemberProgressStatus = NonNullable<
	ReturnType<Tournament["teamMemberOfProgressStatus"]>
>;

/** Utilities on top of the tournament's data. Updating started bracket data is the engine's job (`core/engine`). */
export class Tournament {
	ctx;
	/** See {@link TournamentArgs.participatedUsers}, null when this view did not get them. */
	readonly participatedUserIds: ReadonlySet<number> | null;
	private readonly args;
	private readonly data;
	private readonly _brackets: Array<Bracket | undefined> = [];
	private _allBrackets: Bracket[] | undefined;
	private _derivedMeta: BracketDerivedMeta[] | undefined;
	private _bracketsMeta: BracketMeta[] | undefined;
	private readonly bracketIdxsBeingBuilt = new Set<number>();
	private readonly followUpParticipantsByBracketIdx = new Map<
		number,
		Set<number>
	>();
	private readonly teamsById: Map<
		number,
		TournamentData["ctx"]["teams"][number]
	>;
	private readonly seedByTeamId: Map<number, number>;

	constructor(args: TournamentArgs) {
		const { data, ctx, bracketsMeta, brackets } = args;

		const hasStarted = data
			? data.stage.length > 0
			: Boolean(bracketsMeta?.some((meta) => !meta.preview));
		const minMembersPerTeam = ctx.settings.minMembersPerTeam ?? 4;

		// a bracket that stopped being a starting bracket can leave stale indexes behind
		const teamsWithoutStaleStartingBrackets =
			Progression.startingBrackets(ctx.settings.bracketProgression).length > 1
				? ctx.teams
				: ctx.teams.map((team) => ({ ...team, startingBracketIdx: null }));

		const teamsInSeedOrder = sortTeamsBySeeding(
			teamsWithoutStaleStartingBrackets,
			minMembersPerTeam,
		);

		this.args = args;
		this.data = data;
		this.participatedUserIds = args.participatedUsers
			? new Set(args.participatedUsers)
			: null;
		this._derivedMeta = bracketsMeta;
		this.ctx = {
			...ctx,
			teams: hasStarted
				? // after the start the teams who did not check-in are irrelevant
					teamsInSeedOrder.filter((team) => team.checkIns.length > 0)
				: teamsInSeedOrder,
		};
		this.teamsById = new Map(this.ctx.teams.map((team) => [team.id, team]));
		this.seedByTeamId = seedsByStartingBracket(this.ctx.teams);

		for (const bracket of brackets ?? []) {
			this._brackets[bracket.idx] = createBracket({
				...bracket,
				tournament: this,
				startTime: bracket.startTime,
			});
		}
	}

	/** Same tournament with the given brackets' match data, for views that load one bracket on top of {@link bracketsMeta}. */
	withBrackets(
		brackets: SerializedBracket[],
		extras?: {
			streams?: TournamentStream[];
		},
	) {
		return new Tournament({
			...this.args,
			brackets,
			streams: extras?.streams ?? this.args.streams,
		});
	}

	/** Building a bracket is expensive (previews are generated from scratch), prefer {@link bracketByIdx} when only one is needed. */
	get brackets(): Bracket[] {
		if (!this._allBrackets) {
			this._allBrackets = this.ctx.settings.bracketProgression.map(
				(_, bracketIdx) => this.builtBracketByIdx(bracketIdx),
			);
		}

		return this._allBrackets;
	}

	/** State of every bracket without its match data. Available in every view, unlike {@link brackets}. */
	get bracketsMeta(): BracketMeta[] {
		if (this._bracketsMeta) return this._bracketsMeta;

		const progression = this.ctx.settings.bracketProgression;
		const derived = this.bracketsDerivedMeta;

		this._bracketsMeta = progression.map((bracket, idx) => ({
			...derived[idx],
			idx,
			name: bracket.name,
			type: bracket.type,
			sources: bracket.sources,
			settings: bracket.settings ?? null,
			requiresCheckIn: bracket.requiresCheckIn ?? false,
			startTime: bracket.startTime ?? null,
			isUnderground: Progression.isUnderground(idx, progression),
			isStartingBracket: !bracket.sources || bracket.sources.length === 0,
			enoughTeams:
				derived[idx].participantTournamentTeamIds.length >=
				TOURNAMENT.ENOUGH_TEAMS_TO_START,
		}));

		return this._bracketsMeta;
	}

	/** {@link bracketsMeta} the user can switch between: never started brackets are hidden once finalized. */
	get visibleBracketsMeta(): BracketMeta[] {
		return this.bracketsMeta.filter(
			(bracket) => !this.ctx.isFinalized || !bracket.preview,
		);
	}

	/** League divisions: every starting bracket (by idx) plus the brackets it feeds into (its playoffs). */
	get leagueDivisions(): BracketMeta[] {
		if (!this.isLeague) return [];

		return this.bracketsMeta.filter((bracket) => bracket.isStartingBracket);
	}

	/** Division the given bracket belongs to, or null if the tournament has no divisions. */
	leagueDivisionOfBracket(bracketIdx: number): number | null {
		const division = this.leagueDivisions.find((candidate) =>
			this.bracketIdxsOfDivision(candidate.idx).includes(bracketIdx),
		);

		return division?.idx ?? null;
	}

	/** {@link bracketsMeta} limited to the brackets of one division, if a division is given. */
	bracketsMetaOfDivision(divisionIdx: number | null): BracketMeta[] {
		if (divisionIdx === null) return this.bracketsMeta;

		const bracketIdxs = this.bracketIdxsOfDivision(divisionIdx);

		return this.bracketsMeta.filter((bracket) =>
			bracketIdxs.includes(bracket.idx),
		);
	}

	/** {@link visibleBracketsMeta} limited to the brackets of one division, if a division is given, in the order the organizer chose for the tabs. */
	visibleBracketsMetaOfDivision(divisionIdx: number | null): BracketMeta[] {
		const visibleIdxs = new Set(
			this.visibleBracketsMeta.map((bracket) => bracket.idx),
		);
		const orderedIdxs = Progression.bracketIdxsInOrder(
			this.ctx.settings.bracketOrder,
			this.bracketsMeta.length,
		);

		return R.sortBy(
			this.bracketsMetaOfDivision(divisionIdx).filter((bracket) =>
				visibleIdxs.has(bracket.idx),
			),
			(bracket) => orderedIdxs.indexOf(bracket.idx),
		);
	}

	private bracketIdxsOfDivision(divisionIdx: number) {
		return Progression.bracketsReachableFrom(
			divisionIdx,
			this.ctx.settings.bracketProgression,
		);
	}

	/** Teams that can play in the bracket: its participants plus the ones still pending check-in. */
	eligibleTeamIdsOfBracket(bracketIdx: number) {
		const bracket = this.bracketsMeta[bracketIdx];

		if (bracket.sources) {
			// before its check-in opens a bracket previews the teams pending check-in too
			return R.unique([
				...bracket.participantTournamentTeamIds,
				...(bracket.teamsPendingCheckIn ?? []),
			]);
		}

		return this.teamsOfStartingBracket(bracketIdx)
			.filter((team) => !bracket.preview || !team.droppedOut)
			.map((team) => team.id);
	}

	/** Count of {@link eligibleTeamIdsOfBracket}. */
	eligibleTeamsCountOfBracket(bracketIdx: number) {
		return this.eligibleTeamIdsOfBracket(bracketIdx).length;
	}

	/** Teams of the bracket: its participants, or every eligible team while it is a preview. */
	teamsCountOfBracket(bracketIdx: number) {
		const bracket = this.bracketsMeta[bracketIdx];

		return bracket.preview
			? this.eligibleTeamsCountOfBracket(bracketIdx)
			: bracket.participantTournamentTeamIds.length;
	}

	/** {@link bracketsMeta} in the shape it is shipped in, i.e. only what match data is needed for. */
	get bracketsDerivedMeta(): BracketDerivedMeta[] {
		if (!this._derivedMeta) {
			this._derivedMeta = this.brackets.map((bracket) => ({
				id: bracket.id,
				createdAt: bracket.createdAt ?? null,
				preview: bracket.preview,
				everyMatchOver: bracket.everyMatchOver,
				participantTournamentTeamIds: bracket.participantTournamentTeamIds,
				teamsPendingCheckIn: bracket.teamsPendingCheckIn ?? null,
				previewSeeding: bracket.previewSeeding ?? null,
			}));
		}

		return this._derivedMeta;
	}

	/** State of one bracket without its match data, or null if there is no such bracket. */
	bracketMetaByIdx(idx: number): BracketMeta | null {
		return this.bracketsMeta[idx] ?? null;
	}

	/**
	 * The bracket the brackets page shows: `idx` when it's one of the division's visible brackets,
	 * else the first bracket, or the second once the first is over (unless it's an underground bracket).
	 */
	resolveBracketIdx(idx: number | null, divisionIdx: number | null) {
		const visibleBrackets = this.visibleBracketsMetaOfDivision(divisionIdx);
		const isVisible = (bracketIdx: number) =>
			visibleBrackets.some((bracket) => bracket.idx === bracketIdx);

		if (idx !== null && isVisible(idx)) {
			return idx;
		}

		const brackets = this.bracketsMetaOfDivision(divisionIdx);
		const defaultBracket =
			brackets.length <= 1 ||
			brackets[1].isUnderground ||
			!brackets[0].everyMatchOver
				? brackets[0]
				: brackets[1];

		return defaultBracket && isVisible(defaultBracket.idx)
			? defaultBracket.idx
			: (visibleBrackets[0]?.idx ?? 0);
	}

	private builtBracketByIdx(bracketIdx: number): Bracket {
		const memoized = this._brackets[bracketIdx];
		if (memoized) return memoized;

		this.bracketIdxsBeingBuilt.add(bracketIdx);
		try {
			const bracket = this.buildBracket(bracketIdx);
			this._brackets[bracketIdx] = bracket;

			return bracket;
		} finally {
			this.bracketIdxsBeingBuilt.delete(bracketIdx);
		}
	}

	private buildBracket(bracketIdx: number): Bracket {
		invariant(
			this.data,
			`Bracket ${bracketIdx} has no match data loaded, use bracketsMeta or load the bracket in this view's query`,
		);
		const data = this.data;

		const {
			type,
			name,
			sources,
			requiresCheckIn = false,
			startTime = null,
			settings,
		} = this.ctx.settings.bracketProgression[bracketIdx];

		const inProgressStage = data.stage.find((stage) => stage.name === name);

		if (inProgressStage) {
			return createBracket({
				id: inProgressStage.id,
				idx: bracketIdx,
				tournament: this,
				preview: false,
				name,
				sources,
				createdAt: inProgressStage.createdAt,
				requiresCheckIn,
				startTime,
				settings: settings ?? null,
				data: {
					...data,
					group: data.group.filter(
						(group) => group.stageId === inProgressStage.id,
					),
					match: data.match.filter(
						(match) => match.stageId === inProgressStage.id,
					),
					stage: data.stage.filter((stage) => stage.id === inProgressStage.id),
					round: data.round.filter(
						(round) => round.stageId === inProgressStage.id,
					),
				},
				type,
			});
		}

		const { teams, relevantMatchesFinished } = sources
			? this.resolveTeamsFromSources(sources, bracketIdx)
			: this.resolveTeamsFromSignups(bracketIdx);

		const { checkedInTeams, notCheckedInTeams } =
			this.divideTeamsToCheckedInAndNotCheckedIn({
				teams,
				bracketIdx,
				usesRegularCheckIn: !sources,
				requiresCheckIn,
			});

		const checkedInTeamsWithReplaysAvoided = this.followUpBracketSeeding(
			this.bracketCheckInYetToOpen(bracketIdx) ? teams : checkedInTeams,
			{
				sources,
				type,
				settings: settings ?? null,
			},
		);

		return createBracket({
			id: -1 * bracketIdx,
			idx: bracketIdx,
			tournament: this,
			previewSeeding: checkedInTeamsWithReplaysAvoided,
			preview: true,
			name,
			requiresCheckIn,
			startTime,
			settings: settings ?? null,
			type,
			sources,
			createdAt: null,
			participantsReady:
				checkedInTeamsWithReplaysAvoided.length >=
					TOURNAMENT.ENOUGH_TEAMS_TO_START &&
				(!sources || relevantMatchesFinished),
			teamsPendingCheckIn: bracketIdx !== 0 ? notCheckedInTeams : undefined,
		});
	}

	private resolveTeamsFromSources(
		unsortedSources: NonNullable<Progression.ParsedBracket["sources"]>,
		bracketIdx: number,
	) {
		const sources = Progression.sortedSourcesForSeeding(
			unsortedSources,
			this.ctx.settings.bracketProgression,
		);

		const teams: number[] = [];

		let allRelevantMatchesFinished = true;
		for (const source of sources) {
			const sourceBracket = this.bracketByIdx(source.bracketIdx);
			invariant(sourceBracket, "Bracket not found");

			const { teams: sourcedTeams, relevantMatchesFinished } =
				sourceBracket.source({
					placements: source.placements,
					rest: source.rest,
				});
			if (!relevantMatchesFinished) {
				allRelevantMatchesFinished = false;
			}

			// exclude teams the TO overrode to go elsewhere or be eliminated (destinationBracketIdx = -1)
			const withOverriddenTeamsExcluded = sourcedTeams.filter(
				(teamId) =>
					!this.ctx.bracketProgressionOverrides.some(
						(override) =>
							override.sourceBracketIdx === source.bracketIdx &&
							override.tournamentTeamId === teamId &&
							override.destinationBracketIdx !== bracketIdx,
					),
			);

			// a drop out moves the teams below it up, possibly to a placement of this bracket
			// while they already play the bracket they advanced to
			teams.push(
				...withOverriddenTeamsExcluded.filter(
					(teamId) => !this.teamPlaysFollowUpOf(source.bracketIdx, teamId),
				),
			);
		}

		const teamsFromOverride: { id: number; sourceBracketIdx: number }[] = [];
		for (const source of sources) {
			for (const override of this.ctx.bracketProgressionOverrides) {
				if (
					override.sourceBracketIdx !== source.bracketIdx ||
					override.destinationBracketIdx !== bracketIdx
				) {
					continue;
				}

				teamsFromOverride.push({
					id: override.tournamentTeamId,
					sourceBracketIdx: source.bracketIdx,
				});
			}
		}

		const overridesWithoutRepeats = teamsFromOverride
			.filter(({ id }) => !teams.includes(id))
			.sort((a, b) => {
				if (a.sourceBracketIdx !== b.sourceBracketIdx) return 0;

				const bracket = this.bracketByIdx(a.sourceBracketIdx);
				if (!bracket) return 0;

				const aStanding = bracket.standings.find(
					(standing) => standing.team.id === a.id,
				);
				const bStanding = bracket.standings.find(
					(standing) => standing.team.id === b.id,
				);

				if (!aStanding || !bStanding) return 0;

				return aStanding.placement - bStanding.placement;
			})
			.map(({ id }) => id);

		const allTeams = teams.concat(overridesWithoutRepeats);
		const activeTeams = allTeams.filter((teamId) => {
			const team = this.teamById(teamId);
			return team && !team.droppedOut;
		});

		return {
			teams: activeTeams,
			relevantMatchesFinished: allRelevantMatchesFinished,
		};
	}

	/**
	 * Whether the team is a participant of a started bracket that takes its teams from the given one.
	 * Read off the match data (or the shipped meta) and not the built brackets: building a preview
	 * bracket asks its sources for standings, which is where this gets called from.
	 */
	teamPlaysFollowUpOf(bracketIdx: number, tournamentTeamId: number) {
		if (!this.followUpParticipantsByBracketIdx.has(bracketIdx)) {
			this.followUpParticipantsByBracketIdx.set(
				bracketIdx,
				this.followUpParticipants(bracketIdx),
			);
		}

		return this.followUpParticipantsByBracketIdx
			.get(bracketIdx)!
			.has(tournamentTeamId);
	}

	private followUpParticipants(bracketIdx: number) {
		const result = new Set<number>();

		for (const [
			idx,
			bracket,
		] of this.ctx.settings.bracketProgression.entries()) {
			if (
				!bracket.sources?.some((source) => source.bracketIdx === bracketIdx)
			) {
				continue;
			}

			if (!this.data) {
				const meta = this._derivedMeta?.[idx];
				if (!meta || meta.preview) continue;

				for (const teamId of meta.participantTournamentTeamIds) {
					result.add(teamId);
				}
				continue;
			}

			const stage = this.data.stage.find(
				(candidate) => candidate.name === bracket.name,
			);
			if (!stage) continue;

			for (const match of this.data.match) {
				if (match.stageId !== stage.id) continue;

				if (match.opponent1?.id) result.add(match.opponent1.id);
				if (match.opponent2?.id) result.add(match.opponent2.id);
			}
		}

		return result;
	}

	private resolveTeamsFromSignups(bracketIdx: number) {
		return {
			teams: this.teamsOfStartingBracket(bracketIdx)
				.filter((team) => !team.droppedOut)
				.map((team) => team.id),
			relevantMatchesFinished: true,
		};
	}

	/** Index of the bracket the team plays first, a missing or invalid index falls back to the first bracket. */
	startingBracketIdxOfTeam(team: { startingBracketIdx: number | null }) {
		if (typeof team.startingBracketIdx !== "number") return 0;

		const startingBracket = this.ctx.settings.bracketProgression.at(
			team.startingBracketIdx,
		);
		if (!startingBracket || startingBracket.sources) {
			logger.warn("startingBracketIdxOfTeam: Starting bracket index invalid");
			return 0;
		}

		return team.startingBracketIdx;
	}

	/** Teams that play the given starting bracket first, see {@link startingBracketIdxOfTeam}. */
	teamsOfStartingBracket(bracketIdx: number) {
		if (!this.isMultiStartingBracket) return this.ctx.teams;

		return this.ctx.teams.filter(
			(team) => this.startingBracketIdxOfTeam(team) === bracketIdx,
		);
	}

	private followUpBracketSeeding(
		teams: number[],
		bracket: {
			sources: Progression.ParsedBracket["sources"];
			type: Tables["TournamentStage"]["type"];
			settings: Progression.ParsedBracket["settings"] | null;
		},
	) {
		// starting brackets need no adjusting, group stages pair via their own logic
		if (!bracket.sources || bracket.sources.length === 0) return teams;
		if (bracket.type === "round_robin" || bracket.type === "swiss") {
			return teams;
		}

		const sources: Seeding.FollowUpBracketSource[] = [];
		for (const source of Progression.sortedSourcesForSeeding(
			bracket.sources,
			this.ctx.settings.bracketProgression,
		)) {
			const sourceBracket = this.bracketByIdx(source.bracketIdx);
			if (!sourceBracket) {
				logger.warn("followUpBracketSeeding: Source bracket not found");
				return teams;
			}

			const encounters: Array<[number, number]> = [];
			for (const match of sourceBracket.data.match) {
				const oneId = match.opponent1?.id;
				const twoId = match.opponent2?.id;
				if (typeof oneId !== "number" || typeof twoId !== "number") continue;

				encounters.push([oneId, twoId]);
			}

			sources.push({
				standings: sourceBracket.standings.map((standing) => ({
					tournamentTeamId: standing.team.id,
					placement: standing.placement,
				})),
				encounters,
			});
		}

		const groupKeyByTeamId = new Map<number, string>();
		for (const teamId of teams) {
			const groupKey = this.firstGroupKey(teamId, bracket.sources);
			if (groupKey) groupKeyByTeamId.set(teamId, groupKey);
		}

		return Seeding.forFollowUpBracket({
			teams,
			sources,
			groupKeyByTeamId,
			groupCount: eliminationGroupCount(bracket.settings, teams.length),
		});
	}

	/** The group of the earliest bracket the team played on its way through the sources, e.g. its Main group when it came through a Redemption bracket. */
	private firstGroupKey(
		teamId: number,
		sources: NonNullable<Progression.ParsedBracket["sources"]>,
	): string | null {
		for (const source of sources) {
			const standing = this.bracketByIdx(source.bracketIdx)?.standings.find(
				(candidate) => candidate.team.id === teamId,
			);
			if (!standing) continue;

			const earlierSources =
				this.ctx.settings.bracketProgression[source.bracketIdx]?.sources ?? [];

			return (
				this.firstGroupKey(teamId, earlierSources) ??
				`${source.bracketIdx}:${standing.groupId ?? "single"}`
			);
		}

		return null;
	}

	private divideTeamsToCheckedInAndNotCheckedIn({
		teams,
		bracketIdx,
		usesRegularCheckIn,
		requiresCheckIn,
	}: {
		teams: number[];
		bracketIdx: number;
		usesRegularCheckIn: boolean;
		requiresCheckIn: boolean;
	}) {
		const sharedCheckInBracketIdxs = CheckIn.sharedBracketIdxs(
			bracketIdx,
			this.ctx.settings.bracketProgression,
		);

		return teams.reduce<{
			checkedInTeams: number[];
			notCheckedInTeams: number[];
		}>(
			(acc, cur) => {
				const team = this.teamById(cur);
				invariant(team, "Team not found");

				if (usesRegularCheckIn) {
					if (team.checkIns.length > 0 || !this.regularCheckInStartInThePast) {
						acc.checkedInTeams.push(cur);
					} else {
						acc.notCheckedInTeams.push(cur);
					}
				} else if (requiresCheckIn) {
					const isCheckedIn = CheckIn.isCheckedInToBrackets(
						team.checkIns,
						sharedCheckInBracketIdxs,
					);

					if (isCheckedIn) {
						acc.checkedInTeams.push(cur);
					} else {
						acc.notCheckedInTeams.push(cur);
					}
				} else {
					const isCheckedOut = team.checkIns.some(
						(checkIn) =>
							checkIn.bracketIdx === bracketIdx && checkIn.isCheckOut,
					);

					if (isCheckedOut) {
						acc.notCheckedInTeams.push(cur);
					} else {
						acc.checkedInTeams.push(cur);
					}
				}

				return acc;
			},
			{ checkedInTeams: [], notCheckedInTeams: [] },
		);
	}

	/** Affects SP/Skill. Needs the organizer to enable it and conditions like an active ranked season. */
	get ranked() {
		return tournamentIsRanked({
			isSetAsRanked: this.ctx.settings.isRanked,
			startsAt: this.ctx.startsAt,
			minMembersPerTeam: this.minMembersPerTeam,
			isTest: this.isTest,
		});
	}

	/** Test tournaments don't show on the calendar, give out results etc. */
	get isTest() {
		return this.ctx.settings.isTest ?? false;
	}

	/** How many fake teams the organizer can still add: test tournaments only, before the start and up to {@link TOURNAMENT.FAKE_TEAMS_MAX_TOTAL_TEAMS} teams in total. */
	get fakeTeamsAddableCount() {
		if (!this.isTest || this.hasStarted) return 0;

		return Math.max(
			0,
			TOURNAMENT.FAKE_TEAMS_MAX_TOTAL_TEAMS - this.ctx.teams.length,
		);
	}

	/** Where the tournament is held in person, `null` for an online tournament. */
	get venue() {
		return this.ctx.venue;
	}

	/** Held in person (has a venue), gating the LAN only features. */
	get isLan() {
		return this.ctx.venue !== null;
	}

	/** LAN only: playable matches are put on free stations without an organizer placing them. */
	get autoAssignsStations() {
		return this.ctx.settings.autoAssignStations ?? true;
	}

	/** Hidden during preparation, must be opened before bracket start. */
	get isDraft() {
		return this.ctx.settings.isDraft ?? false;
	}

	/** What seeding skill rating this tournament counts for */
	get skillCountsFor() {
		if (this.ranked) {
			return "RANKED";
		}

		// exclude gimmicky tournaments
		if (this.minMembersPerTeam === 4 && !this.ctx.tags?.includes("SPECIAL")) {
			return "UNRANKED";
		}

		return null;
	}

	/** Format: 4v4 (default), 3v3, 2v2 or 1v1. */
	get minMembersPerTeam() {
		return this.ctx.settings.minMembersPerTeam ?? 4;
	}

	/** Teams pick maps during registration instead of the TO. */
	get teamsPrePickMaps() {
		return this.ctx.mapPickingStyle !== "TO";
	}

	/** Team pick configuration, null when the organizer picks the maps. */
	get teamPickSettings(): TeamPickSettings | null {
		if (!this.teamsPrePickMaps) return null;

		return (
			this.ctx.settings.teamPick ?? TeamPick.defaultSettings(rankedModesShort)
		);
	}

	get modesIncluded(): ModeShort[] {
		return modesIncluded(
			this.teamPickSettings ?? undefined,
			this.ctx.toSetMapPool,
		);
	}

	/** Pool the maps of the tournament come from: the organizer's pool, or for team picked tournaments the pool the teams pick from. */
	get mapPool(): MapPool {
		const teamPick = this.teamPickSettings;
		if (!teamPick) return new MapPool(this.ctx.toSetMapPool);

		return TeamPick.effectivePool(teamPick, this.ctx.toSetMapPool);
	}

	/** Organizer picked maps, empty when the teams pick their own (their custom pool is not legal as such). */
	get organizerPickedMapPool() {
		return this.teamsPrePickMaps ? [] : this.ctx.toSetMapPool;
	}

	/** In how many modes a stage may appear in a team's picks, see {@link TeamPick.stageRepeatCap}. */
	get stageRepeatCap() {
		const teamPick = this.teamPickSettings;
		if (!teamPick) return null;

		return TeamPick.stageRepeatCap({ teamPick, pool: this.mapPool });
	}

	/** Rules page (and its nav item) is shown if there are rules or maps to describe. */
	get hasRulesPage() {
		return (
			this.ctx.hasRules ||
			this.ctx.toSetMapPool.length > 0 ||
			this.teamsPrePickMaps
		);
	}

	/** Splatoon 3 pool code for the match: stable so teams rarely change pools, varied enough to avoid the in-game pool size limit. */
	resolvePoolCode({
		hostingTeamId,
		groupLetters,
		bracketNumber,
	}: {
		hostingTeamId: number;
		groupLetters?: string;
		bracketNumber?: number;
	}) {
		const tournamentNameWithoutOnlyLetters = this.ctx.name.replace(
			/[^a-zA-Z ]/g,
			"",
		);
		let prefix = tournamentNameWithoutOnlyLetters
			.split(" ")
			.map((word) => word[0])
			.join("")
			.toUpperCase()
			.slice(0, 3);

		// tournament name without letters
		if (!prefix) {
			prefix = ["AB", "CD", "EF", "GH", "IJ", "KL", "MN", "OP", "QR", "ST"][
				this.ctx.id % 10
			];
		}

		// small tournaments can't fill a pool so use the same suffix every match, kept in 1-9 (0 is not used)
		const globalSuffix =
			this.ctx.teams.length <= 20 ? (this.ctx.id % 9) + 1 : null;

		return {
			prefix,
			suffix:
				globalSuffix ??
				groupLetters ??
				bracketNumber ??
				(hostingTeamId % 9) + 1,
		};
	}

	/** At least one bracket has started. Finalized tournaments count as started. */
	get hasStarted() {
		return this.bracketsMeta.some((bracket) => !bracket.preview);
	}

	get status(): TournamentStatus {
		if (this.ctx.isFinalized) return "FINISHED";

		return this.hasStarted ? "ONGOING" : "UPCOMING";
	}

	get everyBracketOver() {
		if (this.ctx.isFinalized) return true;

		return this.bracketsMeta.every((bracket) => bracket.everyMatchOver);
	}

	teamById(id: number) {
		const team = this.teamsById.get(id);
		if (!team) return;

		return { ...team, seed: this.seedByTeamId.get(id)! };
	}

	/** User ids of the given team's members who played at least one map of the tournament. */
	participatedPlayerUserIdsByTeamId(id: number) {
		const team = this.teamById(id);
		invariant(team, "Team not found");
		const participatedUserIds = this.participatedUserIds;
		invariant(participatedUserIds, "Participated user ids not loaded");

		return team.memberUserIds.filter((userId) =>
			participatedUserIds.has(userId),
		);
	}

	matchStatusById(matchId: number) {
		for (const bracket of this.brackets) {
			// preview brackets have locally generated match ids that can collide with real ones
			if (bracket.preview) continue;

			if (bracket.data.match.some((match) => match.id === matchId)) {
				return bracket.matchStatus(matchId);
			}
		}

		throw new Error("Match not found");
	}

	/** Whether the match exists but is never played: a bracket reset after the winners bracket team won the grand finals. */
	matchWillNotBePlayed(matchId: number) {
		const bracketIdx = this.matchIdToBracketIdx(matchId);
		const bracket =
			bracketIdx === null ? undefined : this.bracketByIdx(bracketIdx);
		if (!bracket) return false;

		return Engine.unneededBracketResetMatchIds(bracket.data).has(matchId);
	}

	/** The stream queue entry the match is in, if any (flagged ones included). */
	streamQueueEntryByMatchId(matchId: number) {
		return this.ctx.streamQueue.find((entry) => entry.matchId === matchId);
	}

	/** The stream queue entry the match is publicly shown as "to be cast" (or being cast) by, if any. */
	publicStreamQueueEntryByMatchId(matchId: number) {
		const entry = this.streamQueueEntryByMatchId(matchId);

		return entry && StreamQueue.isPublic(entry) ? entry : undefined;
	}

	/** The channel casting the match right now, if any. */
	castChannelOfMatch(matchId: number): StreamAccount | null {
		const entry = this.streamQueueEntryByMatchId(matchId);

		return entry?.isOnStream ? entry : null;
	}

	/** Whether the match is held back from starting until it goes on stream or is released. Never in a LAN. */
	isMatchHeldForCast(matchId: number) {
		if (this.isLan) return false;

		const entry = this.streamQueueEntryByMatchId(matchId);

		return entry ? StreamQueue.holdsMatch(entry) : false;
	}

	/** The match the team can play right now: both teams known and no winner yet. */
	startedMatchByTeamId(teamId: number) {
		for (const bracket of this.brackets) {
			if (bracket.preview) continue;

			const statuses = bracket.matchStatuses();
			const startedMatch = bracket.data.match.find(
				(match) =>
					(match.opponent1?.id === teamId || match.opponent2?.id === teamId) &&
					statuses.get(match.id) === "STARTED",
			);
			if (startedMatch) return startedMatch;
		}

		return null;
	}

	matchIdToBracketIdx(matchId: number) {
		const idx = this.brackets.findIndex(
			(bracket) =>
				// preview brackets have locally generated match ids that can collide with real ones
				!bracket.preview &&
				bracket.data.match.some((match) => match.id === matchId),
		);

		if (idx === -1) return null;

		return idx;
	}

	/** Whether the teams schedule the set, see {@link Bracket.hasScheduling}. */
	matchHasScheduling(matchId: number) {
		const bracketIdx = this.matchIdToBracketIdx(matchId);
		if (bracketIdx === null) return false;

		return this.bracketByIdx(bracketIdx)?.hasScheduling ?? false;
	}

	canFinalize(user: OptionalIdObject) {
		// underground bracket can be skipped
		const relevantBrackets = this.bracketsMeta.filter(
			(b) => !b.preview || !b.isUnderground,
		);

		return (
			relevantBrackets.every((b) => b.everyMatchOver) &&
			this.isOrganizer(user) &&
			!this.ctx.isFinalized
		);
	}

	/** Returns the reason if the team can't check in. */
	checkInConditionsFulfilledByTeamId(tournamentTeamId: number) {
		const team = this.teamById(tournamentTeamId);
		invariant(team, "Team not found");

		if (!this.regularCheckInIsOpen && !this.regularCheckInHasEnded) {
			return { isFulfilled: false, reason: "Check in has not yet started" };
		}

		if (team.memberUserIds.length < this.minMembersPerTeam) {
			return {
				isFulfilled: false,
				reason: `Team needs at least ${this.minMembersPerTeam} members`,
			};
		}

		if (this.teamsPrePickMaps && !team.hasMapPool) {
			return { isFulfilled: false, reason: "Team has no map pool set" };
		}

		return { isFulfilled: true, reason: null };
	}

	/** Organizer adds all teams, no public registration. */
	get isInvitational() {
		return this.ctx.settings.isInvitational ?? false;
	}

	/** Teams can look for members via the integrated LFG. Also applies to the solo subs view after registration closes. */
	get lfgEnabled() {
		return this.ctx.settings.enableSubs ?? true;
	}

	/** Players can sign up as subs, listed on the sub list. */
	get hasSubList() {
		return this.lfgEnabled && !this.isInvitational;
	}

	get canAddNewSubPost() {
		if (!this.hasSubList) return false;
		if (this.ctx.isFinalized) return false;

		return (
			!this.ctx.settings.regClosesAt ||
			this.ctx.settings.regClosesAt.equals(this.ctx.startsAt) ||
			this.registrationOpen
		);
	}

	/** Unlike users, the organizer is not limited by the registration closing early. */
	get canAddNewSubPostAsOrganizer() {
		if (!this.hasSubList) return false;

		return !this.everyBracketOver;
	}

	/** Does not limit the organizer adding members to a team. */
	get maxMembersPerTeam() {
		if (this.minMembersPerTeam !== 4) return this.minMembersPerTeam;

		if (this.ctx.settings.maxMembersPerTeam) {
			return this.ctx.settings.maxMembersPerTeam;
		}

		return 6;
	}

	/** Regular check-in = check-in for the whole tournament. */
	get regularCheckInIsOpen() {
		return (
			Temporal.Instant.compare(
				this.regularCheckInStartsAt,
				Temporal.Now.instant(),
			) < 0 &&
			Temporal.Instant.compare(
				this.regularCheckInEndsAt,
				Temporal.Now.instant(),
			) >= 0
		);
	}

	get regularCheckInHasEnded() {
		return (
			Temporal.Instant.compare(this.ctx.startsAt, Temporal.Now.instant()) < 0
		);
	}

	/** Also true once check-in has ended. */
	get regularCheckInStartInThePast() {
		return (
			Temporal.Instant.compare(
				this.regularCheckInStartsAt,
				Temporal.Now.instant(),
			) < 0
		);
	}

	get regularCheckInStartsAt() {
		// elapsed time math so the window stays one hour long across a DST transition
		return this.ctx.startsAt.subtract({
			milliseconds: TOURNAMENT.REGULAR_CHECK_IN_WINDOW_MS,
		});
	}

	get regularCheckInEndsAt() {
		return this.ctx.startsAt;
	}

	/** Set by the organizer, defaults to the start time. */
	get registrationClosesAt() {
		return this.ctx.settings.regClosesAt ?? this.ctx.startsAt;
	}

	get registrationOpen() {
		if (this.isInvitational) return false;

		return (
			Temporal.Instant.compare(
				this.registrationClosesAt,
				Temporal.Now.instant(),
			) >= 0
		);
	}

	/** Always open while running; once finalized only while the start time is inside the current season plus adjacent off-season. */
	get weaponReportingOpen() {
		if (!this.ctx.isFinalized) return true;
		return tournamentInWeaponReportingWindow({
			tournamentStartTime: this.ctx.startsAt,
		});
	}

	/** Teams can add members to their roster while the tournament is in progress without asking the organizer. */
	get autonomousSubs() {
		return this.ctx.settings.autonomousSubs ?? true;
	}

	get playersCanJoinTeams() {
		return this.hasStarted ? this.autonomousSubs : this.registrationOpen;
	}

	/** Whether the user is on the team and can have players join it by its invite link, without the organizer: after the start only while the team is still playing. Leaves out whether the roster has room. */
	canInviteMembers(user: OptionalIdObject, tournamentTeamId: number) {
		const team = this.teamById(tournamentTeamId);
		if (!user || !team?.memberUserIds.includes(user.id)) return false;
		if (!this.playersCanJoinTeams) return false;
		if (!this.hasStarted) return true;

		return (
			!this.everyBracketOver &&
			this.teamMemberOfProgressStatus(user)?.type !== "THANKS_FOR_PLAYING"
		);
	}

	/** Played over many weeks, each starting bracket a division the organizer places teams in. */
	get isLeague() {
		return this.ctx.settings.isLeague === true;
	}

	/** Tier of the division the bracket belongs to, the tournament's own tier when the division has none. */
	divisionTierOfBracket(bracketIdx: number): TournamentTierNumber | null {
		const divisionIdx = this.leagueDivisionOfBracket(bracketIdx);

		return (
			this.args.divisionTiers?.find(
				(division) => division.bracketIdx === divisionIdx,
			)?.tier ?? this.ctx.tier
		);
	}

	/** Many first brackets whose progressions advance independently (so not all teams can meet). */
	get isMultiStartingBracket() {
		return (
			Progression.startingBrackets(this.ctx.settings.bracketProgression)
				.length > 1
		);
	}

	/** When check-in opens for a follow-up bracket that has its own start time, null if it has none. */
	bracketCheckInStartsAt(bracketIdx: number) {
		const startTime =
			this.ctx.settings.bracketProgression[bracketIdx]?.startTime;
		if (!startTime) return null;

		return startTime.subtract({
			milliseconds: TOURNAMENT.BRACKET_CHECK_IN_WINDOW_MS,
		});
	}

	/** Until then the bracket previews every team headed to it, like the starting bracket does before the regular check-in. */
	private bracketCheckInYetToOpen(bracketIdx: number) {
		const bracket = this.ctx.settings.bracketProgression[bracketIdx];
		if (!bracket.requiresCheckIn || !bracket.sources) return false;

		const checkInStartsAt = this.bracketCheckInStartsAt(bracketIdx);

		return Boolean(
			checkInStartsAt &&
				Temporal.Instant.compare(checkInStartsAt, Temporal.Now.instant()) >= 0,
		);
	}

	/**
	 * Whether a follow-up bracket is played the same day as the brackets before it: it has no start time of its own
	 * (the organizer starts it once ready) or starts within hours of the latest bracket started, unlike a next day
	 * bracket of a multi-day tournament. False for a starting bracket.
	 */
	followUpBracketStartsSameDay(bracketIdx: number) {
		const bracket = this.bracketMetaByIdx(bracketIdx);
		if (!bracket || bracket.isStartingBracket) return false;
		if (!bracket.startTime) return true;

		const [firstStartedAt, ...otherStartedAts] = this.bracketsMeta.flatMap(
			(meta) => (!meta.preview && meta.createdAt ? [meta.createdAt] : []),
		);
		if (!firstStartedAt) return false;

		const latestStartedAt = latest(firstStartedAt, ...otherStartedAts);

		return (
			bracket.startTime.epochMilliseconds - latestStartedAt.epochMilliseconds <=
			TOURNAMENT.SAME_DAY_FOLLOW_UP_BRACKET_MAX_GAP_MS
		);
	}

	canCheckInToBracket(bracketIdx: number, user: OptionalIdObject) {
		const bracket = this.bracketMetaByIdx(bracketIdx);
		// using regular check-in
		if (!bracket?.sources || !bracket.teamsPendingCheckIn) return false;

		if (bracket.startTime) {
			const checkInOpen =
				Temporal.Instant.compare(
					this.bracketCheckInStartsAt(bracketIdx)!,
					Temporal.Now.instant(),
				) < 0 &&
				Temporal.Instant.compare(bracket.startTime, Temporal.Now.instant()) >=
					0;

			if (!checkInOpen) return false;
		}

		const team = this.teamMemberOfByUser(user);
		if (!team) return false;

		return bracket.teamsPendingCheckIn.includes(team.id);
	}

	/** E.g. "Round 1.1" for a match of the bracket, also one of a preview bracket or of a swiss round not generated yet. */
	roundNameOfMatch(
		bracket: Bracket,
		match: Pick<MatchData, "groupId" | "roundId" | "number">,
	): string | undefined {
		if (bracket.type === "round_robin") {
			const group = bracket.data.group.find(
				(candidate) => candidate.id === match.groupId,
			);
			const round = bracket.data.round.find(
				(candidate) => candidate.id === match.roundId,
			);

			return `Groups ${group?.number ? groupNumberToLetters(group.number) : ""}${round?.number ?? ""}.${match.number}`;
		}
		if (bracket.type === "swiss") {
			const group = bracket.data.group.find(
				(candidate) => candidate.id === match.groupId,
			);
			const round = bracket.data.round.find(
				(candidate) => candidate.id === match.roundId,
			);

			const oneGroupOnly = bracket.data.group.length === 1;
			const groupPrefix = oneGroupOnly
				? ""
				: `Group ${group?.number ? groupNumberToLetters(group.number) : ""} `;

			return `Swiss ${groupPrefix}${round?.number ?? ""}.${match.number}`;
		}
		if (isEliminationType(bracket.type)) {
			const roundsArgs = {
				bracketData: bracket.data,
				groupId: match.groupId,
			};
			const rounds =
				bracket.type === "single_elimination"
					? getRounds({ type: "single", ...roundsArgs })
					: [
							...getRounds({ type: "winners", ...roundsArgs }),
							...getRounds({ type: "losers", ...roundsArgs }),
						];

			const round = rounds.find((candidate) => candidate.id === match.roundId);

			if (round) {
				const specifier = () => {
					if (
						[
							TOURNAMENT.ROUND_NAMES.WB_FINALS,
							TOURNAMENT.ROUND_NAMES.GRAND_FINALS,
							TOURNAMENT.ROUND_NAMES.BRACKET_RESET,
							TOURNAMENT.ROUND_NAMES.FINALS,
							TOURNAMENT.ROUND_NAMES.LB_FINALS,
							TOURNAMENT.ROUND_NAMES.LB_SEMIS,
							TOURNAMENT.ROUND_NAMES.THIRD_PLACE_MATCH,
						].includes(round.name as any)
					) {
						return "";
					}

					const roundNameEndsInDigit = /\d$/.test(round.name);

					if (!roundNameEndsInDigit) {
						return ` ${match.number}`;
					}

					return `.${match.number}`;
				};
				const group =
					bracket.data.group.length > 1
						? bracket.data.group.find(
								(candidate) => candidate.id === match.groupId,
							)
						: undefined;
				const groupPrefix = group
					? `Group ${groupNumberToLetters(group.number)} `
					: "";

				return `${groupPrefix}${round.name}${specifier()}`;
			}
		} else {
			assertUnreachable(bracket.type);
		}

		return undefined;
	}

	/** @example matchContextNamesById(123) // { bracketName: "Groups Stage", roundName: "Round 1.1", roundNameWithoutMatchIdentifier: "Round 1" } */
	matchContextNamesById(matchId: number) {
		let bracketName: string | undefined;
		let roundName: string | undefined;

		search: for (const bracket of this.startedBrackets) {
			for (const match of bracket.data.match) {
				if (match.id === matchId) {
					bracketName = bracket.name;
					roundName = this.roundNameOfMatch(bracket, match);

					break search;
				}
			}
		}

		const roundNameWithoutMatchIdentifier = (name?: string) => {
			if (!name) return;

			if (name.includes("Semis")) {
				return name.replace(/\d/g, "").trim();
			}

			return name.split(".")[0];
		};

		return {
			bracketName: bracketName ?? "Main bracket",
			roundName,
			roundNameWithoutMatchIdentifier:
				roundNameWithoutMatchIdentifier(roundName),
		};
	}

	bracketByIdx(idx: number) {
		if (!this.ctx.settings.bracketProgression[idx]) return null;
		// a bracket sourcing teams from itself (directly or via another bracket) can't be built
		if (this.bracketIdxsBeingBuilt.has(idx)) return null;

		return this.builtBracketByIdx(idx);
	}

	ownedTeamByUser(user: OptionalIdObject) {
		if (!user) return null;

		return this.ctx.teams.find((team) => team.ownerUserId === user.id) ?? null;
	}

	/** A user can be a member of multiple teams, this returns the most recently joined one. */
	teamMemberOfByUser(user: OptionalIdObject) {
		if (!user) return null;

		const teams = this.ctx.teams.filter((team) =>
			team.memberUserIds.includes(user.id),
		);
		if (teams.length <= 1) return teams[0] ?? null;

		const latestTeamId = this.ctx.latestTeamIdByDuplicatedUserId[user.id];
		return teams.find((team) => team.id === latestTeamId) ?? teams[0];
	}

	/** Generating a preview bracket is expensive, prefer this over filtering {@link brackets} for the started ones. */
	private get startedBrackets(): Bracket[] {
		const data = this.data;
		if (!data) return this.brackets.filter((bracket) => !bracket.preview);

		return this.ctx.settings.bracketProgression.flatMap(
			(progressionBracket, idx) =>
				data.stage.some((stage) => stage.name === progressionBracket.name)
					? [this.builtBracketByIdx(idx)]
					: [],
		);
	}

	/** Null if not participating. e.g. "WAITING_FOR_MATCH", or "WAITING_FOR_CAST" when ready but held for the cast. */
	teamMemberOfProgressStatus(user: OptionalIdObject) {
		const team = this.teamMemberOfByUser(user);
		if (!team) return null;

		const startedBrackets = this.startedBrackets;

		if (startedBrackets.length === 0 && !this.regularCheckInIsOpen) {
			return null;
		}

		for (const bracket of startedBrackets) {
			for (const match of bracket.data.match) {
				const matchLocation = {
					matchId: match.id,
					bracketIdx: bracket.idx,
					groupId: match.groupId,
				};
				const isParticipant =
					match.opponent1?.id === team.id || match.opponent2?.id === team.id;
				const isNotFinished =
					match.opponent1 && match.opponent2 && !match.winnerSide;
				const isWaitingForTeam =
					(match.opponent1 && match.opponent1.id === null) ||
					(match.opponent2 && match.opponent2.id === null);

				if (isParticipant && isNotFinished && !isWaitingForTeam) {
					const otherTeam = this.teamById(
						match.opponent1!.id === team.id
							? match.opponent2!.id!
							: match.opponent1!.id!,
					)!;

					const otherTeamBusyWithPreviousMatch =
						bracket.type === "round_robin" &&
						bracket.data.match.find(
							(candidate) =>
								(candidate.opponent1?.id === otherTeam.id ||
									candidate.opponent2?.id === otherTeam.id) &&
								!candidate.winnerSide,
						)?.id !== match.id;

					if (otherTeamBusyWithPreviousMatch) {
						return { type: "WAITING_FOR_MATCH", ...matchLocation } as const;
					}

					if (this.isMatchHeldForCast(match.id)) {
						return { type: "WAITING_FOR_CAST", ...matchLocation } as const;
					}

					return {
						type: "MATCH",
						matchId: match.id,
						opponent: otherTeam.name,
						opponentId: otherTeam.id,
					} as const;
				}

				if (isParticipant && isWaitingForTeam) {
					return { type: "WAITING_FOR_MATCH", ...matchLocation } as const;
				}
			}
		}

		if (team.checkIns.length === 0 && this.regularCheckInIsOpen) {
			return {
				type: "CHECKIN",
				canCheckIn: this.checkInConditionsFulfilledByTeamId(team.id)
					.isFulfilled,
			} as const;
		}

		for (const bracketIdx of this.ctx.settings.bracketProgression.keys()) {
			const bracket = this.bracketMetaByIdx(bracketIdx);
			if (!bracket?.teamsPendingCheckIn?.includes(team.id)) continue;

			// a follow-up bracket's check-in only opens an hour before it starts
			return this.canCheckInToBracket(bracketIdx, user)
				? ({ type: "CHECKIN", bracketIdx } as const)
				: ({
						type: "WAITING_FOR_BRACKET",
						bracketIdx,
						awaitsCheckIn: true,
					} as const);
		}

		for (const bracket of startedBrackets) {
			if (bracket.type !== "swiss") continue;
			// dropped out teams and runs ended early by the advance threshold get no further rounds
			if (bracket.everyMatchOver || team.droppedOut) continue;

			const isParticipant = bracket.participantTournamentTeamIds.includes(
				team.id,
			);

			const teamsMatches = bracket.data.match.filter(
				(match) =>
					match.opponent1?.id === team.id || match.opponent2?.id === team.id,
			);
			const notAllRoundsGenerated =
				teamsMatches.length !== bracket.swissRoundCount;

			const advanceThreshold = bracket.settings?.advanceThreshold;
			const runEndedEarly = advanceThreshold
				? calculateTeamStatus({
						...swissTeamRecord(teamsMatches, team.id),
						advanceThreshold,
						roundCount: bracket.swissRoundCount,
					}) !== "active"
				: false;

			if (isParticipant && notAllRoundsGenerated && !runEndedEarly) {
				return { type: "WAITING_FOR_ROUND" } as const;
			}
		}

		for (const bracket of this.brackets) {
			if (!bracket.preview) continue;

			const isParticipant = bracket.participantTournamentTeamIds.includes(
				team.id,
			);

			if (isParticipant) {
				return {
					type: "WAITING_FOR_BRACKET",
					bracketIdx: bracket.idx,
				} as const;
			}
		}

		if (team.checkIns.length === 0) return null;

		if (!team.droppedOut) {
			for (const bracket of startedBrackets) {
				if (bracket.type !== "round_robin" || bracket.everyMatchOver) {
					continue;
				}

				const isParticipant = bracket.participantTournamentTeamIds.includes(
					team.id,
				);
				const hasFollowUpBrackets = this.ctx.settings.bracketProgression.some(
					(progressionBracket) =>
						progressionBracket.sources?.some(
							(source) => source.bracketIdx === bracket.idx,
						),
				);

				if (isParticipant && hasFollowUpBrackets) {
					return { type: "WAITING_FOR_GROUPS" } as const;
				}
			}
		}

		return { type: "THANKS_FOR_PLAYING" } as const;
	}

	/** For fixing wrongly reported scores. A match can be reopened as long as no match following it has started or been ended. */
	matchCanBeReopened(matchId: number) {
		if (this.ctx.isFinalized) return false;

		const allMatches = this.brackets.flatMap((eachBracket) =>
			// preview matches have no real ids and don't block anything
			eachBracket.preview ? [] : eachBracket.data.match,
		);
		const match = allMatches.find((candidate) => candidate.id === matchId);
		if (!match) {
			logger.error("matchCanBeReopened: Match not found");
			return false;
		}

		const bracketIdx = this.matchIdToBracketIdx(matchId);

		if (typeof bracketIdx !== "number") {
			logger.error("matchCanBeReopened: Bracket not found");
			return false;
		}

		const bracket = this.bracketByIdx(bracketIdx);
		invariant(bracket, "Bracket not found");

		if (
			this.matchAffectsAnotherBracket({
				match,
				matchBracket: bracket,
				bracketIdx,
			})
		) {
			return false;
		}

		// BYE match
		if (!match.opponent1 || !match.opponent2) return false;

		// in round robin all matches are independent from one another
		if (bracket.type === "round_robin") {
			return true;
		}

		// swiss rounds are generated one by one so a following match blocks even if not started
		if (bracket.type === "swiss") {
			return this.followingMatches(matchId).length === 0;
		}

		return !Engine.matchHasResultDownstream(bracket.data, matchId);
	}

	private matchAffectsAnotherBracket({
		match,
		matchBracket,
		bracketIdx,
	}: {
		match: MatchData;
		matchBracket: Bracket;
		bracketIdx: number;
	}) {
		const ongoingFollowUpBrackets = this.brackets.filter(
			(b) => !b.preview && b.sources?.some((s) => s.bracketIdx === bracketIdx),
		);

		if (ongoingFollowUpBrackets.length === 0) return false;
		if (matchBracket.type === "round_robin" || matchBracket.type === "swiss") {
			return true;
		}

		const participantInAnotherBracket = ongoingFollowUpBrackets
			.flatMap((b) => b.participantTournamentTeamIds)
			.some(
				(tournamentTeamId) =>
					tournamentTeamId === match.opponent1?.id ||
					tournamentTeamId === match.opponent2?.id,
			);

		return participantInAnotherBracket;
	}

	/** Later matches of the same bracket & stage sharing a participant with the given match. */
	followingMatches(matchId: number) {
		const match = this.brackets
			.flatMap((eachBracket) => eachBracket.data.match)
			.find((candidate) => candidate.id === matchId);
		if (!match) {
			logger.error("followingMatches: Match not found");
			return [];
		}
		const bracket = this.brackets.find((candidate) =>
			candidate.data.match.some((bracketMatch) => bracketMatch.id === matchId),
		);
		if (!bracket) {
			logger.error("followingMatches: Bracket not found");
			return [];
		}

		return bracket.data.match
			.filter(
				(match2) => match2.stageId === match.stageId && match2.id !== match.id,
			)
			.filter((match2) => {
				const hasSameParticipant =
					match2.opponent1?.id === match.opponent1?.id ||
					match2.opponent1?.id === match.opponent2?.id ||
					match2.opponent2?.id === match.opponent1?.id ||
					match2.opponent2?.id === match.opponent2?.id;

				const comesAfter =
					match2.groupId > match.groupId || match2.roundId > match.roundId;

				return hasSameParticipant && comesAfter;
			});
	}

	isAdmin(user: OptionalIdObject) {
		return hasPermission(this.ctx, "ADMIN", user);
	}

	canEditEventInfo(user: OptionalIdObject) {
		return hasPermission(this.ctx, "EDIT_EVENT_INFO", user);
	}

	canEditTournamentNames(user: OptionalIdObject) {
		return hasPermission(this.ctx, "EDIT_IN_GAME_NAMES", user);
	}

	isOrganizer(user: OptionalIdObject) {
		return hasPermission(this.ctx, "ORGANIZE", user);
	}

	isOrganizerOrStreamer(user: OptionalIdObject) {
		return hasPermission(this.ctx, "MANAGE_MATCHES", user);
	}

	/** Reporting and undoing games of any match, and setting the teams' active rosters it needs, e.g. a streamer reporting the game they just cast or a pool captain running their pool. */
	canReportAnyScore(user: OptionalIdObject) {
		return hasPermission(this.ctx, "REPORT_SCORES", user);
	}

	/** LAN: viewing the stations board. Moving matches on it is for {@link isOrganizerOrStreamer}. */
	canSeeStationsBoard(user: OptionalIdObject) {
		return this.isOrganizerOrStreamer(user) || this.canReportAnyScore(user);
	}

	/** Live streams of the tournament, empty in the views whose query did not ship them. */
	get streams(): TournamentStream[] {
		return this.args.streams ?? [];
	}

	/** Most viewed stream of every participant streaming the tournament right now, keyed by their user id. */
	get streamingParticipants(): Map<number, TournamentStream> {
		if (!this.hasStarted || this.everyBracketOver) return new Map();

		const result = new Map<number, TournamentStream>();
		for (const stream of this.streams) {
			if (stream.userId === null) continue;

			const existing = result.get(stream.userId);
			if (!existing || stream.viewerCount > existing.viewerCount) {
				result.set(stream.userId, stream);
			}
		}

		return result;
	}

	get streamingParticipantIds(): number[] {
		return [...this.streamingParticipants.keys()];
	}
}

/** A team's swiss set record off its match data, a BYE counting as a win. */
function swissTeamRecord(matches: MatchData[], teamId: number) {
	let wins = 0;
	let losses = 0;

	for (const match of matches) {
		const side =
			match.opponent1?.id === teamId
				? "opponent1"
				: match.opponent2?.id === teamId
					? "opponent2"
					: null;
		if (!side) continue;

		if (!match.opponent1 || !match.opponent2) {
			wins++;
			continue;
		}
		if (!match.winnerSide) continue;

		if (match.winnerSide === side) {
			wins++;
		} else {
			losses++;
		}
	}

	return { wins, losses };
}
