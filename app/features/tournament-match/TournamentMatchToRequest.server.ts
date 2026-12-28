/**
 * Follow-ups of a TO request (see `core/ToRequest.ts`) to what happens in the match chat: an organizer
 * writing there while a request is open responds to it, as pressing "I'm on it" does.
 */

import type * as ChatRoomResolver from "~/features/chat/ChatRoomResolver.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import * as HelpdeskInbox from "~/features/helpdesk/HelpdeskInbox.server";
import { tournamentSharedCached } from "~/features/tournament-bracket/core/Tournament.server";
import * as TournamentMatchRepository from "./TournamentMatchRepository.server";
import { tournamentMatchChannel } from "./tournament-match-utils";

/** Closes the match's open TO request when an organizer writes in its chat, recording them as the one who took it. */
export async function afterMessage(
	room: ChatRoomResolver.ResolvedRoom,
	author: { id: number },
) {
	if (room.type !== "TOURNAMENT_MATCH") return;
	if (room.participantUserIds.includes(author.id)) return;

	const [match] = await TournamentMatchRepository.findAllByChatRoomIds([
		room.roomId,
	]);
	if (!match) return;
	if (!(await TournamentMatchRepository.findOpenToRequestByMatchId(match.id))) {
		return;
	}

	const tournament = await tournamentSharedCached(match.tournamentId);
	if (!tournament.isOrganizer(author)) return;

	const cleared = await TournamentMatchRepository.clearOpenToRequestByMatchId(
		match.id,
	);
	if (!cleared) return;

	// a chat send refreshes no queries, so the writer's own match page refetches too
	ChatSystemMessage.send([
		{ channel: tournamentMatchChannel(match.id), authorUserId: null },
	]);
	HelpdeskInbox.notifyChanged({ tournamentId: match.tournamentId });
}
