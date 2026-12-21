import clsx from "clsx";
import { Lock } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { useUser } from "~/features/auth/core/user";
import {
	useChatContext,
	useCurrentRouteChatRooms,
} from "~/features/chat/ChatProvider";
import { HELPDESK_MESSAGE_MAX_LENGTH } from "~/features/chat/chat-constants";
import {
	pendingAuthor,
	pendingMessage,
} from "~/features/chat/chat-pending-message";
import type { ClientChatMessage } from "~/features/chat/chat-types";
import { Chat } from "~/features/chat/components/Chat";
import * as LogLayout from "~/features/chat/core/LogLayout";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { helpdeskPostActionSchema } from "../helpdesk-schemas";
import { helpdeskPostPage } from "../helpdesk-urls";
import styles from "./HelpdeskConversation.module.css";

/** A helpdesk post's thread with its requester and, for the handlers, the internal notes behind a switch. */
export function HelpdeskConversation({
	postId,
	threadRoomId,
	notesRoomId,
	requesterUsername,
	canHandle,
	canAnswer,
	isResolved,
	isOutOfSight = false,
}: {
	postId: number;
	threadRoomId: number;
	/** `null` until the first note, and for viewers who aren't handlers. */
	notesRoomId: number | null;
	requesterUsername: string;
	canHandle: boolean;
	/** Whether the viewer may reply to the requester, see `HelpdeskPost.answererIdsOf`. */
	canAnswer: boolean;
	isResolved: boolean;
	/** Whether the page has it mounted but hidden (the inbox's detail on a narrow screen): neither room is read then. */
	isOutOfSight?: boolean;
}) {
	const { t } = useTranslation(["helpdesk", "common"]);
	const [selectedTab, setSelectedTab] = React.useState<"REPLY" | "NOTE">(
		"REPLY",
	);
	const chatContext = useChatContext();
	const setHiddenRoomIds = chatContext?.setHiddenRoomIds;
	const unreadCountOf = (roomId: number | null) =>
		roomId === null ? 0 : (chatContext?.roomForId(roomId)?.unreadCount ?? 0);

	// a room out of sight (the other tab's, or both while the whole conversation
	// is) counts unread rather than being read on arrival
	const hiddenRoomIdsKey = (
		isOutOfSight
			? [threadRoomId, notesRoomId]
			: canHandle
				? [selectedTab === "REPLY" ? notesRoomId : threadRoomId]
				: []
	)
		.filter((roomId) => roomId !== null)
		.join(",");
	React.useEffect(() => {
		if (!setHiddenRoomIds) return;

		setHiddenRoomIds(
			hiddenRoomIdsKey === "" ? [] : hiddenRoomIdsKey.split(",").map(Number),
		);
		return () => setHiddenRoomIds([]);
	}, [hiddenRoomIdsKey, setHiddenRoomIds]);

	const thread = (
		<RoomConversation
			postId={postId}
			roomId={threadRoomId}
			isResolved={isResolved}
			closedNote={
				canHandle && !canAnswer && !isResolved
					? t("helpdesk:handler.adminOnly")
					: canHandle
						? t("helpdesk:thread.resolved")
						: t("common:chat.helpdeskResolved")
			}
		/>
	);

	return (
		<section className={styles.conversation}>
			{canHandle ? (
				<SendouTabs
					padded={false}
					keepPanelsMounted
					selectedKey={selectedTab}
					onSelectionChange={(key) =>
						setSelectedTab(key === "NOTE" ? "NOTE" : "REPLY")
					}
				>
					<SendouTabList>
						<SendouTab
							id="REPLY"
							number={unreadCountOf(threadRoomId)}
							data-testid="helpdesk-reply-tab"
						>
							<span className={styles.replyTabLabel}>
								{t("helpdesk:thread.reply", { username: requesterUsername })}
							</span>
						</SendouTab>
						<SendouTab
							id="NOTE"
							icon={<Lock className={styles.noteTabIcon} />}
							number={unreadCountOf(notesRoomId)}
							data-testid="helpdesk-note-tab"
						>
							{t("helpdesk:thread.note")}
						</SendouTab>
					</SendouTabList>
					<SendouTabPanel id="REPLY" className={styles.panel}>
						{thread}
					</SendouTabPanel>
					<SendouTabPanel id="NOTE" className={styles.panel}>
						<RoomConversation
							postId={postId}
							roomId={notesRoomId}
							closedNote={t("helpdesk:thread.resolved")}
							isResolved={isResolved}
							isInternal
						/>
					</SendouTabPanel>
				</SendouTabs>
			) : (
				thread
			)}
		</section>
	);
}

