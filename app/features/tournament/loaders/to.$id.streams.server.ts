import type { LoaderFunctionArgs } from "react-router";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import type {
	Tournament,
	TournamentStream,
} from "~/features/tournament-bracket/core/Tournament";
import {
	fetchTournamentStreams,
	tournamentFromParams,
} from "~/features/tournament-bracket/core/Tournament.server";
import { cachedMatchNoScreen } from "~/features/tournament-match/core/matchNoScreen.server";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import type { SerializeFrom } from "~/utils/remix";

export type TournamentStreamsLoaderData = SerializeFrom<typeof loader>;

export const loader = async ({ params }: LoaderFunctionArgs) => {
	const { tournament, tournamentId, user } = await tournamentFromParams(
		params,
		{ for: "view" },
	);

	const streams = await fetchTournamentStreams(tournamentId);

	const showsScreenLegality =
		tournament.ctx.settings.enableNoScreenToggle && user
			? await MatchProfileRepository.hasNoScreenByUserId(user.id)
			: false;

	return {
		streams: showsScreenLegality
			? await withScreenLegality(streams, tournament)
			: streams.map((stream) => ({ ...stream, screenLegal: undefined })),
		...(await UserCardRepository.findAllByUserIds({
			userIds: streams.flatMap((stream) =>
				stream.userId !== null ? [stream.userId] : [],
			),
		})),
	};
};

/** Marks each stream with whether Splattercolor Screen can be played in the match it shows, `undefined` when it shows no match in progress. */
async function withScreenLegality(
	streams: TournamentStream[],
	tournament: Tournament,
) {
	const result: Array<TournamentStream & { screenLegal?: boolean }> = [];

	for (const stream of streams) {
		const match = streamedMatch(stream, tournament);
		const opponentOneId = match?.opponent1?.id;
		const opponentTwoId = match?.opponent2?.id;

		if (!match || !opponentOneId || !opponentTwoId) {
			result.push({ ...stream, screenLegal: undefined });
			continue;
		}

		const noScreen = await cachedMatchNoScreen({
			matchId: match.id,
			opponentOneId,
			opponentTwoId,
			playerIds: [opponentOneId, opponentTwoId].flatMap(
				(teamId) => tournament.teamById(teamId)?.memberUserIds ?? [],
			),
		});

		result.push({ ...stream, screenLegal: !noScreen });
	}

	return result;
}

/** The match in progress a stream shows: the one its team plays, or for a cast the one it casts. */
function streamedMatch(stream: TournamentStream, tournament: Tournament) {
	if (stream.teamId !== null) {
		return tournament.startedMatchByTeamId(stream.teamId);
	}

	const castedMatch = tournament.ctx.castedMatchesInfo?.castedMatches.find(
		(candidate) => LiveStream.isSameAccount(candidate, stream),
	);
	if (!castedMatch) return null;

	const bracketIdx = tournament.matchIdToBracketIdx(castedMatch.matchId);
	if (bracketIdx === null) return null;

	const bracket = tournament.bracketByIdx(bracketIdx);
	if (bracket?.matchStatus(castedMatch.matchId) !== "STARTED") return null;

	return (
		bracket.data.match.find((match) => match.id === castedMatch.matchId) ?? null
	);
}
