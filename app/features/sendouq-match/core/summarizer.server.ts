import type { Tables } from "~/db/tables";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";

type MatchForSummarizing = {
	mapList: Array<{ mode: ModeShort; stageId: StageId }>;
	groupAlpha: { id: number };
	groupBravo: { id: number };
};

export function summarizeMaps({
	match,
	season,
	winners,
	members,
}: {
	match: MatchForSummarizing;
	season: number;
	winners: ("ALPHA" | "BRAVO")[];
	members: { id: number; groupId: number }[];
}) {
	const result: Array<Tables["MapResult"]> = [];

	const playedMaps = match.mapList.slice(0, winners.length);

	for (const [i, map] of playedMaps.entries()) {
		const winnerSide = winners[i];
		const winnerGroupId =
			winnerSide === "ALPHA" ? match.groupAlpha.id : match.groupBravo.id;

		const winnerPlayers = members.filter((p) => p.groupId === winnerGroupId);
		const loserPlayers = members.filter((p) => p.groupId !== winnerGroupId);

		for (const winner of winnerPlayers) {
			result.push({
				userId: winner.id,
				wins: 1,
				losses: 0,
				mode: map.mode,
				stageId: map.stageId,
				season,
			});
		}

		for (const loser of loserPlayers) {
			result.push({
				userId: loser.id,
				wins: 0,
				losses: 1,
				mode: map.mode,
				stageId: map.stageId,
				season,
			});
		}
	}

	return result;
}
