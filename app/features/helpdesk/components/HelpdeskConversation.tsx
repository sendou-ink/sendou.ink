import clsx from "clsx";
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
import {
	pendingAuthor,
	pendingMessage,
} from "~/features/chat/chat-pending-message";
import type { ClientChatMessage } from "~/features/chat/chat-types";
import { Chat } from "~/features/chat/components/Chat";
import * as LogLayout from "~/features/chat/core/LogLayout";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { helpdeskPostActionSchema } from "../helpdesk-schemas";
import styles from "./HelpdeskConversation.module.css";

/** A helpdesk post's thread with its requester and, for the handlers, the internal notes behind a switch. */
export function HelpdeskConversation({
	threadRoomId,
	notesRoomId,
	canHandle,
	isResolved,
}: {
	threadRoomId: number;
	/** `null` until the first note, and for viewers who aren't handlers. */
	notesRoomId: number | null;
	canHandle: boolean;
	isResolved: boolean;
}) {
	const { t } = useTranslation(["helpdesk", "common"]);
	const [selectedTab, setSelectedTab] = React.useState<"REPLY" | "NOTE">(
		"REPLY",
	);
	const setHiddenRoomIds = useChatContext()?.setHiddenRoomIds;

	// the room of the tab out of sight counts unread rather than being read on arrival
	const hiddenRoomId = selectedTab === "REPLY" ? notesRoomId : threadRoomId;
	React.useEffect(() => {
		if (!canHandle || !setHiddenRoomIds) return;

		setHiddenRoomIds(hiddenRoomId === null ? [] : [hiddenRoomId]);
		return () => setHiddenRoomIds([]);
	}, [canHandle, hiddenRoomId, setHiddenRoomIds]);

	const thread = (
		<RoomConversation
			roomId={threadRoomId}
			isResolved={isResolved}
			closedNote={
				canHandle
					? t("helpdesk:thread.resolved")
					: t("common:chat.helpdeskResolved")
			}
		/>
	);

	return (
		<section className={styles.conversation}>
			<h2 className={styles.title}>{t("helpdesk:thread.title")}</h2>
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
						<SendouTab id="REPLY" data-testid="helpdesk-reply-tab">
							{t("helpdesk:thread.reply")}
						</SendouTab>
						<SendouTab id="NOTE" data-testid="helpdesk-note-tab">
							{t("helpdesk:thread.note")}
						</SendouTab>
					</SendouTabList>
					<SendouTabPanel id="REPLY" className={styles.panel}>
						{thread}
					</SendouTabPanel>
					<SendouTabPanel id="NOTE" className={styles.panel}>
						<p className={styles.notesHint}>{t("helpdesk:thread.notesHint")}</p>
						<RoomConversation
							roomId={notesRoomId}
							closedNote={t("helpdesk:thread.resolved")}
							isResolved={isResolved}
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
	roomId,
	closedNote,
	isResolved,
}: {
	roomId: number | null;
	/** Shown in place of the composer once the room takes no messages. */
	closedNote: string;
	isResolved: boolean;
}) {
	const chatContext = useChatContext();
	const user = useUser();
	const firstNote = useFirstNote();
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
			readOnly={room ? !room.canPost : isResolved}
			readOnlyNote={closedNote}
			className={styles.chat}
			messagesContainerClassName={clsx(
				styles.log,
				messages.length === 0 && styles.logEmpty,
			)}
		/>
	);
}

/** Sends the first note through the post's action, showing it pending until the notes room arrives and failed if it doesn't. */
function useFirstNote() {
	const user = useUser();
	const { submit, fetcher } = useActionSubmit(helpdeskPostActionSchema);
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
