import { createMemo, createSignal, Show } from "solid-js";
import { useUser } from "~/features/auth/core/user";
import { useHydrated } from "~/hooks/useHydrated";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { CommonUser } from "~/utils/kysely.server";
import { MESSAGE_MAX_LENGTH } from "../chat-constants";
import type { ChatRoomListItem, ClientChatMessage } from "../chat-types";
import styles from "./Chat.module.css";
import { Composer } from "./Composer";
import type { ComposerInputHandle } from "./ComposerInput";
import { MessageLog, MessageLogFallback } from "./MessageLog";
import { MessagesContext } from "./MessagesContext";

export interface ChatProps {
	messages: ClientChatMessage[];
	/** Hands a validated composer send to the chat client (optimistic append + POST). */
	onSend: (message: { publicId: string; contents: string }) => void;
	onRetry?: (publicId: string) => void;
	/** Marks every message of the room read, from the "new messages" bar. */
	onMarkRead?: () => void;
	/** Role labels (e.g. "TO") shown next to the author, keyed by user id. */
	labelByUserId?: Record<number, string>;
	/** The viewer's private note sentiments, keyed by user id, shown on the authors' avatars. */
	noteSentimentByUserId?: ChatRoomListItem["noteSentimentByUserId"];
	firstUnreadMessageId?: number | null;
	mentionableUsers?: CommonUser[];
	class?: string;
	/** Makes the log as tall as its messages up to a limit, instead of a fixed height. */
	fitsMessages?: boolean;
	/** Renders the room read-only with an expiry note, e.g. once it has expired. */
	disabled?: boolean;
	/** Renders the room read-only for a viewer who may never post in it (staff reading a private room). */
	readOnly?: boolean;
	/** Shown in place of the composer of a read-only room, defaults to "Read-only". */
	readOnlyNote?: string;
	/** Leaves out the line above the composer, e.g. while a collapsed log has no messages above it. */
	hideComposerSeparator?: boolean;
	/** Most characters a message may count, see `messageMaxLength`. Defaults to the usual chat limit. */
	messageMaxLength?: number;
}

export function Chat(props: ChatProps) {
	const { t } = useTranslation(["common"]);
	const user = useUser();
	// the log is laid out in the browser only, it opens scrolled to its end
	const hydrated = useHydrated();

	const messages = createMemo(() => props.messages);
	const mentionableById = createMemo(() => {
		const byId = new Map<number, CommonUser>();
		for (const mentionable of [
			...(props.mentionableUsers ?? []),
			...messages().flatMap((message) =>
				message.author ? [message.author] : [],
			),
		]) {
			byId.set(mentionable.id, mentionable);
		}
		return byId;
	});
	const mentionCandidates = createMemo(() =>
		[...mentionableById().values()].filter(
			(mentionable) => mentionable.id !== user()?.id,
		),
	);
	const messagesById = createMemo(
		() =>
			new Map(
				messages().flatMap((message) =>
					message.pending ? [] : [[message.id, message] as const],
				),
			),
	);
	const [replyTo, setReplyTo] = createSignal<ClientChatMessage | null>(null);
	let composerInput: ComposerInputHandle | undefined;
	let jumpToMessage: ((messageId: number) => void) | undefined;
	const canPost = () => !props.readOnly && !props.disabled;

	const reply = (message: ClientChatMessage) => {
		setReplyTo(message);
		composerInput?.focus();
	};

	return (
		<MessagesContext
			value={{
				usersById: mentionableById,
				noteSentimentByUserId: () => props.noteSentimentByUserId ?? {},
				ownUserId: () => user()?.id ?? null,
				messagesById,
				onReply: () => (canPost() ? reply : null),
				replyingToMessageId: () => replyTo()?.id ?? null,
				onJumpToMessage: (messageId) => jumpToMessage?.(messageId),
			}}
		>
			<section class={[styles.container, props.class]}>
				<div class={styles.inputContainer}>
					<Show
						when={hydrated()}
						fallback={<MessageLogFallback fitsMessages={props.fitsMessages} />}
					>
						<MessageLog
							messages={messages()}
							jumpToMessageRef={(jump) => {
								jumpToMessage = jump;
							}}
							labelByUserId={props.labelByUserId}
							firstUnreadMessageId={props.firstUnreadMessageId}
							onRetry={props.onRetry}
							onMarkRead={props.onMarkRead}
							fitsMessages={props.fitsMessages}
						/>
					</Show>
					{props.readOnly ? (
						// without a note only observers ever see this so we don't need translations
						<div class="text-xs text-lighter text-center my-4">
							{props.readOnlyNote ?? "Read-only"}
						</div>
					) : props.disabled ? (
						<div class="text-xs text-lighter text-center my-4">
							{t("common:chat.expired")}
						</div>
					) : (
						<Composer
							onSend={props.onSend}
							mentionCandidates={mentionCandidates()}
							replyTo={replyTo()}
							onCancelReply={() => setReplyTo(null)}
							inputRef={(handle) => {
								composerInput = handle;
							}}
							maxLength={props.messageMaxLength ?? MESSAGE_MAX_LENGTH}
							hideSeparator={props.hideComposerSeparator ?? false}
						/>
					)}
				</div>
			</section>
		</MessagesContext>
	);
}
