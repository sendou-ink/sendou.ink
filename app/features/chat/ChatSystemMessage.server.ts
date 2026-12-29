import * as R from "remeda";
import { actorIdOrNullSafe } from "~/features/auth/core/user.server";
import * as EventBus from "~/features/events/core/EventBus.server";
import { chatRoomChannel, userChannel } from "~/features/events/events-types";
import { currentSessionId } from "~/features/session-id/session-id-context.server";
import { invariant } from "~/utils/invariant";
import { logger } from "~/utils/logger";
import * as ChatRepository from "./ChatRepository.server";
import * as ChatRoomResolver from "./ChatRoomResolver.server";
import type { RevalidateScope, SystemMessageType } from "./chat-types";
import { createRevalidateBroadcastThrottle } from "./revalidate-broadcast-throttle";

type RevalidateBroadcast = {
	/** Channel whose subscribed pages should refetch, see `chatRoomChannel`. */
	channel: string;
	/** Actor whose submitting tab skips the broadcast (its submission already refreshed the queries), defaults to the request's user. `null` = nobody skips, for changes no page submission made. */
	authorUserId?: number | null;
	revalidateScope?: RevalidateScope;
	/** Marks a moment (ready check, match start): delivered at once, never coalesced by the throttle. */
	unthrottled?: boolean;
};

const REVALIDATE_BROADCAST_THROTTLE_WINDOW_MS = 2_000;
/** A subscriber's refetch takes about 1ms of server time, the rest is headroom. */
const REVALIDATE_SPREAD_PER_SUBSCRIBER_MS = 5;
const REVALIDATE_MAX_SPREAD_MS = 1_500;

const revalidateThrottle = createRevalidateBroadcastThrottle({
	windowMs: REVALIDATE_BROADCAST_THROTTLE_WINDOW_MS,
	sendLeading: (msg) => publishRevalidate(msg),
	// no author on purpose: the trailing broadcast covers many actors' changes,
	// so no client may skip it as a duplicate of their own submission
	sendTrailing: (msg) => publishRevalidate({ ...msg, authorUserId: null }),
});

/** Publishes a contentless revalidate broadcast to the channel(s) so subscribed pages refetch. Throttled per channel unless `unthrottled`, see {@link createRevalidateBroadcastThrottle}. */
export function send(broadcast: RevalidateBroadcast | RevalidateBroadcast[]) {
	for (const msg of Array.isArray(broadcast) ? broadcast : [broadcast]) {
		if (msg.unthrottled) {
			publishRevalidate(msg);
		} else {
			revalidateThrottle.handle(msg);
		}
	}
}

/** Persists a system message (e.g. a reported score) as a chat line and publishes it plus a revalidate broadcast. Fire and forget like {@link send}: failures are logged, never thrown. */
export function sendPersisted(args: {
	roomId: number;
	type: SystemMessageType;
	/** The user the message describes, e.g. who left the group. */
	authorUserId: number;
}): Promise<void> {
	return persistAndPublish(args).catch((err) =>
		logger.error(`Persisting system message "${args.type}" failed:`, err),
	);
}

async function persistAndPublish(args: {
	roomId: number;
	type: SystemMessageType;
	authorUserId: number;
}) {
	const room = await ChatRoomResolver.resolve(args.roomId);
	if (!room) return;

	const inserted = await ChatRepository.insertSystemMessage(args);
	await ChatRepository.upsertReadIndicator({
		userId: args.authorUserId,
		roomId: args.roomId,
		lastSeenMessageId: inserted.id,
	});
	const message = await ChatRepository.findMessageById(inserted.id);
	invariant(message, "inserted system message not found");

	EventBus.publish(
		[...room.participantUserIds.map(userChannel), chatRoomChannel(args.roomId)],
		{ kind: "chatMessage", roomId: args.roomId, message },
	);
	publishRevalidate({ channel: chatRoomChannel(args.roomId) });
}

function publishRevalidate(msg: {
	channel: string;
	revalidateScope?: RevalidateScope;
	authorUserId?: number | null;
}) {
	EventBus.publish([msg.channel], {
		kind: "revalidate",
		scope: msg.revalidateScope,
		spreadMs: Math.min(
			EventBus.subscriberCount(msg.channel) *
				REVALIDATE_SPREAD_PER_SUBSCRIBER_MS,
			REVALIDATE_MAX_SPREAD_MS,
		),
		...(msg.authorUserId === null ? {} : revalidateAuthor(msg.authorUserId)),
	});
}

/** The user and the browser tab (session id) whose submission caused the broadcast: that tab skips it, its submission refreshed the queries already. */
function revalidateAuthor(authorUserId = actorIdOrNullSafe() ?? undefined) {
	return { authorUserId, authorSessionId: currentSessionId() };
}

/** Publishes a contentless "your notifications changed" event to the users' streams. Fire and forget; a missed event only delays the refetch. */
export function notifyNotificationsChanged(userIds: number[]) {
	if (userIds.length === 0) return;

	EventBus.publish(userIds.map(userChannel), {
		kind: "notificationsChanged",
	});
}

/** Publishes a contentless "your header status changed" event to the users' streams, prompting their clients to refetch the global status. Fire and forget; a missed event only delays the refetch until the next catch-up. */
export function notifyStatusChanged(userIds: number[]) {
	if (userIds.length === 0) return;

	EventBus.publish(R.unique(userIds).map(userChannel), {
		kind: "statusChanged",
	});
}

/** Publishes a "your chat room set changed" event after a membership change; clients refetch their room list and drop rooms (and held history) they lost access to. */
export function notifyRoomsChanged(userIds: number[]) {
	if (userIds.length === 0) return;

	EventBus.publish(R.unique(userIds).map(userChannel), {
		kind: "roomsChanged",
	});
}

/** Publishes to the user's streams that they read the room up to the message, so the room's unread count clears on their other open tabs and devices too. */
export function notifyRoomRead(args: {
	userId: number;
	roomId: number;
	lastSeenMessageId: number;
}) {
	EventBus.publish([userChannel(args.userId)], {
		kind: "roomRead",
		roomId: args.roomId,
		lastSeenMessageId: args.lastSeenMessageId,
	});
}

/** Same, for a change to the rooms themselves (participants resolved from them), e.g. the inactive flag flipping with a match completing. Fire and forget like {@link send}. */
export function notifyRoomsChangedByRoomIds(roomIds: number[]): Promise<void> {
	return notifyParticipantsOfRoomsChanged(roomIds).catch((err) =>
		logger.error("Notifying participants of changed chat rooms failed:", err),
	);
}

async function notifyParticipantsOfRoomsChanged(roomIds: number[]) {
	if (roomIds.length === 0) return;

	const rooms = await ChatRoomResolver.resolveAll(roomIds);

	notifyRoomsChanged(rooms.flatMap((room) => room.participantUserIds));
}
