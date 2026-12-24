"use server";

import { reload } from "@solidjs/web";
import * as associationQueries from "~/features/associations/api/association-queries";
import type { AuthenticatedUser } from "~/features/auth/core/user.server";
import { OWN_EVENTS_KEYS } from "~/features/availability/api/schedule-queries";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { chatRoomChannel } from "~/features/events/events-types";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import { notify } from "~/features/notifications/core/notify.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import { requireVisibleTournament } from "~/features/tournament-bracket/core/Tournament.server";
import { defineFormMutation, defineMutation } from "~/form/mutation.server";
import { requirePermission } from "~/modules/permissions/guards.server";
import { databaseTimestampToDate } from "~/utils/dates";
import {
	errorToast,
	errorToastIfFalsy,
	notFoundIfNullish,
} from "~/utils/remix.server";
import { id } from "~/utils/schema";
import * as Scrim from "../core/Scrim";
import * as ScrimMapListRepository from "../ScrimMapListRepository.server";
import * as ScrimMapRepository from "../ScrimMapRepository.server";
import * as ScrimPostRepository from "../ScrimPostRepository.server";
import { SCRIMS_CHANNEL } from "../scrims-constants";
import {
	cancelScrimFormSchema,
	pickMapFormSchema,
	reportMapSchema,
	scrimMapSchema,
	submitMapListFormSchema,
} from "../scrims-schemas";
import type { ScrimPost } from "../scrims-types";
import * as queries from "./scrim-match-queries";
import * as postQueries from "./scrim-post-queries";

/**
 * Cancels a booked scrim before its start. Canceled by the requesting side, the post is listed again for the
 * posting side to find another opponent.
 */
export const cancelScrim = defineFormMutation(
	cancelScrimFormSchema,
	async ({ scrimPostId, reason }, { user }) => {
		const post = await findTrackedPost(scrimPostId);
		requirePermission(post, "CANCEL");

		errorToastIfFalsy(Scrim.isAccepted(post), "Scrim is not accepted");
		errorToastIfFalsy(!post.canceled, "Scrim is already canceled");

		if (databaseTimestampToDate(post.startsAt) < new Date()) {
			errorToast("Cannot cancel a scrim that was already scheduled to start", {
				revalidate: [queries.scrimMatch.key],
			});
		}

		await ScrimPostRepository.cancelScrim(post.id, reason);

		const relistedPostId =
			Scrim.sideOfUser(post, user.id) === "BRAVO"
				? await ScrimPostRepository.relist(post.id)
				: null;
		if (relistedPostId !== null) {
			notify({
				userIds: post.users.map((m) => m.id),
				notification: {
					type: "SCRIM_RELISTED",
					meta: { id: relistedPostId },
				},
			});
		}

		if (post.chatRoomId) {
			ChatSystemMessage.notifyRoomsChangedByRoomIds([post.chatRoomId]);
		}
		broadcastRevalidate(post);
		ChatSystemMessage.send({ channel: SCRIMS_CHANNEL });

		const acceptedRequest = post.requests.find((r) => r.isAccepted);
		if (acceptedRequest) {
			const postTeamName = Scrim.sideDisplayName(post);
			const requestTeamName = Scrim.sideDisplayName(acceptedRequest);

			notify({
				userIds: post.users.map((m) => m.id),
				defaultSeenUserIds: [user.id],
				notification: {
					type: "SCRIM_CANCELED",
					meta: { id: post.id, opponentTeamName: requestTeamName },
				},
			});

			notify({
				userIds: acceptedRequest.users.map((m) => m.id),
				defaultSeenUserIds: [user.id],
				notification: {
					type: "SCRIM_CANCELED",
					meta: { id: post.id, opponentTeamName: postTeamName },
				},
			});

			// the canceled scrim is no longer happening
			const participantIds = [
				...post.users.map((m) => m.id),
				...acceptedRequest.users.map((m) => m.id),
			];
			await resolveNotifications({
				userIds: participantIds,
				type: "SCRIM_SCHEDULED",
				meta: { id: post.id },
			});
			await resolveNotifications({
				userIds: participantIds,
				type: "SCRIM_STARTING_SOON",
				meta: { id: post.id },
			});
		}

		return reload({
			revalidate: [
				queries.scrimMatch.key,
				queries.scrimMapByMap.key,
				queries.scrimChatRooms.key,
				postQueries.scrimPosts.key,
				associationQueries.ownAssociations.key,
				...OWN_EVENTS_KEYS,
			],
		});
	},
);

/** Submits the viewer's side's map list, the scrim's maps being generated from the lists of both sides. */
export const submitMapList = defineFormMutation(
	submitMapListFormSchema,
	async (mapList, { user }) => {
		const post = await findTrackedPost(mapList.scrimPostId);
		const { viewerSide } = await loadMapByMapContext({ post, user });
		errorToastIfFalsy(viewerSide, "Not a participant of this scrim");

		if (mapList.source === "FROM_POST") {
			errorToastIfFalsy(post.mapsTournament, "Post has no tournament to use");
		}

		const serializedPool =
			mapList.source === "POOL"
				? (MapPool.fromUserInput(mapList.serializedPool!)?.serialized ?? null)
				: null;

		errorToastIfFalsy(
			mapList.source !== "POOL" || serializedPool,
			"Invalid map pool",
		);

		if (mapList.source === "TOURNAMENT" && mapList.tournamentId) {
			await requireVisibleTournament(mapList.tournamentId);
		}

		await ScrimMapListRepository.submitMapListAndGenerateIfNeeded({
			scrimPostId: post.id,
			side: viewerSide,
			source: mapList.source === "POOL" ? "POOL" : "TOURNAMENT",
			tournamentId:
				mapList.source === "FROM_POST"
					? post.mapsTournament!.id
					: (mapList.tournamentId ?? null),
			serializedPool,
		});

		return mapByMapChanged(post);
	},
);

