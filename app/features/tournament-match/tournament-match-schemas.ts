import { add } from "date-fns";
import * as v from "valibot";
import { array, datetime, idConstant } from "~/form/fields";
import { modeShort, stageId, weaponSplId } from "~/utils/schema";
import { TOURNAMENT } from "../tournament/tournament-constants";
import { LEAGUE_SCHEDULING } from "./core/LeagueScheduling";

const CANDIDATE_MAX_DAYS_AHEAD = 60;

/** An id as the page passes it, a number, so the mutations' inputs are typed. */
const numericId = v.pipe(v.number(), v.integer(), v.minValue(1));
const nonNegativeInteger = v.pipe(v.number(), v.integer(), v.minValue(0));

const reportedMatchPosition = v.pipe(
	v.number(),
	v.integer(),
	v.minValue(0),
	v.maxValue(Math.max(...TOURNAMENT.AVAILABLE_BEST_OF) - 1),
);

const ko = v.optional(v.nullable(v.boolean()));

const matchRefEntries = {
	tournamentId: numericId,
	matchId: numericId,
};

/** The set a mutation of the match page acts on. */
export const matchRefSchema = v.object(matchRefEntries);

export const reportScoreSchema = v.object({
	...matchRefEntries,
	winnerTeamId: numericId,
	position: reportedMatchPosition,
	ko,
});

export const undoReportScoreSchema = v.object({
	...matchRefEntries,
	position: reportedMatchPosition,
});

export const setActiveRosterSchema = v.object({
	...matchRefEntries,
	teamId: numericId,
	roster: v.array(numericId),
});

export const updateReportedScoreSchema = v.object({
	...matchRefEntries,
	resultId: numericId,
	rosters: v.tuple([v.array(numericId), v.array(numericId)]),
	ko,
});

export const banPickSchema = v.object({
	...matchRefEntries,
	/** How many picks/bans the page showed, a mismatch means it was out of date */
	pickBanEventCount: nonNegativeInteger,
	stageId: v.optional(stageId),
	mode: v.optional(modeShort),
	mapListIndex: v.optional(nonNegativeInteger),
});

export const endSetSchema = v.object({
	...matchRefEntries,
	/** `null` picks the winner at random. */
	winnerTeamId: v.nullable(numericId),
});

export const reportWeaponSchema = v.object({
	...matchRefEntries,
	mapIndex: nonNegativeInteger,
	weaponSplId,
});

export const undoWeaponReportSchema = v.object({
	...matchRefEntries,
	mapIndex: nonNegativeInteger,
});

export const acceptProposalSchema = v.object({
	...matchRefEntries,
	proposalId: numericId,
});

const leagueTimeField = (label: "labels.candidateTime" | "labels.setTime") =>
	datetime({
		label,
		min: () => new Date(),
		max: () => add(new Date(), { days: CANDIDATE_MAX_DAYS_AHEAD }),
		minMessage: "errors.dateInPast",
	});

/** A team's full set of candidate times for its league set, replacing what it had up. */
export const proposeLeagueTimesSchema = v.object({
	tournamentId: idConstant(),
	matchId: idConstant(),
	times: array({
		bottomText: "bottomTexts.candidateTimes",
		max: LEAGUE_SCHEDULING.MAX_OPEN_PROPOSALS_PER_TEAM,
		field: leagueTimeField("labels.candidateTime"),
	}),
});

/** The organizer's final say on when the set is played. */
export const organizerSetLeagueTimeSchema = v.object({
	tournamentId: idConstant(),
	matchId: idConstant(),
	scheduledAt: leagueTimeField("labels.setTime"),
});
