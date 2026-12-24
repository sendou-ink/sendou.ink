"use server";

import { reload } from "@solidjs/web";
import { db } from "~/db/sql";
import type { AuthenticatedUser } from "~/features/auth/core/user.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import type { RevalidateScope } from "~/features/chat/chat-types";
import { chatRoomChannel } from "~/features/events/events-types";
import * as Seasons from "~/features/mmr/core/Seasons";
import { refreshUserSkillsOf } from "~/features/mmr/tiered.server";
import { linkStoredMatches } from "~/features/scanner-ingest/core/relink.server";
import * as sqQueries from "~/features/sendouq/api/q-queries";
import {
	refreshSendouQInstance,
	SendouQ,
} from "~/features/sendouq/core/SendouQ.server";
import { SENDOUQ_LOOKING_CHANNEL } from "~/features/sendouq/q-constants";
import { SendouQError } from "~/features/sendouq/q-utils.server";
import * as SQGroupRepository from "~/features/sendouq/SQGroupRepository.server";
import { refreshStreamsCache } from "~/features/sendouq-streams/core/streams.server";
import {
	defineFormMutation,
	defineMutation,
	refreshedOnConflict,
} from "~/form/mutation.server";
import { logger } from "~/utils/logger";
import {
	errorToast,
	errorToastIfFalsy,
	notFoundIfNullish,
} from "~/utils/remix.server";
import * as RejoinVote from "../core/RejoinVote";
import * as SendouQMatch from "../core/SendouQMatch";
import * as GroupMatchContinueVoteRepository from "../GroupMatchContinueVoteRepository.server";
import {
	cancelMatchFormSchema,
	castContinueVoteSchema,
	lookAgainSchema,
	matchIdSchema,
	matchMapIndexSchema,
	reportScoreSchema,
	reportWeaponSchema,
} from "../q-match-schemas";
import * as ReportedWeaponRepository from "../ReportedWeaponRepository.server";
import * as SQMatchRepository from "../SQMatchRepository.server";
import * as queries from "./q-match-queries";

/**
 * Reports the winner of the current map, or with `confirmingReportedAt` confirms the score the other team reported.
 * The match is finalized once the score is decisive and confirmed, refreshing the players' skills.
 */
export const reportScore = defineMutation(
	reportScoreSchema,
	async (
		{ matchId, winnerId, reportedCount, confirmingReportedAt },
		{ user },
	) =>
		withMatch(matchId, user, async ({ match, isParticipant, isStaff }) => {
			const result = await SQMatchRepository.reportMapWinner({
				matchId,
				winnerId,
				reportedByUserId: user.id,
				reportedCount,
				confirmingReportedAt,
				isStaffReport: !isParticipant && isStaff,
			});

			if (result.status === "ALREADY_LOCKED" || result.status === "STALE") {
				return matchRefreshed();
			}

			if (result.status === "INVALID_WINNER") {
				errorToast("Invalid winner id");
			}

			if (result.status === "SCORE_DISAGREEMENT") {
				await refreshSendouQInstance();
				errorToast(
					"Score does not match the other team's report. Contact the other team to adjust.",
				);
			}

			await linkStoredMatches({ type: "sendouq", groupMatchId: matchId });

			const isFinalized = result.status === "MATCH_FINALIZED";
			if (isFinalized) {
				try {
					await refreshUserSkillsOf({
						season: Seasons.currentOrPrevious()!.nth,
						userIds: SendouQMatch.allMembers(match).map((m) => m.id),
					});
				} catch (error) {
					logger.warn("Error refreshing user skills", error);
				}
				refreshStreamsCache();
			}

			await refreshSendouQInstance();

			notifyMatchStatusChanged(match);

			if (match.chatRoomId) {
				if (isFinalized) {
					ChatSystemMessage.sendPersisted({
						roomId: match.chatRoomId,
						type: "SCORE_CONFIRMED",
						authorUserId: user.id,
					});
				} else {
					broadcastMatchUpdate(match, "MATCH_RESULTS");
				}
			}

			return isFinalized ? matchAndChatRoomsRefreshed() : matchRefreshed();
		}),
);

/** Tells the team that reported the deciding map that the viewer's team disputes the score. */
export const disputeScore = defineMutation(
	matchIdSchema,
	async ({ matchId }, { user }) =>
		withMatch(matchId, user, async ({ match }) => {
			errorToastIfFalsy(!match.isLocked, "Match is already locked");
			errorToastIfFalsy(
				SendouQMatch.score(match).isDecisive,
				"No reported score to dispute",
			);

			const decidingMap = match.mapList
				.toReversed()
				.find((m) => m.winnerGroupId !== null);
			const reporterSide = SendouQMatch.resolveGroupMemberOf({
				groupAlpha: match.groupAlpha,
				groupBravo: match.groupBravo,
				userId: decidingMap?.reportedByUserId,
			});
			const disputerSide = SendouQMatch.resolveGroupMemberOf({
				groupAlpha: match.groupAlpha,
				groupBravo: match.groupBravo,
				userId: user.id,
			});
			errorToastIfFalsy(
				disputerSide !== null && disputerSide !== reporterSide,
				"Only the team asked to confirm can dispute the score",
			);

			if (match.chatRoomId) {
				ChatSystemMessage.sendPersisted({
					roomId: match.chatRoomId,
					type: "SCORE_DISPUTED",
					authorUserId: user.id,
				});
			}

			return matchRefreshed();
		}),
);