/**
 * A room's chat, or for the notes before the first one (`roomId` `null`) a chat whose send creates the
 * room. Both are the same `Chat` so the composer keeps its focus as the first note creates the room.
 */
function RoomConversation({
	postId,
	roomId,
	closedNote,
	isResolved,
	isInternal = false,
}: {
	postId: number;
	roomId: number | null;
	/** Shown in place of the composer once the room takes no messages. */
	closedNote: string;
	isResolved: boolean;
	/** The handlers' notes room, tinted so it isn't mistaken for the requester's thread. */
	isInternal?: boolean;
}) {
	const chatContext = useChatContext();
	const user = useUser();
	const firstNote = useFirstNote(postId);
	// the route's copy over the chat's: it is refetched with the post, so it follows its status
	const room = useCurrentRouteChatRooms().find(
		(entry) => entry.room.id === roomId,
	)?.room;

	if (!chatContext || (roomId !== null && !room)) return null;

	const messages =
		roomId === null ? firstNote.sent : chatContext.messagesForRoom(roomId);

	return (
		<Chat
			messages={messages}
			firstUnreadMessageId={
				roomId === null
					? null
					: LogLayout.firstUnreadMessageId({
							messages,
							divider: chatContext.unreadDividerForRoom(roomId),
							ownUserId: user?.id ?? 0,
						})
			}
			onSend={(message) =>
				roomId === null
					? firstNote.send(message)
					: chatContext.sendMessage(roomId, message)
			}
			onRetry={(publicId) =>
				roomId === null
					? firstNote.retry(publicId)
					: chatContext.retryMessage(roomId, publicId)
			}
			labelByUserId={room?.labelByUserId}
			mentionableUsers={room?.participants}
			messageMaxLength={HELPDESK_MESSAGE_MAX_LENGTH}
			readOnly={room ? !room.canPost : isResolved}
			readOnlyNote={closedNote}
			hideComposerSeparator={messages.length === 0}
			className={clsx(styles.chat, isInternal && styles.chatInternal)}
			messagesContainerClassName={clsx(
				styles.log,
				messages.length === 0 && styles.logEmpty,
			)}
		/>
	);
}

/** Sends the first note through the post's action, showing it pending until the notes room arrives and failed if it doesn't. */
function useFirstNote(postId: number) {
	const user = useUser();
	const { submit, fetcher } = useActionSubmit(helpdeskPostActionSchema, {
		action: helpdeskPostPage(postId),
	});
	const [sent, setSent] = React.useState<ClientChatMessage[]>([]);

	const send = (note: { publicId: string; contents: string }) => {
		if (!user) return;

		setSent((previous) => [
			...previous,
			pendingMessage({ ...note, roomId: 0, author: pendingAuthor(user) }),
		]);
		submit("ADD_FIRST_NOTE", note);
	};

	const retry = (publicId: string) => {
		const failed = sent.find((message) => message.publicId === publicId);
		if (!failed?.contents) return;

		submit("ADD_FIRST_NOTE", { publicId, contents: failed.contents });
	};

	// the notes room arriving replaces these, so any still shown once the submission settled didn't land
	const settled = fetcher.state === "idle";

	return {
		sent: settled
			? sent.map((message) => ({ ...message, failed: true }))
			: sent,
		send,
		retry,
	};
}
