import * as v from "valibot";
import { id, modeShort, stageId } from "~/utils/schema";

export const updateMapPoolSchema = v.object({
	tournamentId: id,
	mapPool: v.array(v.object({ stageId, mode: modeShort })),
});

export const tournamentUserSchema = v.object({
	tournamentId: id,
	userId: id,
});

export const addTeamPlayersSchema = v.object({
	tournamentId: id,
	teamId: id,
});

export const joinTeamSchema = v.object({
	tournamentId: id,
	inviteCode: v.pipe(v.string(), v.maxLength(100)),
});
