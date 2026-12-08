// twin-of: MessageLog.tsx@042cc325e15c
import * as R from "remeda";
import { createMemo, createSignal, For, onSettled } from "solid-js";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useVirtualizer } from "~/modules/virtualizer/react";
import { SendouButton } from "../../../components/elements/Button";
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
		"messages" | "labelByUserId" | "firstUnreadMessageId" | "onRetry"
	> & {
		/** Receives the function scrolling to a message and flashing it, e.g. for a reply's reference. */
		jumpToMessageRef: (jumpToMessage: (messageId: number) => void) => void;
		class?: string;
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
	const [flashingMessageId, setFlashingMessageId] = createSignal<number | null>(
		null,
	);
	const { unseenMessagesInTheRoom, scrollToBottom, scrollToOffset } =
		useChatAutoScroll(
			() => props.messages,
			() => messagesContainer,
			{
				firstUnreadMessageId: () =>
					firstUnreadIndex() === -1
						? null
						: (props.firstUnreadMessageId ?? null),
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
			default: {
				return null;
			}
		}
	};

	const virtualizer = useVirtualizer({
		count: () => props.messages.length,
		scrollRef: () => messagesContainer,
		estimatedSize: ESTIMATED_MESSAGE_HEIGHT,
	});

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

	return (
		<>
			<div
				ref={messagesContainer}
				role="log"
				aria-label="Chat messages"
				class={[styles.messages, props.class]}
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
							const msg = () => props.messages[item().index];
							const systemMessage = () => systemMessageText(msg());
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
											label={
												R.isNonNullish(msg().authorUserId)
													? props.labelByUserId?.[msg().authorUserId!]
													: undefined
											}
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
			{unseenMessagesInTheRoom() ? (
				<SendouButton class={styles.unseenMessages} onClick={scrollToBottom}>
					{t("common:chat.newMessages")}
				</SendouButton>
			) : null}
		</>
	);
}

export function MessageLogFallback(props: { class?: string }) {
	return (
		<div
			role="log"
			aria-label="Chat messages"
			class={[styles.messages, props.class]}
		/>
	);
}
