import * as v from "valibot";
import {
	ACTION_TYPES,
	WHO_SIDES,
} from "~/features/tournament-bracket/tournament-bracket-constants";
import * as LeagueScheduling from "~/features/tournament-match/core/LeagueScheduling";
import {
	coerceNumber,
	id,
	modeShort,
	numericEnum,
	stageId,
} from "~/utils/schema";
import {
	TOURNAMENT,
	TOURNAMENT_ROUND_SECTIONS,
} from "../tournament/tournament-constants";
import * as PickBan from "./core/PickBan";
import * as PreparedMaps from "./core/PreparedMaps";

export const bracketIdx = v.pipe(
	coerceNumber(),
	v.integer(),
	v.minValue(0),
	v.maxValue(100),
);

const customPickBanStep = v.object({
	action: v.picklist(ACTION_TYPES),
	side: v.optional(v.picklist(WHO_SIDES)),
});

const customPickBanFlow = v.optional(
	v.nullable(
		v.object({
			preSet: v.array(customPickBanStep),
			postGame: v.array(customPickBanStep),
		}),
	),
);

const tournamentRoundMaps = v.object({
	roundId: v.pipe(v.number(), v.integer(), v.minValue(0)),
	section: v.nullable(v.picklist(TOURNAMENT_ROUND_SECTIONS)),
	list: v.optional(
		v.nullable(
			v.array(
				v.object({
					mode: modeShort,
					stageId,
				}),
			),
		),
	),
	modes: v.optional(v.nullable(v.array(modeShort))),
	count: numericEnum(TOURNAMENT.AVAILABLE_BEST_OF),
	type: v.picklist(["BEST_OF", "PLAY_ALL"]),
	pickBan: v.nullish(v.picklist(PickBan.types)),
	customFlow: customPickBanFlow,
	isPlayableAt: v.nullish(v.pipe(v.number(), v.integer(), v.minValue(0))),
});
const tournamentRoundMapsList = v.pipe(
	v.array(tournamentRoundMaps),
	v.check(
		(maps) => LeagueScheduling.playableAtsAreAscending(maps),
		"A round can't be playable before the round preceding it",
	),
);

/** An index of a bracket as the page passes it, a number, so the mutations' inputs are typed. */
const numericBracketIdx = v.pipe(
	v.number(),
	v.integer(),
	v.minValue(0),
	v.maxValue(100),
);
/** An id as the page passes it, a number, so the mutations' inputs are typed. */
const numericId = v.pipe(v.number(), v.integer(), v.minValue(1));

/** Which bracket (and group, and league division) the brackets page shows, as its search params name them. */
export const tournamentBracketsViewSchema = v.object({
	idx: v.nullable(v.pipe(v.number(), v.integer(), v.minValue(0))),
	group: v.nullable(v.pipe(v.number(), v.integer())),
	division: v.nullable(v.pipe(v.number(), v.integer(), v.minValue(0))),
});

export type TournamentBracketsView = v.InferOutput<
	typeof tournamentBracketsViewSchema
>;

export const startBracketSchema = v.object({
	tournamentId: numericId,
	bracketIdx: numericBracketIdx,
	thirdPlaceMatchLinked: v.boolean(),
	isRealtime: v.boolean(),
	maps: tournamentRoundMapsList,
});

export const prepareMapsSchema = v.object({
	tournamentId: numericId,
	bracketIdx: numericBracketIdx,
	maps: tournamentRoundMapsList,
	thirdPlaceMatchLinked: v.boolean(),
	eliminationTeamCount: v.optional(
		v.pipe(
			v.number(),
			v.check(
				(val) => !val || PreparedMaps.isValidMaxEliminationTeamCount(val),
			),
		),
	),
});

export const advanceBracketSchema = v.object({
	tournamentId: numericId,
	groupId: numericId,
	bracketIdx: numericBracketIdx,
});

export const unadvanceBracketSchema = v.object({
	tournamentId: numericId,
	groupId: numericId,
	roundId: numericId,
	bracketIdx: numericBracketIdx,
});

export const bracketCheckInSchema = v.object({
	tournamentId: numericId,
	bracketIdx: numericBracketIdx,
});

export const overrideBracketProgressionSchema = v.object({
	tournamentId: numericId,
	tournamentTeamId: numericId,
	sourceBracketIdx: numericBracketIdx,
	destinationBracketIdx: v.union([numericBracketIdx, v.literal(-1)]),
});

export const matchPageParamsSchema = v.object({ id, mid: id });

export const tournamentTeamPageParamsSchema = v.object({
	id,
	tid: id,
});

export type TournamentBadgeReceivers = v.InferOutput<typeof badgeReceivers>;

const badgeReceivers = v.array(
	v.object({
		badgeId: id,
		tournamentTeamId: id,
		userIds: v.pipe(v.array(id), v.minLength(1), v.maxLength(50)),
	}),
);

export type TournamentTrophyReceiver = v.InferOutput<typeof trophyReceiver>;

const trophyReceiver = v.object({
	trophyId: id,
	userIds: v.pipe(v.array(id), v.minLength(1), v.maxLength(50)),
});

export const finalizeTournamentSchema = v.object({
	tournamentId: numericId,
	badgeReceivers: v.nullish(badgeReceivers),
	trophyReceiver: v.nullish(trophyReceiver),
});
