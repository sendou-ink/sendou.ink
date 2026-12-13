import { isAfter, subDays } from "date-fns";
import type { LoaderFunctionArgs } from "react-router";
import { getUser } from "~/features/auth/core/user.server";
import * as TournamentHelpdesk from "~/features/helpdesk/core/TournamentHelpdesk";
import * as HelpdeskInbox from "~/features/helpdesk/HelpdeskInbox.server";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import { TOURNAMENT } from "~/features/tournament/tournament-constants";
import {
	canSeeTournamentFriendCodes,
	requireTournamentVisible,
	type TournamentLayoutData,
	tournamentDataCached,
} from "~/features/tournament-bracket/core/Tournament.server";
import * as TournamentMatchVodRepository from "~/features/tournament-bracket/TournamentMatchVodRepository.server";
import * as StreamQueue from "~/features/tournament-stream-queue/core/StreamQueue";
import { hasPermission } from "~/modules/permissions/utils";
import { databaseTimestampToDate } from "~/utils/dates";
import { parseParams } from "~/utils/remix.server";
import { idObject } from "~/utils/schema";

export type TournamentLoaderData = {
	tournament: TournamentLayoutData;
	/** Count for the streams tab badge; the streams view loads the actual streams itself. */
	streamsCount: number;
	/** Count for the helpdesk tab badge, for the organizers of a tournament with the helpdesk on. */
	helpdeskWaitingCount: number | undefined;
	friendCodes:
		| Awaited<
				ReturnType<typeof TournamentRepository.findFriendCodesByTournamentId>
		  >
		| undefined;
	preparedMaps:
		| Awaited<ReturnType<typeof TournamentRepository.findPreparedMapsById>>
		| undefined;
	vods: TournamentMatchVodRepository.VodsByTournamentId | undefined;
};

export const loader = async ({
	params,
}: LoaderFunctionArgs): Promise<TournamentLoaderData> => {
	const user = getUser();
	const { id: tournamentId } = parseParams({
		params,
		schema: idObject,
	});

	const tournament = await tournamentDataCached(tournamentId);
	requireTournamentVisible({ ctx: tournament.ctx, user });

	const showFriendCodes = canSeeTournamentFriendCodes({
		ctx: tournament.ctx,
		user,
	});

	const showVods =
		tournament.ctx.isFinalized &&
		isAfter(
			databaseTimestampToDate(tournament.ctx.startsAt),
			subDays(new Date(), TOURNAMENT.VOD_VISIBILITY_DAYS),
		);

	return {
		tournament: {
			// queued pairs (e.g. the next swiss round's, before it is published) and flagged entries are for the staff
			ctx: hasPermission(tournament.ctx, "MANAGE_MATCHES", user)
				? tournament.ctx
				: {
						...tournament.ctx,
						streamQueue: tournament.ctx.streamQueue.filter(
							StreamQueue.isPublic,
						),
					},
		},
		streamsCount: LiveStream.groupByStreamer(tournament.streams).length,
		helpdeskWaitingCount:
			hasPermission(tournament.ctx, "ORGANIZE", user) &&
			TournamentHelpdesk.settingsOf(tournament.ctx.settings).enabled
				? await HelpdeskInbox.waitingCountOfTournament({
						id: tournamentId,
						isFinalized: Boolean(tournament.ctx.isFinalized),
					})
				: undefined,
		friendCodes: showFriendCodes
			? await TournamentRepository.findFriendCodesByTournamentId(tournamentId)
			: undefined,
		preparedMaps:
			hasPermission(tournament.ctx, "ORGANIZE", user) &&
			!tournament.ctx.isFinalized
				? await TournamentRepository.findPreparedMapsById(tournamentId)
				: undefined,
		vods: showVods
			? await TournamentMatchVodRepository.findVodsByTournamentId(tournamentId)
			: undefined,
	};
};