/** Puts the viewer's group of a match that wasn't matchmade (it requeues without a vote) back in the looking pool. */
export const lookAgain = defineMutation(
	lookAgainSchema,
	async ({ matchId, previousGroupId }, { user }) =>
		withMatch(matchId, user, async ({ match }) => {
			const season = Seasons.current();
			errorToastIfFalsy(season, "Season is not active");

			const previousGroup =
				match.groupAlpha.id === previousGroupId
					? match.groupAlpha
					: match.groupBravo.id === previousGroupId
						? match.groupBravo
						: null;
			errorToastIfFalsy(
				previousGroup,
				"Previous group not found in this match",
			);

			errorToastIfFalsy(
				!previousGroup.matchmade,
				"This group must use the continue vote",
			);

			errorToastIfFalsy(
				previousGroup.members.some((m) => m.id === user.id),
				"Not a member of the group",
			);

			for (const member of previousGroup.members) {
				const currentGroup = SendouQ.findOwnGroup(member.id);
				errorToastIfFalsy(!currentGroup, "Member is already in a group", {
					revalidate: [queries.sqMatchDetails.key],
				});
			}

			await SQGroupRepository.insertFromPrevious({
				previousGroupId,
				memberUserIds: previousGroup.members.map((m) => m.id),
			});

			await refreshSendouQInstance();

			broadcastMatchUpdate(match);

			// the group re-enters the looking pool
			ChatSystemMessage.send({ channel: SENDOUQ_LOOKING_CHANNEL });

			ChatSystemMessage.notifyStatusChanged(
				previousGroup.members.map((m) => m.id),
			);

			return matchAndChatRoomsRefreshed();
		}),
);

/**
 * Casts the viewer's vote on whether to continue with their matchmade group. Once the vote resolves, the members who
 * want to continue are put back in the looking pool as a new group.
 */
export const castContinueVote = defineMutation(
	castContinueVoteSchema,
	async ({ matchId, isContinuing }, { user }) =>
		withMatch(matchId, user, async ({ match }) => {
			errorToastIfFalsy(Seasons.current(), "Season is not active");

			const viewerSide = SendouQMatch.resolveGroupMemberOf({
				groupAlpha: match.groupAlpha,
				groupBravo: match.groupBravo,
				userId: user.id,
			});
			errorToastIfFalsy(viewerSide, "Not a participant");

			const viewerGroup =
				viewerSide === "ALPHA" ? match.groupAlpha : match.groupBravo;
			errorToastIfFalsy(
				viewerGroup.matchmade,
				"This group uses the trusted rematch flow",
			);

			const votingResult = await db.transaction().execute(async (trx) => {
				const existingVotes =
					await GroupMatchContinueVoteRepository.findAllByGroupIds(
						[viewerGroup.id],
						trx,
					);

				if (!RejoinVote.canCastVote(existingVotes, user.id, isContinuing)) {
					return null;
				}

				await GroupMatchContinueVoteRepository.castOwnVote(
					{
						groupId: viewerGroup.id,
						isContinuing,
					},
					trx,
				);

				return RejoinVote.result(
					await GroupMatchContinueVoteRepository.findAllByGroupIds(
						[viewerGroup.id],
						trx,
					),
				);
			});

			if (votingResult?.type === "RESOLVED") {
				const survivors = viewerGroup.members.filter((m) =>
					votingResult.continuingUserIds.includes(m.id),
				);

				try {
					await SQGroupRepository.insertFromPrevious({
						previousGroupId: viewerGroup.id,
						memberUserIds: survivors.map((m) => m.id),
					});
				} catch (error) {
					// a concurrent voter may have already created the successor
					// group; the in-memory queue still needs to be refreshed below
					if (!(error instanceof SendouQError)) throw error;
				}

				await refreshSendouQInstance();

				// non-continuing members lose the group room
				ChatSystemMessage.notifyRoomsChanged(
					viewerGroup.members.map((member) => member.id),
				);
				ChatSystemMessage.notifyStatusChanged(
					viewerGroup.members.map((member) => member.id),
				);

				// the continuing group re-enters the looking pool
				ChatSystemMessage.send({ channel: SENDOUQ_LOOKING_CHANNEL });
			}

			broadcastMatchUpdate(match);

			return votingResult?.type === "RESOLVED"
				? matchAndChatRoomsRefreshed()
				: matchRefreshed();
		}),
);

