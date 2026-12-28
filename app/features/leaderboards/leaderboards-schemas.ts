import * as v from "valibot";
import type { SkillTeamIdentifier } from "~/features/mmr/mmr-utils";

export const teamLeaderboardEntrySchema = v.object({
	season: v.pipe(v.number(), v.integer(), v.minValue(0)),
	identifier: v.pipe(
		v.string(),
		v.regex(/^\d+-\d+-\d+-\d+$/),
		v.custom<SkillTeamIdentifier>(() => true),
	),
});
