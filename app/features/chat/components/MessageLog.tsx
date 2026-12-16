import clsx from "clsx";
import { ArrowDown, Check } from "lucide-react";
import * as React from "react";
import { browser } from "react-dom";
import { useTranslation } from "react-i18next";
import * as R from "remeda";
import { useLatestRef } from "~/hooks/useLatestRef";
import { useVirtualizer } from "~/modules/virtualizer/react";
import { useChatAutoScroll } from "../chat-hooks";
import type { ClientChatMessage } from "../chat-types";
import * as LogLayout from "../core/LogLayout";
import type { ChatProps } from "./Chat";
import { Message, SystemMessage } from "./Message";
import styles from "./MessageLog.module.css";

const ESTIMATED_MESSAGE_HEIGHT = 44;

export function MessageLog({
	messages,
	labelByUserId,
	firstUnreadMessageId = null,
	onRetry,
	onMarkRead,
	jumpToMessageRef,
	className,
}: Pick<
	ChatProps,
	| "messages"
	| "labelByUserId"
	| "firstUnreadMessageId"
	| "onRetry"
	| "onMarkRead"
> & {
	jumpToMessageRef: React.Ref<(messageId: number) => void>;
	className?: string;
}) {
	React.use(browser("the chat log opens scrolled to its end"));

	const { t } = useTranslation(["common"]);
	const messagesContainerRef = React.useRef<HTMLDivElement>(null);

	const firstUnreadIndex =
		firstUnreadMessageId === null
			? -1
			: messages.findIndex((msg) => msg.id === firstUnreadMessageId);
	const [flashingMessageId, setFlashingMessageId] = React.useState<
		number | null
	>(null);
	const {
		firstUnseenMessageId,
		dismissUnseenMessages,
		scrollToBottom,
		scrollToOffset,
		holdRowInView,
	} = useChatAutoScroll(messages, messagesContainerRef, {
		firstUnreadMessageId: firstUnreadIndex === -1 ? null : firstUnreadMessageId,

		firstUnreadOffset: () =>
			firstUnreadIndex === -1 ? null : virtualizer.startOf(firstUnreadIndex),
	});

	const systemMessageText = (msg: ClientChatMessage) => {
		const name = msg.author?.username ?? "";

		switch (msg.type) {
			case "SCORE_REPORTED": {
				return t("common:chat.systemMsg.scoreReported", { name });
			}
			case "SCORE_CONFIRMED": {
				return t("common:chat.systemMsg.scoreConfirmed", { name });
			}
			case "SCORE_DISPUTED": {
				return t("common:chat.systemMsg.scoreDisputed", { name });
			}
			case "CANCEL_REPORTED": {
				return t("common:chat.systemMsg.cancelReported", { name });
			}
			case "CANCEL_CONFIRMED": {
				return t("common:chat.systemMsg.cancelConfirmed", { name });
			}
			case "CANCEL_REFUSED": {
				return t("common:chat.systemMsg.cancelRefused", { name });
			}
			case "USER_JOINED": {
				return t("common:chat.systemMsg.userJoined", { name });
			}
			case "USER_LEFT": {
				return t("common:chat.systemMsg.userLeft", { name });
			}
			case "USER_LEFT_LOBBY": {
				return t("common:chat.systemMsg.userLeftLobby", { name });
			}
			case "LEAVING_AFTER_SET": {
				return t("common:chat.systemMsg.leavingAfterSet", { name });
			}
			case "STAYING_AFTER_SET": {
				return t("common:chat.systemMsg.stayingAfterSet", { name });
			}
			case "HOST_CHANGED": {
				return t("common:chat.systemMsg.hostChanged", { name });
			}
			case "SET_FORFEITED": {
				return t("common:chat.systemMsg.setForfeited", { name });
			}
			case "SET_CALLED_OFF": {
				return t("common:chat.systemMsg.setCalledOff", { name });
			}
			case "MAP_REPLAYED": {
				return t("common:chat.systemMsg.mapReplayed", { name });
			}
			case "MAP_PICKED": {
				return t("common:chat.systemMsg.mapPicked", { name });
			}
			case "MAP_BANNED": {
				return t("common:chat.systemMsg.mapBanned", { name });
			}
			case "MODE_PICKED": {
				return t("common:chat.systemMsg.modePicked", { name });
			}
			case "MODE_BANNED": {
				return t("common:chat.systemMsg.modeBanned", { name });
			}
			case "LEAGUE_TIMES_PROPOSED": {
				return t("common:chat.systemMsg.leagueTimesProposed", { name });
			}
			case "LEAGUE_TIME_PICKED": {
				return t("common:chat.systemMsg.leagueTimePicked", { name });
			}
			case "LEAGUE_RESCHEDULE_DECLINED": {
				return t("common:chat.systemMsg.leagueRescheduleDeclined", { name });
			}
			case "LEAGUE_TIME_SET_BY_ORGANIZER": {
				return t("common:chat.systemMsg.leagueTimeSetByOrganizer", { name });
			}
			case "HELPDESK_CREATED": {
				return t("common:chat.systemMsg.helpdeskCreated", { name });
			}
			case "HELPDESK_ASSIGNED": {
				return t("common:chat.systemMsg.helpdeskAssigned", { name });
			}
			case "HELPDESK_UNASSIGNED": {
				return t("common:chat.systemMsg.helpdeskUnassigned", { name });
			}
			case "HELPDESK_RESOLVED": {
				return t("common:chat.systemMsg.helpdeskResolved", { name });
			}
			case "HELPDESK_CANCELED": {
				return t("common:chat.systemMsg.helpdeskCanceled", { name });
			}
			case "HELPDESK_REOPENED": {
				return t("common:chat.systemMsg.helpdeskReopened", { name });
			}
			case "HELPDESK_IMAGES_ADDED": {
				return t("common:chat.systemMsg.helpdeskImagesAdded", { name });
			}
			case "HELPDESK_TOURNAMENT_OVER": {
				return t("common:chat.systemMsg.helpdeskTournamentOver");
			}
			case "HELPDESK_PARTICIPANT_ADDED": {
				return t("common:chat.systemMsg.helpdeskParticipantAdded", { name });
			}
			case "HELPDESK_PARTICIPANT_REMOVED": {
				return t("common:chat.systemMsg.helpdeskParticipantRemoved", {
					name,
				});
			}
			case "TO_REQUESTED": {
				return t("common:chat.systemMsg.toRequested", { name });
			}
			case "TO_REQUEST_TAKEN": {
				return t("common:chat.systemMsg.toRequestTaken", { name });
			}
			default: {
				return null;
			}
		}
	};

	const virtualizer = useVirtualizer({
		count: messages.length,
		scrollRef: messagesContainerRef,
		estimatedSize: ESTIMATED_MESSAGE_HEIGHT,
	});

	const messagesRef = useLatestRef(messages);
	const jumpToMessage = (messageId: number) => {
		const indexOfMessage = () =>
			messagesRef.current.findIndex((msg) => msg.id === messageId);
		if (indexOfMessage() === -1) return;

		scrollToOffset(() => {
			const index = indexOfMessage();
			const container = messagesContainerRef.current;
			if (index === -1 || !container) return null;

			return virtualizer.startOf(index) - container.clientHeight / 3;
		});
		setFlashingMessageId(messageId);
	};

	React.useImperativeHandle(jumpToMessageRef, () => jumpToMessage);

	const startOfMessage = (publicId: string) => () => {
		const index = messagesRef.current.findIndex(
			(msg) => msg.publicId === publicId,
		);
		return index === -1 ? null : virtualizer.startOf(index);
	};

	// the first unread message when it is still below the view, else the first one that arrived while scrolled up
	const jumpToNewMessages = () => {
		dismissUnseenMessages();

		const container = messagesContainerRef.current;
		const firstUnseenIndex = messages.findIndex(
			(msg) => msg.id === firstUnseenMessageId,
		);
		const targetIndex = [firstUnreadIndex, firstUnseenIndex].find(
			(index) =>
				index !== -1 &&
				container !== null &&
				virtualizer.startOf(index) >=
					container.scrollTop + container.clientHeight,
		);
		if (targetIndex === undefined) {
			scrollToBottom();
			return;
		}

		scrollToOffset(startOfMessage(messages[targetIndex].publicId));
	};

	const markAllRead = () => {
		dismissUnseenMessages();

		// the divider going away would otherwise pull the messages below it up when it is above the view
		const container = messagesContainerRef.current;
		const topRowIndex = virtualizer.items.find(
			({ start }) => container !== null && start >= container.scrollTop,
		)?.index;
		if (
			firstUnreadIndex !== -1 &&
			topRowIndex !== undefined &&
			topRowIndex > firstUnreadIndex
		) {
			holdRowInView(startOfMessage(messages[topRowIndex].publicId));
		}

		onMarkRead?.();
	};

	return (
		<>
			<div
				ref={messagesContainerRef}
				role="log"
				aria-label="Chat messages"
				className={clsx(styles.messages, className)}
			>
				<div
					className={styles.messagesSizer}
					style={{ height: virtualizer.totalSize }}
				>
					{virtualizer.items.map(({ index, start }) => {
						const msg = messages[index];
						const systemMessage = systemMessageText(msg);
						const isFirstUnread = index === firstUnreadIndex;
						const continuation = LogLayout.continuesBatch(
							messages[index - 1],
							msg,
						);

						return (
							<div
								key={msg.publicId}
								ref={virtualizer.measureElement(index)}
								className={clsx(styles.messageRow, {
									[styles.messageRowFirst]: index === 0,
									[styles.messageRowContinuation]: continuation,
									[styles.messageRowFirstUnread]: isFirstUnread,
								})}
								data-testid="chat-message-row"
								style={{ transform: `translateY(${start}px)` }}
							>
								{isFirstUnread ? (
									<div
										className={styles.unreadDivider}
										data-testid="chat-unread-divider"
									>
										<span aria-hidden className={styles.unreadDividerLabel}>
											{t("common:chat.newLabel")}
										</span>
										<hr
											aria-label={t("common:chat.newMessages")}
											className={styles.unreadDividerLine}
										/>
									</div>
								) : null}
								{systemMessage ? (
									<SystemMessage message={msg} text={systemMessage} />
								) : (
									<Message
										message={msg}
										label={
											R.isNonNullish(msg.authorUserId)
												? labelByUserId?.[msg.authorUserId]
												: undefined
										}
										onRetry={onRetry}
										continuation={continuation}
										flashing={!msg.pending && msg.id === flashingMessageId}
										onFlashEnd={() => setFlashingMessageId(null)}
									/>
								)}
							</div>
						);
					})}
				</div>
			</div>
			{firstUnseenMessageId !== null ? (
				<div
					className={styles.newMessagesBar}
					data-testid="chat-new-messages-bar"
				>
					<button
						type="button"
						className={styles.newMessagesJump}
						onClick={jumpToNewMessages}
					>
						{t("common:chat.newMessages")}
						<ArrowDown size={14} aria-hidden />
					</button>
					<button
						type="button"
						className={styles.newMessagesMarkRead}
						onClick={markAllRead}
						aria-label={t("common:chat.markAsRead")}
						title={t("common:chat.markAsRead")}
					>
						<Check size={16} aria-hidden />
					</button>
				</div>
			) : null}
		</>
	);
}

export function MessageLogFallback({ className }: { className?: string }) {
	return (
		<div
			role="log"
			aria-label="Chat messages"
			className={clsx(styles.messages, className)}
		/>
	);
}