/** Reports the weapon the viewer played on a map of the match. */
export const reportWeapon = defineMutation(
	reportWeaponSchema,
	async ({ matchId, mapIndex, weaponSplId }, { user }) =>
		withMatch(matchId, user, async ({ match }) => {
			errorToastIfFalsy(!match.isCanceled, "Match was canceled");
			errorToastIfFalsy(mapIndex < match.mapList.length, "Map out of range");

			await ReportedWeaponRepository.upsertOwn({
				groupMatchId: matchId,
				mapIndex,
				weaponSplId,
			});

			broadcastMatchUpdate(match, "REPORTED_WEAPONS");

			return reportedWeaponsRefreshed();
		}),
);

/** Takes back the weapon the viewer reported for a map of the match. */
export const undoWeaponReport = defineMutation(
	matchMapIndexSchema,
	async ({ matchId, mapIndex }, { user }) =>
		withMatch(matchId, user, async ({ match }) => {
			await ReportedWeaponRepository.deleteOwnByMapIndex({
				matchId,
				mapIndex,
			});

			broadcastMatchUpdate(match, "REPORTED_WEAPONS");

			return reportedWeaponsRefreshed();
		}),
);

/** Takes back the score the viewer's team reported as deciding the match, before the other team confirmed it. */
export const undoMatchReport = defineMutation(
	matchIdSchema,
	async ({ matchId }, { user }) =>
		withMatch(matchId, user, async ({ match, isStaff }) => {
			const result = await SQMatchRepository.undoMatchReport({
				matchId,
				requestedByUserId: user.id,
				isStaff,
			});

			if (result.status === "NOT_ALLOWED") {
				errorToast("Cannot undo report");
			}
			if (result.status === "ALREADY_LOCKED") {
				return matchRefreshed();
			}

			await refreshSendouQInstance();

			notifyMatchStatusChanged(match);
			broadcastMatchUpdate(match, "MATCH_RESULTS");

			return matchRefreshed();
		}),
);

/** Takes back the winner reported for a map of a match in progress. */
export const undoMapReport = defineMutation(
	matchMapIndexSchema,
	async ({ matchId, mapIndex }, { user }) =>
		withMatch(matchId, user, async ({ match }) => {
			const result = await SQMatchRepository.undoMapReport({
				matchId,
				mapIndex,
			});

			if (result.status === "NOT_ALLOWED") {
				errorToast("Cannot undo map report");
			}
			if (result.status === "ALREADY_LOCKED") {
				return matchRefreshed();
			}

			await refreshSendouQInstance();

			notifyMatchStatusChanged(match);
			broadcastMatchUpdate(match, "MATCH_RESULTS");

			return matchRefreshed();
		}),
);

/** Asks the other team to cancel the match, with the viewer's team's reason and the players it holds responsible. */
export const requestCancel = defineFormMutation(
	cancelMatchFormSchema,
	async ({ matchId, reason, nominatedUserIds }, { user }) =>
		withMatch(matchId, user, async ({ match }) => {
			const result = await SQMatchRepository.requestCancelMatch({
				matchId,
				requestedByUserId: user.id,
				reason,
				nominatedUserIds: parseNominatedUserIds(nominatedUserIds, match),
			});

			if (
				result.status === "ALREADY_LOCKED" ||
				result.status === "ALREADY_REQUESTED"
			) {
				return matchRefreshed();
			}

			if (match.chatRoomId) {
				ChatSystemMessage.sendPersisted({
					roomId: match.chatRoomId,
					type: "CANCEL_REPORTED",
					authorUserId: user.id,
				});
			}

			await refreshSendouQInstance();

			return matchRefreshed();
		}),
);

/** Accepts the other team's cancel request, which cancels the match, with the viewer's team's own report. */
export const acceptCancel = defineFormMutation(
	cancelMatchFormSchema,
	async ({ matchId, reason, nominatedUserIds }, { user }) =>
		withMatch(matchId, user, async ({ match }) => {
			const result = await SQMatchRepository.acceptCancelMatch({
				matchId,
				acceptedByUserId: user.id,
				reason,
				nominatedUserIds: parseNominatedUserIds(nominatedUserIds, match),
			});

			if (
				result.status === "ALREADY_LOCKED" ||
				result.status === "NO_CANCEL_REQUEST"
			) {
				return matchRefreshed();
			}
			if (result.status === "NOT_ALLOWED") {
				errorToast("Cannot accept own cancel request");
			}

			if (match.chatRoomId) {
				ChatSystemMessage.sendPersisted({
					roomId: match.chatRoomId,
					type: "CANCEL_CONFIRMED",
					authorUserId: user.id,
				});
			}

			await refreshSendouQInstance();

			notifyMatchStatusChanged(match);

			return matchAndChatRoomsRefreshed();
		}),
);

