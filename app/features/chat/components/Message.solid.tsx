// twin-of: Message.tsx@f2a4a86ff27e
import type { JSX } from "@solidjs/web";
import { sub } from "date-fns";
import { createMemo, Show, useContext } from "solid-js";
import { Reply as ReplyIcon, RotateCw } from "~/components/icons/lucide";
import { QRCodeSVG } from "~/components/QRCodeSVG.solid";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import { Avatar } from "../../../components/Avatar";
import { SendouButton } from "../../../components/elements/Button";
import { useDateTimeFormat } from "../../../hooks/intl/useDateTimeFormat";
import type { ChatMessageAuthor, ClientChatMessage } from "../chat-types";
import * as Mentions from "../core/Mentions";
import * as MessageLinks from "../core/MessageLinks";
import * as Replies from "../core/Replies";
import * as Stickers from "../core/Stickers";
import styles from "./Message.module.css";
import { MessagesContext } from "./MessagesContext";
import { StickerImage } from "./StickerImage";

const STICKER_MESSAGE_SIZE = 96;

export function Message(props: {
	message: ClientChatMessage;
	label?: string;
	onRetry?: (publicId: string) => void;
	continuation: boolean;
	flashing: boolean;
	onFlashEnd: () => void;
}) {
	const { t } = useTranslation(["common"]);
	const context = useContext(MessagesContext);
	const author = () => props.message.author;
	const replySplit = createMemo(() =>
		Replies.split(props.message.contents ?? ""),
	);
	const stickerSplit = createMemo(() => Stickers.split(replySplit().rest));
	const replyToMessageId = () => replySplit().replyToMessageId;
	const repliedMessage = () => {
		const id = replyToMessageId();
		return id !== null ? context.messagesById().get(id) : undefined;
	};
	const isOwn = () => {
		const ownUserId = context.ownUserId();
		return ownUserId !== null && props.message.authorUserId === ownUserId;
	};
	const highlighted = () => {
		const ownUserId = context.ownUserId();
		return (
			ownUserId !== null &&
			!isOwn() &&
			((props.message.contents !== null &&
				Mentions.mentionsUser(props.message.contents, ownUserId)) ||
				repliedMessage()?.authorUserId === ownUserId)
		);
	};
	const canReply = () => context.onReply() !== null && !props.message.pending;

	return (
		<div
			class={[
				styles.message,
				styles.messageHoverable,
				{
					[styles.messageMentionsYou]: highlighted(),
					[styles.messageFailed]: props.message.failed,
					[styles.messageReplyTarget]:
						!props.message.pending &&
						props.message.id === context.replyingToMessageId(),
					[styles.messageFlash]: props.flashing,
				},
			]}
			tabindex={-1}
			onAnimationEnd={(event) => {
				if (event.target === event.currentTarget) props.onFlashEnd();
			}}
		>
			{replyToMessageId() !== null ? (
				<ReplyReference message={repliedMessage()} />
			) : null}
			{props.continuation ? (
				<div class={styles.continuationGutter} />
			) : author() ? (
				<div
					class={[
						styles.avatarWrapper,
						{ [styles.avatarWrapperStaff]: Boolean(props.label) },
					]}
				>
					<Avatar user={author()!} size="xs" />
					{props.label ? (
						<span class={styles.avatarBadge}>{props.label}</span>
					) : null}
				</div>
			) : null}
			<div class={styles.messageBody}>
				{props.continuation ? null : (
					<div class={styles.messageInfo}>
						<div
							class={[styles.messageUser, "truncate"]}
							style={
								author()?.chatNameHue
									? { "--chat-hue": String(author()?.chatNameHue) }
									: undefined
							}
						>
							{author()?.username ?? "???"}
						</div>
						<PronounsTag author={author()} />
						{!props.message.pending ? (
							<MessageTimestamp createdAt={props.message.createdAt} />
						) : null}
					</div>
				)}
				<div
					class={[
						styles.messageContents,
						{ [styles.messageContentsPending]: props.message.pending },
					]}
				>
					{stickerSplit().text ? (
						<MessageContents text={stickerSplit().text} />
					) : null}
					{stickerSplit().sticker ? (
						<StickerImage
							sticker={stickerSplit().sticker!}
							size={STICKER_MESSAGE_SIZE}
							alt={stickerSplit().sticker?.name}
							class={styles.sticker}
							data-testid="chat-message-sticker"
						/>
					) : null}
				</div>
				{props.message.failed && props.onRetry ? (
					<SendouButton
						variant="minimal-destructive"
						size="miniscule"
						icon={<RotateCw />}
						onClick={() => props.onRetry?.(props.message.publicId)}
						class={styles.retryButton}
					>
						{t("common:chat.retrySend")}
					</SendouButton>
				) : null}
			</div>
			{canReply() ? (
				<SendouButton
					variant="minimal"
					size="miniscule"
					shape="square"
					icon={<ReplyIcon />}
					aria-label={t("common:chat.reply.action")}
					onClick={() => context.onReply()?.(props.message)}
					class={styles.replyButton}
				/>
			) : null}
		</div>
	);
}

