import {
	createEffect,
	createMemo,
	createSignal,
	onFlush,
	Show,
} from "solid-js";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { Lock } from "~/components/icons/lucide";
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
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as mutations from "../api/helpdesk-mutations";
import styles from "./HelpdeskConversation.module.css";

/** A helpdesk post's thread with its requester and, for the handlers, the internal notes behind a switch. */
export function HelpdeskConversation(props: {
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
	const [selectedTab, setSelectedTab] = createSignal<"REPLY" | "NOTE">("REPLY");
	const chatContext = useChatContext();
	const unreadCountOf = (roomId: number | null) =>
		roomId === null ? 0 : (chatContext?.roomForId(roomId)?.unreadCount ?? 0);

	// a room out of sight (the other tab's, or both while the whole conversation
	// is) counts unread rather than being read on arrival
	const hiddenRoomIdsKey = createMemo(() =>
		(props.isOutOfSight
			? [props.threadRoomId, props.notesRoomId]
			: props.canHandle
				? [selectedTab() === "REPLY" ? props.notesRoomId : props.threadRoomId]
				: []
		)
			.filter((roomId) => roomId !== null)
			.join(","),
	);
	createEffect(hiddenRoomIdsKey, (key) => {
		if (!chatContext) return;

		chatContext.setHiddenRoomIds(key === "" ? [] : key.split(",").map(Number));
		return () => chatContext.setHiddenRoomIds([]);
	});

	const threadClosedNote = () =>
		props.canHandle && !props.canAnswer && !props.isResolved
			? t("helpdesk:handler.adminOnly")
			: props.canHandle
				? t("helpdesk:thread.resolved")
				: t("common:chat.helpdeskResolved");

	const thread = () => (
		<RoomConversation
			postId={props.postId}
			roomId={props.threadRoomId}
			isResolved={props.isResolved}
			closedNote={threadClosedNote()}
		/>
	);

	return (
		<section class={styles.conversation}>
			{props.canHandle ? (
				<SendouTabs
					padded={false}
					keepPanelsMounted
					selectedKey={selectedTab()}
					onSelectionChange={(key) =>
						setSelectedTab(key === "NOTE" ? "NOTE" : "REPLY")
					}
				>
					<SendouTabList>
						<SendouTab
							id="REPLY"
							number={unreadCountOf(props.threadRoomId)}
							data-testid="helpdesk-reply-tab"
						>
							<span class={styles.replyTabLabel}>
								{t("helpdesk:thread.reply", {
									username: props.requesterUsername,
								})}
							</span>
						</SendouTab>
						<SendouTab
							id="NOTE"
							icon={<Lock class={styles.noteTabIcon} />}
							number={unreadCountOf(props.notesRoomId)}
							data-testid="helpdesk-note-tab"
						>
							{t("helpdesk:thread.note")}
						</SendouTab>
					</SendouTabList>
					<SendouTabPanel id="REPLY" class={styles.panel}>
						{thread()}
					</SendouTabPanel>
					<SendouTabPanel id="NOTE" class={styles.panel}>
						<RoomConversation
							postId={props.postId}
							roomId={props.notesRoomId}
							closedNote={t("helpdesk:thread.resolved")}
							isResolved={props.isResolved}
							isInternal
						/>
					</SendouTabPanel>
				</SendouTabs>
			) : (
				thread()
			)}
		</section>
	);
}

/**
 * A room's chat, or for the notes before the first one (`roomId` `null`) a chat whose send creates the
 * room. Both are the same `Chat` so the composer keeps its focus as the first note creates the room.
 */
function RoomConversation(props: {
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
	const firstNote = useFirstNote(() => props.postId);
	const routeChatRooms = useCurrentRouteChatRooms();
	// the route's copy over the chat's: it is refetched with the post, so it follows its status
	const room = () =>
		routeChatRooms().find((entry) => entry.room.id === props.roomId)?.room;
	const messages = createMemo(() =>
		props.roomId === null
			? firstNote.sent()
			: (chatContext?.messagesForRoom(props.roomId) ?? []),
	);
	const firstUnreadMessageId = () =>
		props.roomId === null || !chatContext
			? null
			: LogLayout.firstUnreadMessageId({
					messages: messages(),
					divider: chatContext.unreadDividerForRoom(props.roomId),
					ownUserId: user()?.id ?? 0,
				});
	const isReadOnly = () => {
		const shownRoom = room();
		return shownRoom ? !shownRoom.canPost : props.isResolved;
	};
	const chatClass = () =>
		props.isInternal ? `${styles.chat} ${styles.chatInternal}` : styles.chat;
	const logClass = () =>
		messages().length === 0 ? `${styles.log} ${styles.logEmpty}` : styles.log;

	return (
		<>
			{chatContext ? (
				<Show when={props.roomId === null || room()}>
					<Chat
						messages={messages()}
						firstUnreadMessageId={firstUnreadMessageId()}
						onSend={(message) =>
							props.roomId === null
								? firstNote.send(message)
								: chatContext.sendMessage(props.roomId, message)
						}
						onRetry={(publicId) =>
							props.roomId === null
								? firstNote.retry(publicId)
								: chatContext.retryMessage(props.roomId, publicId)
						}
						labelByUserId={room()?.labelByUserId}
						mentionableUsers={room()?.participants}
						messageMaxLength={HELPDESK_MESSAGE_MAX_LENGTH}
						readOnly={isReadOnly()}
						readOnlyNote={props.closedNote}
						hideComposerSeparator={messages().length === 0}
						class={chatClass()}
						messagesContainerClassName={logClass()}
					/>
				</Show>
			) : null}
		</>
	);
}

/** Sends the first note as the mutation creating their room, showing it pending until the notes room arrives and failed if it doesn't. */
function useFirstNote(postId: () => number) {
	const user = useUser();
	const addFirstNote = useMutation(mutations.addFirstNote);
	const [sent, setSent] = createSignal<ClientChatMessage[]>([]);

	const send = (note: { publicId: string; contents: string }) => {
		const author = user();
		if (!author) return;

		// shown now, not once the mutation has landed
		onFlush(() =>
			setSent((previous) => [
				...previous,
				pendingMessage({ ...note, roomId: 0, author: pendingAuthor(author) }),
			]),
		);
		void addFirstNote({ postId: postId(), ...note });
	};

	const retry = (publicId: string) => {
		const failed = sent().find((message) => message.publicId === publicId);
		if (!failed?.contents) return;

		void addFirstNote({
			postId: postId(),
			publicId,
			contents: failed.contents,
		});
	};

	return {
		// the notes room arriving replaces these, so any still shown once the mutation settled didn't land
		sent: () =>
			addFirstNote.pending()
				? sent()
				: sent().map((message) => ({ ...message, failed: true })),
		send,
		retry,
	};
}