/** Refuses the other team's cancel request, the match going on. */
export const refuseCancel = defineMutation(
	matchIdSchema,
	async ({ matchId }, { user }) =>
		withMatch(matchId, user, async ({ match }) => {
			const result = await SQMatchRepository.refuseCancelMatch({
				matchId,
				refusedByUserId: user.id,
			});

			if (
				result.status === "ALREADY_LOCKED" ||
				result.status === "NO_CANCEL_REQUEST"
			) {
				return matchRefreshed();
			}
			if (result.status === "NOT_ALLOWED") {
				errorToast("Cannot refuse own cancel request");
			}

			if (match.chatRoomId) {
				ChatSystemMessage.sendPersisted({
					roomId: match.chatRoomId,
					type: "CANCEL_REFUSED",
					authorUserId: user.id,
				});
			}

			await refreshSendouQInstance();

			return matchRefreshed();
		}),
);

/** Cancels the match as staff, no team's request needed. */
export const adminCancel = defineMutation(
	matchIdSchema,
	async ({ matchId }, { user }) =>
		withMatch(matchId, user, async ({ match, isStaff }) => {
			errorToastIfFalsy(isStaff, "Only mods can admin cancel");

			const result = await SQMatchRepository.staffCancelMatch(matchId);

			if (result.status === "CANCEL_CONFIRMED") {
				refreshStreamsCache();
			}

			await refreshSendouQInstance();

			notifyMatchStatusChanged(match);

			if (match.chatRoomId) {
				broadcastMatchUpdate(match);
				// no system message accompanies a staff cancel, so the rooms it
				// just made inactive are announced on their own
				ChatSystemMessage.notifyRoomsChangedByRoomIds([match.chatRoomId]);
			}

			return matchAndChatRoomsRefreshed();
		}),
);

type MatchById = NonNullable<
	Awaited<ReturnType<typeof SQMatchRepository.findById>>
>;

/**
 * Runs `handler` with the match, a 404 when there is none and an error toast for a viewer who is neither its
 * player nor staff. Losing a race to another request of the match (a `SendouQError`) refreshes the page instead.
 */
async function withMatch<T>(
	matchId: number,
	user: AuthenticatedUser,
	handler: (args: {
		match: MatchById;
		isParticipant: boolean;
		isStaff: boolean;
	}) => Promise<T>,
) {
	const match = notFoundIfNullish(await SQMatchRepository.findById(matchId));
	const isStaff = user.roles.includes("STAFF");
	const isParticipant = SendouQMatch.allMembers(match).some(
		(m) => m.id === user.id,
	);
	errorToastIfFalsy(
		isParticipant || isStaff,
		"Not a participant of this match",
	);

	return refreshedOnConflict(
		() => handler({ match, isParticipant, isStaff }),
		matchRefreshed,
	);
}

function parseNominatedUserIds(nominatedUserIds: string[], match: MatchById) {
	const userIds = nominatedUserIds.map(Number);
	const memberIds = SendouQMatch.allMembers(match).map((member) => member.id);
	errorToastIfFalsy(
		userIds.every((userId) => memberIds.includes(userId)),
		"Nominated players must be participants of the match",
	);

	return userIds;
}

function notifyMatchStatusChanged(match: MatchById) {
	ChatSystemMessage.notifyStatusChanged(
		SendouQMatch.allMembers(match).map((m) => m.id),
	);
}

/** Tells the other pages showing the match, through its chat room, to refresh what `revalidateScope` can have changed. */
function broadcastMatchUpdate(
	match: MatchById,
	revalidateScope?: RevalidateScope,
) {
	if (!match.chatRoomId) return;
	ChatSystemMessage.send({
		channel: chatRoomChannel(match.chatRoomId),
		revalidateScope,
	});
}

/** The match refreshed with its reported weapons, which a map's report (a scanned match linking) or undo changes. */
function matchRefreshed() {
	return reload({
		revalidate: [
			queries.sqMatchDetails.key,
			queries.sqMatchReportedWeapons.key,
		],
	});
}

/**
 * The match refreshed with what it ending (or the viewer's group moving on) changes elsewhere: the chat rooms it
 * surfaces, made inactive, and the streams of matches in progress.
 */
function matchAndChatRoomsRefreshed() {
	return reload({
		revalidate: [
			queries.sqMatchDetails.key,
			queries.sqMatchReportedWeapons.key,
			queries.sqMatchChatRooms.key,
			sqQueries.sqStreams.key,
		],
	});
}

function reportedWeaponsRefreshed() {
	return reload({ revalidate: [queries.sqMatchReportedWeapons.key] });
}