function ReplyReference(props: { message: ClientChatMessage | undefined }) {
	const { t } = useTranslation(["common"]);
	const context = useContext(MessagesContext);

	return (
		<Show
			when={props.message}
			fallback={
				<div class={styles.replyReference}>
					<span class={styles.replyReferenceGutter} />
					<span class={[styles.replyReferenceText, "truncate"]}>
						{t("common:chat.reply.unavailable")}
					</span>
				</div>
			}
		>
			{(message) => {
				const split = createMemo(() =>
					Stickers.split(Replies.split(message().contents ?? "").rest),
				);
				const snippet = () =>
					Mentions.split(split().text)
						.map((part) =>
							part.type === "mention"
								? `@${context.usersById().get(part.userId)?.username ?? t("common:chat.mention.unknownUser")}`
								: part.text,
						)
						.join("");

				return (
					<button
						type="button"
						class={[styles.replyReference, styles.replyReferenceButton]}
						onClick={() => context.onJumpToMessage(message().id)}
					>
						<span class={styles.replyReferenceGutter} />
						<span class={styles.replyReferenceContent}>
							{message().author ? (
								<Avatar user={message().author!} size="xxxs" />
							) : null}
							<span class={styles.replyReferenceAuthor}>
								@{message().author?.username ?? "???"}
							</span>
							<span class={[styles.replyReferenceText, "truncate"]}>
								{snippet() || split().sticker?.name}
							</span>
						</span>
					</button>
				);
			}}
		</Show>
	);
}

function PronounsTag(props: { author: ChatMessageAuthor | null }) {
	return (
		<Show when={props.author?.pronouns}>
			{(pronouns) => (
				<span class={styles.pronounsTag}>
					{pronouns().subject}/{pronouns().object}
				</span>
			)}
		</Show>
	);
}

export function SystemMessage(props: {
	message: ClientChatMessage;
	text: string;
}) {
	return (
		<div class={styles.message}>
			<div>
				<div class="stack horizontal sm">
					<MessageTimestamp createdAt={props.message.createdAt} />
				</div>
				<div
					class={[
						styles.messageContents,
						"text-xs text-lighter font-semi-bold",
					]}
				>
					{props.text}
				</div>
			</div>
		</div>
	);
}

function MessageContents(props: { text: string }) {
	return (
		<>
			{Mentions.split(props.text).map((part) =>
				part.type === "mention" ? (
					<Mention userId={part.userId} />
				) : (
					<TextWithRoomLinks text={part.text} />
				),
			)}
		</>
	);
}

function Mention(props: { userId: number }) {
	const { t } = useTranslation(["common"]);
	const context = useContext(MessagesContext);

	return (
		<span
			class={[
				styles.mention,
				{ [styles.mentionSelf]: props.userId === context.ownUserId() },
			]}
		>
			@
			{context.usersById().get(props.userId)?.username ??
				t("common:chat.mention.unknownUser")}
		</span>
	);
}

function TextWithRoomLinks(props: { text: string }) {
	const parts = createMemo(() => {
		const text = props.text;
		const matches = MessageLinks.findRoomLinks(text);
		if (matches.length === 0) return [text];

		const result: JSX.Element[] = [];
		let lastIndex = 0;

		for (const match of matches) {
			if (match.index > lastIndex) {
				result.push(text.slice(lastIndex, match.index));
			}
			result.push(
				<span class={styles.roomLinkBlock}>
					<QRCodeSVG value={match.url} size={120} class={styles.roomQrCode} />
					<a
						href={match.url}
						target="_blank"
						rel="noopener noreferrer"
						class={styles.roomLink}
					>
						{match.url}
					</a>
				</span>,
			);
			lastIndex = match.index + match.url.length;
		}

		if (lastIndex < text.length) {
			result.push(text.slice(lastIndex));
		}

		return result;
	});

	return <>{parts()}</>;
}

function MessageTimestamp(props: { createdAt: number }) {
	const { formatter: dateTimeFormatter } = useDateTimeFormat({
		day: "numeric",
		month: "numeric",
		hour: "numeric",
		minute: "numeric",
	});
	const { formatter: timeFormatter } = useDateTimeFormat({
		hour: "numeric",
		minute: "numeric",
	});
	const text = () => {
		const date = databaseTimestampToDate(props.createdAt);
		const moreThanDayAgo = sub(new Date(), { days: 1 }) > date;

		return moreThanDayAgo
			? dateTimeFormatter().format(date)
			: timeFormatter().format(date);
	};

	return <time class={styles.messageTime}>{text()}</time>;
}
