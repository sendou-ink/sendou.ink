/**
 * In-app (and web push) notifications about helpdesk posts: the requesters hear about handler replies
 * and resolves, the assignee about requester replies and a user a handler adds to a thread about being
 * added. Each comes with a new message in the post's thread and is resolved once its recipient reads the thread. Escalations notify nobody, the daily
 * staff recap lists them.
 */
import * as ChatRoomResolver from "~/features/chat/ChatRoomResolver.server";
import { notify } from "~/features/notifications/core/notify.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import * as NotificationRepository from "~/features/notifications/NotificationRepository.server";
import type { Notification } from "~/features/notifications/notifications-types";
import { avatarUrl } from "~/utils/urls";

const HELPDESK_NOTIFICATION_TYPES = [
	"HELPDESK_REPLY",
	"HELPDESK_RESOLVED",
	"HELPDESK_REQUESTER_REPLY",
	"HELPDESK_ADDED",
] as const;

interface Actor {
	id: number;
	username: string;
	avatar: string | null;
}

/**
 * Tells the requesters (the thread's participants) a handler replied. One per post while unseen: a
 * requester who hasn't looked at the earlier one isn't notified again.
 */
export async function notifyHandlerReplied({
	postId,
	requesterIds,
	replier,
}: {
	postId: number;
	requesterIds: number[];
	replier: Actor;
}) {
	await notifyOncePerPost({
		userIds: requesterIds.filter((userId) => userId !== replier.id),
		notification: {
			type: "HELPDESK_REPLY",
			meta: { postId, replierUsername: replier.username },
			pictureUrl: pictureUrlOf(replier),
		},
	});
}

/** Tells the post's assignee the requester replied, one per post while unseen. */
export async function notifyRequesterReplied({
	post,
	requester,
}: {
	post: { id: number; assignedUserId: number | null };
	requester: Actor;
}) {
	if (post.assignedUserId === null || post.assignedUserId === requester.id) {
		return;
	}

	await notifyOncePerPost({
		userIds: [post.assignedUserId],
		notification: {
			type: "HELPDESK_REQUESTER_REPLY",
			meta: { postId: post.id, requesterUsername: requester.username },
			pictureUrl: pictureUrlOf(requester),
		},
	});
}

/**
 * Tells the requesters (the thread's participants) a handler resolved their post. It replaces their
 * unseen reply notification of the post, so a reply right before resolving pushes only once.
 */
export async function notifyResolved({
	post,
	resolver,
}: {
	post: { id: number; chatRoomId: number | null };
	resolver: Actor;
}) {
	if (post.chatRoomId === null) return;
	const thread = await ChatRoomResolver.resolve(post.chatRoomId);
	if (!thread) return;

	const requesterIds = thread.participantUserIds.filter(
		(userId) => userId !== resolver.id,
	);
	// seen, its push still in the grace period is not sent
	await resolveNotifications({
		userIds: requesterIds,
		type: "HELPDESK_REPLY",
		meta: { postId: post.id },
	});

	await notify({
		userIds: requesterIds,
		notification: {
			type: "HELPDESK_RESOLVED",
			meta: { postId: post.id, resolverUsername: resolver.username },
			pictureUrl: pictureUrlOf(resolver),
		},
		allowRepeats: true,
	});
}

/** Tells the user a handler added them to the post's thread. */
export async function notifyAdded({
	postId,
	userId,
	adder,
}: {
	postId: number;
	userId: number;
	adder: Actor;
}) {
	await notify({
		userIds: [userId],
		notification: {
			type: "HELPDESK_ADDED",
			meta: { postId, adderUsername: adder.username },
			pictureUrl: pictureUrlOf(adder),
		},
		allowRepeats: true,
	});
}

/** Marks the user's notifications about the post as seen, as they read its thread. */
export async function resolveForViewer({
	postId,
	userId,
}: {
	postId: number;
	userId: number;
}) {
	for (const type of HELPDESK_NOTIFICATION_TYPES) {
		await resolveNotifications({
			userIds: [userId],
			type,
			meta: { postId },
		});
	}
}

async function notifyOncePerPost({
	userIds,
	notification,
}: {
	userIds: number[];
	notification: Extract<
		Notification,
		{ type: "HELPDESK_REPLY" | "HELPDESK_REQUESTER_REPLY" }
	>;
}) {
	const alreadyNotifiedIds =
		await NotificationRepository.findUserIdsWithUnseenByType({
			userIds,
			type: notification.type,
			meta: { postId: notification.meta.postId },
		});

	await notify({
		userIds: userIds.filter((userId) => !alreadyNotifiedIds.includes(userId)),
		notification,
		// the unseen check above already keeps it to one at a time
		allowRepeats: true,
	});
}

function pictureUrlOf(actor: Actor) {
	return actor.avatar ? avatarUrl(actor.avatar, "sm") : undefined;
}
