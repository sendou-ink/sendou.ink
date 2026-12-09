import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { chatRoomChannel } from "~/features/events/events-types";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import { notify } from "~/features/notifications/core/notify.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import { defineAction } from "~/form/define-action.server";
import { requirePermission } from "~/modules/permissions/guards.server";
import {
	errorToast,
	errorToastIfFalsy,
	notFoundIfNullish,
} from "~/utils/remix.server";
import { idObject } from "~/utils/schema";
import { assertUnreachable } from "~/utils/types";
import { databaseTimestampToDate } from "../../../utils/dates";
import { requireUser } from "../../auth/core/user.server";
import * as Scrim from "../core/Scrim";
import * as ScrimMapByMap from "../core/ScrimMapByMap";
import * as ScrimMapListRepository from "../ScrimMapListRepository.server";
import * as ScrimMapRepository from "../ScrimMapRepository.server";
import * as ScrimPostRepository from "../ScrimPostRepository.server";
import { SCRIMS_CHANNEL } from "../scrims-constants";
import { scrimIdActionSchema } from "../scrims-schemas";

export const action = defineAction(
	{ params: idObject, body: scrimIdActionSchema },
	async ({ params: { id }, body }) => {
		const post = notFoundIfNullish(await ScrimPostRepository.findById(id));
		const user = requireUser();

		requirePermission(post, "MANAGE_TRACKING");

		switch (body._action) {
			case "CANCEL_SCRIM": {
				requirePermission(post, "CANCEL");

				errorToastIfFalsy(Scrim.isAccepted(post), "Scrim is not accepted");
				errorToastIfFalsy(!post.canceled, "Scrim is already canceled");

				if (databaseTimestampToDate(post.startsAt) < new Date()) {
					errorToast(
						"Cannot cancel a scrim that was already scheduled to start",
					);
				}

				await ScrimPostRepository.cancelScrim(id, body.reason);

				const relistedPostId =
					Scrim.sideOfUser(post, user.id) === "BRAVO"
						? await ScrimPostRepository.relist(id)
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

				break;
			}
			case "SUBMIT_MAP_LIST": {
				const { viewerSide } = await loadMapByMapContext({ post, user });
				errorToastIfFalsy(viewerSide, "Not a participant of this scrim");

				if (body.source === "FROM_POST") {
					errorToastIfFalsy(
						post.mapsTournament,
						"Post has no tournament to use",
					);
				}

				const serializedPool =
					body.source === "POOL"
						? (MapPool.fromUserInput(body.serializedPool!)?.serialized ?? null)
						: null;

				errorToastIfFalsy(
					body.source !== "POOL" || serializedPool,
					"Invalid map pool",
				);

				const resolvedSource: "POOL" | "TOURNAMENT" =
					body.source === "POOL" ? "POOL" : "TOURNAMENT";

				await ScrimMapListRepository.submitMapListAndGenerateIfNeeded({
					scrimPostId: post.id,
					side: viewerSide,
					source: resolvedSource,
					tournamentId:
						body.source === "FROM_POST"
							? post.mapsTournament!.id
							: (body.tournamentId ?? null),
					serializedPool,
				});

				broadcastRevalidate(post);
				break;
			}
			case "REMOVE_MAP_LIST": {
				const { viewerSide } = await loadMapByMapContext({ post, user });
				errorToastIfFalsy(viewerSide, "Not a participant of this scrim");

				await ScrimMapListRepository.deleteMapList(post.id, viewerSide);

				broadcastRevalidate(post);
				break;
			}
			case "REPORT_MAP": {
				const { maps } = await loadMapByMapContext({ post, user });

				const target = maps.find((m) => m.id === body.mapId);
				errorToastIfFalsy(target, "Map not found");
				errorToastIfFalsy(target!.reportedAt === null, "Map already reported");

				await ScrimMapRepository.reportMapAndGenerateNext({
					scrimPostId: post.id,
					mapId: body.mapId,
					winnerSide: body.winnerSide,
				});

				broadcastRevalidate(post);
				break;
			}
			case "UNDO_MAP": {
				const { maps } = await loadMapByMapContext({ post, user });

				const latest = Scrim.lastReportedMap(maps);
				errorToastIfFalsy(
					ScrimMapByMap.canUndo(latest, maps),
					"Nothing to undo",
				);

				await ScrimMapRepository.undoMostRecentMap(post.id);

				broadcastRevalidate(post);
				break;
			}
			case "REPLAY_MAP": {
				const { maps } = await loadMapByMapContext({ post, user });

				const latest = Scrim.lastReportedMap(maps);
				errorToastIfFalsy(latest, "No map to replay");

				const currentMap = maps.find((m) => m.reportedAt === null);
				errorToastIfFalsy(currentMap, "No current map to replace");

				await ScrimMapRepository.replaceCurrentMap({
					scrimPostId: post.id,
					mode: latest!.mode,
					stageId: latest!.stageId,
				});

				broadcastMapChange({ post, type: "MAP_REPLAYED", user });
				break;
			}
			case "PICK_MAP": {
				const { maps } = await loadMapByMapContext({ post, user });

				const currentMap = maps.find((m) => m.reportedAt === null);
				errorToastIfFalsy(currentMap, "No current map to replace");

				await ScrimMapRepository.replaceCurrentMap({
					scrimPostId: post.id,
					mode: body.mode,
					stageId: body.stageId,
				});

				broadcastMapChange({ post, type: "MAP_PICKED", user });
				break;
			}
			default: {
				assertUnreachable(body);
			}
		}

		return null;
	},
);

async function loadMapByMapContext({
	post,
	user,
}: {
	post: NonNullable<Awaited<ReturnType<typeof ScrimPostRepository.findById>>>;
	user: ReturnType<typeof requireUser>;
}) {
	errorToastIfFalsy(!post.canceled, "Scrim is canceled");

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
		errorToast("Tracking is locked");
	}

	return { viewerSide, maps, mapLists };
}

function broadcastRevalidate(
	post: NonNullable<Awaited<ReturnType<typeof ScrimPostRepository.findById>>>,
) {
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
	post: NonNullable<Awaited<ReturnType<typeof ScrimPostRepository.findById>>>;
	type: "MAP_REPLAYED" | "MAP_PICKED";
	user: ReturnType<typeof requireUser>;
}) {
	if (!post.chatRoomId) return;
	ChatSystemMessage.sendPersisted({
		roomId: post.chatRoomId,
		type,
		authorUserId: user.id,
	});
}
