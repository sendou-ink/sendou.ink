import * as R from "remeda";
import { createMemo, createSignal, For, onSettled } from "solid-js";
import { ArrowDown, Check } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useVirtualizer } from "~/modules/virtualizer/useVirtualizer";
import { useChatAutoScroll } from "../chat-hooks";
import type { ClientChatMessage } from "../chat-types";
import * as LogLayout from "../core/LogLayout";
import type { ChatProps } from "./Chat";
import { Message, SystemMessage } from "./Message";
import styles from "./MessageLog.module.css";

const ESTIMATED_MESSAGE_HEIGHT = 44;

/** The virtualized message log. Renders in the browser only, the server and the hydration render have {@link MessageLogFallback} in its place. */
export function MessageLog(
	props: Pick<
		ChatProps,
		| "messages"
		| "labelByUserId"
		| "firstUnreadMessageId"
		| "onRetry"
		| "onMarkRead"
		| "fitsMessages"
	> & {
		/** Receives the function scrolling to a message and flashing it, e.g. for a reply's reference. */
		jumpToMessageRef: (jumpToMessage: (messageId: number) => void) => void;
	},
) {
	const { t } = useTranslation(["common"]);
	let messagesContainer: HTMLDivElement | undefined;

	const firstUnreadIndex = createMemo(() => {
		const firstUnreadMessageId = props.firstUnreadMessageId ?? null;
		return firstUnreadMessageId === null
			? -1
			: props.messages.findIndex((msg) => msg.id === firstUnreadMessageId);
	});
	// before the auto scroll, which reads row offsets as soon as it is created
	const virtualizer = useVirtualizer({
		count: () => props.messages.length,
		scrollRef: () => messagesContainer,
		estimatedSize: ESTIMATED_MESSAGE_HEIGHT,
	});

	const [flashingMessageId, setFlashingMessageId] = createSignal<number | null>(
		null,
	);
	const {
		firstUnseenMessageId,
		dismissUnseenMessages,
		scrollToBottom,
		scrollToOffset,
		holdRowInView,
	} = useChatAutoScroll(
		() => props.messages,
		() => messagesContainer,
		{
			firstUnreadMessageId: () =>
				firstUnreadIndex() === -1 ? null : (props.firstUnreadMessageId ?? null),
			firstUnreadOffset: () =>
				firstUnreadIndex() === -1
					? null
					: virtualizer.startOf(firstUnreadIndex()),
		},
	);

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

	const jumpToMessage = (messageId: number) => {
		const indexOfMessage = () =>
			props.messages.findIndex((msg) => msg.id === messageId);
		if (indexOfMessage() === -1) return;

		scrollToOffset(() => {
			const index = indexOfMessage();
			if (index === -1 || !messagesContainer) return null;

			return virtualizer.startOf(index) - messagesContainer.clientHeight / 3;
		});
		setFlashingMessageId(messageId);
	};

	onSettled(() => {
		props.jumpToMessageRef(jumpToMessage);
	});

	const startOfMessage = (publicId: string) => () => {
		const index = props.messages.findIndex((msg) => msg.publicId === publicId);
		return index === -1 ? null : virtualizer.startOf(index);
	};

	// the first unread message when it is still below the view, else the first one that arrived while scrolled up
	const jumpToNewMessages = () => {
		const unseenMessageId = firstUnseenMessageId();
		dismissUnseenMessages();

		const messages = props.messages;
		const container = messagesContainer;
		const firstUnseenIndex = messages.findIndex(
			(msg) => msg.id === unseenMessageId,
		);
		const targetIndex = [firstUnreadIndex(), firstUnseenIndex].find(
			(index) =>
				index !== -1 &&
				container !== undefined &&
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
		const container = messagesContainer;
		const topRowIndex = virtualizer
			.items()
			.find(
				({ start }) => container !== undefined && start >= container.scrollTop,
			)?.index;
		if (
			firstUnreadIndex() !== -1 &&
			topRowIndex !== undefined &&
			topRowIndex > firstUnreadIndex()
		) {
			holdRowInView(startOfMessage(props.messages[topRowIndex].publicId));
		}

		props.onMarkRead?.();
	};

	return (
		<>
			<div
				ref={messagesContainer}
				role="log"
				aria-label="Chat messages"
				class={[
					styles.messages,
					{
						[styles.messagesFitted]: props.fitsMessages,
						[styles.messagesFittedEmpty]:
							props.fitsMessages && props.messages.length === 0,
					},
				]}
			>
				<div
					class={styles.messagesSizer}
					style={{ height: `${virtualizer.totalSize()}px` }}
				>
					<For
						each={virtualizer.items()}
						keyed={(item) => props.messages[item.index]?.publicId}
					>
						{(item) => {
							const msg = createMemo(() => props.messages[item().index]);
							const systemMessage = () => systemMessageText(msg());
							const label = () => {
								const authorUserId = msg().authorUserId;
								return R.isNonNullish(authorUserId)
									? props.labelByUserId?.[authorUserId]
									: undefined;
							};
							const continuation = () =>
								LogLayout.continuesBatch(
									props.messages[item().index - 1],
									msg(),
								);

							return (
								<div
									ref={virtualizer.measureElement(() => item().index)}
									class={[
										styles.messageRow,
										{
											[styles.messageRowFirst]: item().index === 0,
											[styles.messageRowContinuation]: continuation(),
											[styles.messageRowFirstUnread]:
												item().index === firstUnreadIndex(),
										},
									]}
									data-testid="chat-message-row"
									style={{ transform: `translateY(${item().start}px)` }}
								>
									{item().index === firstUnreadIndex() ? (
										<div
											class={styles.unreadDivider}
											data-testid="chat-unread-divider"
										>
											<span
												aria-hidden="true"
												class={styles.unreadDividerLabel}
											>
												{t("common:chat.newLabel")}
											</span>
											<hr
												aria-label={t("common:chat.newMessages")}
												class={styles.unreadDividerLine}
											/>
										</div>
									) : null}
									{systemMessage() ? (
										<SystemMessage message={msg()} text={systemMessage()!} />
									) : (
										<Message
											message={msg()}
											label={label()}
											onRetry={props.onRetry}
											continuation={continuation()}
											flashing={
												!msg().pending && msg().id === flashingMessageId()
											}
											onFlashEnd={() => setFlashingMessageId(null)}
										/>
									)}
								</div>
							);
						}}
					</For>
				</div>
			</div>
			{firstUnseenMessageId() !== null ? (
				<div class={styles.newMessagesBar} data-testid="chat-new-messages-bar">
					<button
						type="button"
						class={styles.newMessagesJump}
						onClick={jumpToNewMessages}
					>
						{t("common:chat.newMessages")}
						<ArrowDown size={14} aria-hidden="true" />
					</button>
					<button
						type="button"
						class={styles.newMessagesMarkRead}
						onClick={markAllRead}
						aria-label={t("common:chat.markAsRead")}
						title={t("common:chat.markAsRead")}
					>
						<Check size={16} aria-hidden="true" />
					</button>
				</div>
			) : null}
		</>
	);
}

export function MessageLogFallback(props: Pick<ChatProps, "fitsMessages">) {
	return (
		<div
			role="log"
			aria-label="Chat messages"
			class={[styles.messages, { [styles.messagesFitted]: props.fitsMessages }]}
		/>
	);
}
