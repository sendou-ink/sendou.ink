import { query } from "@solidjs/router";
import * as v from "valibot";
import { getUser, requireUser } from "~/features/auth/core/user.server";
import * as RouteChatRooms from "~/features/chat/RouteChatRooms.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import {
	forbidden,
	notFound,
	notFoundIfNullish,
} from "~/utils/http-errors.server";
import { id } from "~/utils/schema";
import * as Scrim from "../core/Scrim";
import * as ScrimMapByMap from "../core/ScrimMapByMap";
import * as ScrimMapListRepository from "../ScrimMapListRepository.server";
import * as ScrimMapRepository from "../ScrimMapRepository.server";
import * as ScrimPostRepository from "../ScrimPostRepository.server";

export type ScrimMatchData = Awaited<ReturnType<typeof scrimMatch>>;

export type ScrimMapByMapData = Awaited<ReturnType<typeof scrimMapByMap>>;

/**
 * The booked scrim of the `/scrims/:id` page, for its players and staff: a 404 for a post not booked, a 403 for anyone
 * else. Viewing it resolves the viewer's notifications of it. Its maps are {@link scrimMapByMap}.
 */
export const scrimMatch = query(async (scrimPostId: string) => {
	"use server";

	const { post, user } = await findViewableScrim(scrimPostId);

	await resolveNotifications({
		userIds: [user.id],
		type: "SCRIM_SCHEDULED",
		meta: { id: post.id },
	});
	await resolveNotifications({
		userIds: [user.id],
		type: "SCRIM_STARTING_SOON",
		meta: { id: post.id },
	});

	const participantIds = Scrim.participantIdsListFromAccepted(post);

	return {
		...(await UserCardRepository.findAllByUserIds({ userIds: participantIds })),
		post,
		anyUserPrefersNoScreen:
			await UserRepository.anyUserPrefersNoScreen(participantIds),
	};
}, "scrimMatch");

/**
 * The map-by-map state of the booked scrim of the `/scrims/:id` page as the viewer sees it: the sides' map lists, the
 * maps played and the one to play next. Gated as {@link scrimMatch}.
 */
export const scrimMapByMap = query(async (scrimPostId: string) => {
	"use server";

	const { post, user } = await findViewableScrim(scrimPostId);

	const mapLists = await ScrimMapListRepository.findMapListsByScrimPostId(
		post.id,
	);
	const maps = await ScrimMapRepository.findMapsByScrimPostId(post.id);

	const pool = mapLists.length > 0 ? ScrimMapByMap.unionPool(mapLists) : null;
	const viewerSide = Scrim.sideOfUser(post, user.id);
	const ownList = viewerSide
		? mapLists.find((l) => l.side === viewerSide)
		: undefined;

	return {
		mapLists,
		maps,
		currentMap: maps.find((m) => m.reportedAt === null) ?? null,
		viewerSide,
		locked:
			post.canceled !== null ||
			Scrim.isTrackingLocked({
				startTime: post.startsAt,
				maps,
				mapLists,
			}),
		pool: pool ? pool.stageModePairs : null,
		ownPool: ownList?.mapList ?? null,
	};
}, "scrimMapByMap");

/**
 * The chat room the `/scrims/:id` page surfaces, opening on arrival for the scrim's players and staff observers
 * alike. Empty for anyone else and for a post that isn't a booked scrim: the chat reads it outside the page, where
 * nothing may throw.
 */
export const scrimChatRooms = query(async (scrimPostId: string) => {
	"use server";

	const user = getUser();
	const postId = parsedId(scrimPostId);
	if (!user || !postId) return [];

	const post = await ScrimPostRepository.findById(postId);
	if (!post || post.chatRoomId === null || !Scrim.isAccepted(post)) return [];

	const mayView =
		Scrim.participantIdsListFromAccepted(post).includes(user.id) ||
		user.roles.includes("STAFF");

	return RouteChatRooms.resolve(
		user,
		mayView ? [{ roomId: post.chatRoomId, autoOpen: true }] : [],
	);
}, "scrimChatRooms");

function parsedId(value: string) {
	const parsed = v.safeParse(id, value);

	return parsed.success ? parsed.output : null;
}

async function findViewableScrim(scrimPostId: string) {
	const user = requireUser();
	const post = notFoundIfNullish(
		await ScrimPostRepository.findById(parsedId(scrimPostId) ?? notFound()),
	);

	if (!Scrim.isAccepted(post)) {
		notFound();
	}

	if (!Scrim.isParticipating(post, user.id) && !user.roles.includes("STAFF")) {
		forbidden();
	}

	return { post, user };
}