/** Removes the viewer's side's map list. */
export const removeMapList = defineMutation(
	id,
	async (scrimPostId, { user }) => {
		const post = await findTrackedPost(scrimPostId);
		const { viewerSide } = await loadMapByMapContext({ post, user });
		errorToastIfFalsy(viewerSide, "Not a participant of this scrim");

		await ScrimMapListRepository.deleteMapList(post.id, viewerSide);

		return mapByMapChanged(post);
	},
);

/** Reports the winner of the current map, generating the next one. */
export const reportMap = defineMutation(
	reportMapSchema,
	async ({ scrimPostId, mapId, winnerSide }, { user }) => {
		const post = await findTrackedPost(scrimPostId);
		const { maps } = await loadMapByMapContext({ post, user });

		const target = maps.find((m) => m.id === mapId);
		errorToastIfFalsy(target, "Map not found");
		errorToastIfFalsy(target.reportedAt === null, "Map already reported");

		await ScrimMapRepository.reportMapAndGenerateNext({
			scrimPostId: post.id,
			mapId,
			winnerSide,
		});

		return mapByMapChanged(post);
	},
);

/** Takes back the latest reported map, nothing when it no longer is the latest (a page out of date). */
export const undoMap = defineMutation(
	scrimMapSchema,
	async ({ scrimPostId, mapId }, { user }) => {
		const post = await findTrackedPost(scrimPostId);
		await loadMapByMapContext({ post, user });

		const undone = await ScrimMapRepository.undoMap({
			scrimPostId: post.id,
			mapId,
		});
		if (undone) broadcastRevalidate(post);

		return mapByMapRefreshed();
	},
);

/** Makes the current map a replay of the latest reported one, nothing when the map is no longer the current one. */
export const replayMap = defineMutation(
	scrimMapSchema,
	async ({ scrimPostId, mapId }, { user }) => {
		const post = await findTrackedPost(scrimPostId);
		const { maps } = await loadMapByMapContext({ post, user });

		const latest = Scrim.lastReportedMap(maps);
		errorToastIfFalsy(latest, "No map to replay");

		const replaced = await ScrimMapRepository.replaceCurrentMap({
			scrimPostId: post.id,
			mapId,
			mode: latest.mode,
			stageId: latest.stageId,
		});
		if (replaced) broadcastMapChange({ post, type: "MAP_REPLAYED", user });

		return mapByMapRefreshed();
	},
);

/** Replaces the current map with the one picked, nothing when the map is no longer the current one. */
export const pickMap = defineFormMutation(
	pickMapFormSchema,
	async ({ scrimPostId, mapId, mode, stageId }, { user }) => {
		const post = await findTrackedPost(scrimPostId);
		await loadMapByMapContext({ post, user });

		const replaced = await ScrimMapRepository.replaceCurrentMap({
			scrimPostId: post.id,
			mapId,
			mode,
			stageId,
		});
		if (replaced) broadcastMapChange({ post, type: "MAP_PICKED", user });

		return mapByMapRefreshed();
	},
);

/** The scrim, a 404 when there is none and a 403 for a viewer who may not track it. */
async function findTrackedPost(scrimPostId: number) {
	const post = notFoundIfNullish(
		await ScrimPostRepository.findById(scrimPostId),
	);
	requirePermission(post, "MANAGE_TRACKING");

	return post;
}

async function loadMapByMapContext({
	post,
	user,
}: {
	post: ScrimPost;
	user: AuthenticatedUser;
}) {
	errorToastIfFalsy(!post.canceled, "Scrim is canceled", {
		revalidate: [queries.scrimMatch.key, queries.scrimMapByMap.key],
	});

	const viewerSide = Scrim.sideOfUser(post, user.id);

	const maps = await ScrimMapRepository.findMapsByScrimPostId(post.id);
	const mapLists = await ScrimMapListRepository.findMapListsByScrimPostId(
		post.id,
	);

	if (
		Scrim.isTrackingLocked({
			startTime: post.startsAt,
			maps,
			mapLists,
		})
	) {
		errorToast("Tracking is locked", {
			revalidate: [queries.scrimMapByMap.key],
		});
	}

	return { viewerSide, maps, mapLists };
}

/** What a change to the maps answers with: the maps refreshed, and the other side's pages told through its chat room. */
function mapByMapChanged(post: ScrimPost) {
	broadcastRevalidate(post);

	return mapByMapRefreshed();
}

/** The maps refreshed, also when nothing changed: the page was out of date. */
function mapByMapRefreshed() {
	return reload({ revalidate: [queries.scrimMapByMap.key] });
}

function broadcastRevalidate(post: ScrimPost) {
	if (!post.chatRoomId) return;
	ChatSystemMessage.send({
		channel: chatRoomChannel(post.chatRoomId),
	});
}

function broadcastMapChange({
	post,
	type,
	user,
}: {
	post: ScrimPost;
	type: "MAP_REPLAYED" | "MAP_PICKED";
	user: AuthenticatedUser;
}) {
	if (!post.chatRoomId) return;
	ChatSystemMessage.sendPersisted({
		roomId: post.chatRoomId,
		type,
		authorUserId: user.id,
	});
}
