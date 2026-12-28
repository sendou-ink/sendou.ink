import * as v from "valibot";
import { checkboxGroupDynamic, idConstant, textArea } from "~/form/fields";
import { id, weaponSplId } from "~/utils/schema";
import { SENDOUQ } from "../sendouq/q-constants";

const mapIndex = v.pipe(v.number(), v.integer(), v.minValue(0));
/** An id as the page passes it, a number, so the mutations' inputs are typed. */
const numericId = v.pipe(v.number(), v.integer(), v.minValue(1));

export const matchIdSchema = v.object({
	matchId: id,
});

export const cancelMatchFormSchema = v.object({
	matchId: idConstant(),
	nominatedUserIds: checkboxGroupDynamic({
		label: "labels.cancelNominatedPlayers",
		bottomText: "bottomTexts.cancelNominatedPlayers",
		minLength: 1,
	}),
	reason: textArea({
		label: "labels.reason",
		maxLength: SENDOUQ.CANCEL_REASON_MAX_LENGTH,
	}),
});

export const reportScoreSchema = v.object({
	matchId: id,
	winnerId: numericId,
	reportedCount: v.pipe(v.number(), v.integer(), v.minValue(0)),
	confirmingReportedAt: v.optional(
		v.pipe(v.number(), v.integer(), v.minValue(0)),
	),
});

export const lookAgainSchema = v.object({
	matchId: id,
	previousGroupId: id,
});

export const castContinueVoteSchema = v.object({
	matchId: id,
	isContinuing: v.boolean(),
});

export const matchMapIndexSchema = v.object({
	matchId: id,
	mapIndex,
});

export const reportWeaponSchema = v.object({
	matchId: id,
	mapIndex,
	weaponSplId,
});
