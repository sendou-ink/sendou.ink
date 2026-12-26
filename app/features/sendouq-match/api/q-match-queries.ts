import { query } from "@solidjs/router";
import * as R from "remeda";
import * as v from "valibot";
import {
	type AuthenticatedUser,
	getUser,
} from "~/features/auth/core/user.server";
import type { RouteChatRoomInput } from "~/features/chat/chat-types";
import * as RouteChatRooms from "~/features/chat/RouteChatRooms.server";
import * as MapNoteRepository from "~/features/map-notes/MapNoteRepository.server";
import * as Seasons from "~/features/mmr/core/Seasons";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import * as ScannerIngestRepository from "~/features/scanner-ingest/ScannerIngestRepository.server";
import { SendouQ } from "~/features/sendouq/core/SendouQ.server";
import { notFound, notFoundIfNullish } from "~/utils/http-errors.server";
import { id } from "~/utils/schema";
import * as SendouQMatch from "../core/SendouQMatch";
import * as ReportedWeaponRepository from "../ReportedWeaponRepository.server";
import * as SQMatchRepository from "../SQMatchRepository.server";

export type SendouQMatchData = Awaited<ReturnType<typeof sqMatchDetails>>;

export type SendouQMatchReportedWeapons = Awaited<
	ReturnType<typeof sqMatchReportedWeapons>
>;

/**
 * The SendouQ match of the `/q/match/:id` page as the viewer sees it (friend codes for its players and staff while
 * it is recent, user cards come from `useUserCards`), with the scoreboards the scanner read of it and whether the
 * viewer's group can still requeue.
 * Viewing it resolves a player's new match notification. Its reported weapons are {@link sqMatchReportedWeapons},
 * the samples of the scoreboards {@link sqScannedTimelines}.
 */
export const sqMatchDetails = query(async (matchId: string) => {
	"use server";

	const user = getUser();
	const matchUnmapped = notFoundIfNullish(
		await SQMatchRepository.findById(parsedId(matchId) ?? notFound()),
	);

	const matchUsers = SendouQMatch.allMembers(matchUnmapped).map((m) => m.id);

	const isParticipant = Boolean(user && matchUsers.includes(user.id));

	if (user && isParticipant) {
		await resolveNotifications({
			userIds: [user.id],
			type: "SQ_NEW_MATCH",
			meta: { matchId: matchUnmapped.id },
		});
	}

	const ingestedScoreboards =
		await ScannerIngestRepository.findScoreboardsByGroupMatchId(
			matchUnmapped.id,
		);

	const match = SendouQ.mapMatch(matchUnmapped, user);
	const currentMap = match.isLocked
		? undefined
		: SendouQMatch.currentMap(match);

	const viewerGroup = user
		? [matchUnmapped.groupAlpha, matchUnmapped.groupBravo].find((group) =>
				group.members.some((member) => member.id === user.id),
			)
		: undefined;

	const joinedNewGroup = (userId: number) => {
		const currentGroup = SendouQ.findOwnGroup(userId);
		return Boolean(currentGroup && currentGroup.matchId !== matchUnmapped.id);
	};

	return {
		// e.g. the group already requeued, so the viewer has nothing left to requeue with
		hasJoinedNewGroup: Boolean(user && joinedNewGroup(user.id)),
		// requeueing with the same group needs every member of it free of other groups
		someGroupMemberHasJoinedNewGroup: Boolean(
			viewerGroup?.members.some((member) => joinedNewGroup(member.id)),
		),
		match,
		ingestedScoreboards: ingestedScoreboards.map((scoreboard) => ({
			...scoreboard,
			data: R.omit(scoreboard.data, ["objective", "playerStatus"]),
		})),
		// of the map being played, which gives the viewer the notes tab
		hasMapNotes: currentMap
			? await MapNoteRepository.existsVisibleByStageId(currentMap.stageId)
			: false,
		isOffSeason: Seasons.current() === null,
	};
}, "sqMatchDetails");

/** The weapons the players reported for the maps of the `/q/match/:id` page's match, `null` when none. */
export const sqMatchReportedWeapons = query(async (matchId: string) => {
	"use server";

	const parsedMatchId = parsedId(matchId) ?? notFound();
	if (!(await SQMatchRepository.exists(parsedMatchId))) notFound();

	return ReportedWeaponRepository.findByMatchId(parsedMatchId);
}, "sqMatchReportedWeapons");

/** The samples the scanner read of the maps of the `/q/match/:id` page's match, charted in a map's opened details. */
export const sqScannedTimelines = query(async (matchId: string) => {
	"use server";

	const parsedMatchId = parsedId(matchId) ?? notFound();
	if (!(await SQMatchRepository.exists(parsedMatchId))) notFound();

	const scoreboards =
		await ScannerIngestRepository.findScoreboardsByGroupMatchId(parsedMatchId);

	return scoreboards.map(({ mapIndex, data }) => ({
		mapIndex,
		...R.pick(data, ["objective", "playerStatus"]),
	}));
}, "sqScannedTimelines");

/**
 * The chat rooms the `/q/match/:id` page surfaces: for a player the match's and their own group's, both opening on
 * arrival; for staff outside the match the match's, opening on arrival, and both groups' listed to read. Empty for
 * anyone else: the chat reads it outside the page, where nothing may throw.
 */
export const sqMatchChatRooms = query(async (matchId: string) => {
	"use server";

	const user = getUser();
	const parsedMatchId = parsedId(matchId);
	if (!user || !parsedMatchId) return [];

	const match = await SQMatchRepository.findChatRoomsById(parsedMatchId);
	if (!match) return [];

	return RouteChatRooms.resolve(user, chatRoomInputs(user, match));
}, "sqMatchChatRooms");

function parsedId(value: string) {
	const parsed = v.safeParse(id, value);

	return parsed.success ? parsed.output : null;
}

function chatRoomInputs(
	user: AuthenticatedUser,
	match: NonNullable<
		Awaited<ReturnType<typeof SQMatchRepository.findChatRoomsById>>
	>,
): RouteChatRoomInput[] {
	const ownGroup = [match.groupAlpha, match.groupBravo].find((group) =>
		group.members.some((member) => member.userId === user.id),
	);
	if (ownGroup) {
		return [match.chatRoomId, ownGroup.chatRoomId]
			.filter((roomId): roomId is number => typeof roomId === "number")
			.map((roomId) => ({ roomId, autoOpen: true }));
	}

	if (!user.roles.includes("STAFF")) return [];

	return [
		// staff observers chat alongside the participants in the match room
		{ roomId: match.chatRoomId, autoOpen: true },
		// the group chats stay private team spaces: staff only ever reads them
		{
			roomId: match.groupAlpha.chatRoomId,
			autoOpen: false,
			label: "Group Alpha",
		},
		{
			roomId: match.groupBravo.chatRoomId,
			autoOpen: false,
			label: "Group Bravo",
		},
	].filter(
		(room): room is RouteChatRoomInput => typeof room.roomId === "number",
	);
}
