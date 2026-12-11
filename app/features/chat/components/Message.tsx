import clsx from "clsx";
import { sub } from "date-fns";
import { Reply, RotateCw } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { toastQueue } from "~/components/elements/Toast";
import { NoteAvatar } from "~/components/NoteAvatar";
import { PagePill } from "~/components/PagePill";
import { Config } from "~/config";
import {
	UserCard,
	useLoadedUserCardData,
} from "~/features/user-card/components/UserCard";
import { useHasRole } from "~/modules/permissions/hooks";
import { databaseTimestampToDate } from "~/utils/dates";
import { chatStickerUrl, customChatImageUrl } from "~/utils/urls";
import { Avatar } from "../../../components/Avatar";
import { SendouButton } from "../../../components/elements/Button";
import { useDateTimeFormat } from "../../../hooks/intl/useDateTimeFormat";
import { useOwnCustomImages } from "../chat-hooks";
import type {
	ChatMessageAuthor,
	ClientChatMessage,
	MessageCustomImage,
} from "../chat-types";
import * as Emojis from "../core/Emojis";
import * as Emotes from "../core/Emotes";
import * as Mentions from "../core/Mentions";
import * as MessageLinks from "../core/MessageLinks";
import * as Replies from "../core/Replies";
import * as Stickers from "../core/Stickers";
import { siteEmoteName, siteEmoteShortcode } from "../site-emotes";
import { LinkEmbedCards } from "./LinkEmbedCards";
import styles from "./Message.module.css";
import { MessagesContext } from "./MessagesContext";
import { StickerImage } from "./StickerImage";

const STICKER_MESSAGE_SIZE = 96;

export function Message({
	message,
	label,
	onRetry,
	continuation,
	flashing,
	onFlashEnd,
}: {
	message: ClientChatMessage;
	label?: string;
	onRetry?: (publicId: string) => void;
	continuation: boolean;
	flashing: boolean;
	onFlashEnd: () => void;
}) {
	const { t } = useTranslation(["common"]);
	const author = message.author;
	const { ownUserId, messagesById, onReply, replyingToMessageId } =
		React.use(MessagesContext);
	const { rest, replyToMessageId } = Replies.split(message.contents ?? "");
	const { text, sticker, customStickerId } = Stickers.split(rest);
	const repliedMessage =
		replyToMessageId !== null ? messagesById.get(replyToMessageId) : undefined;
	const isOwn = ownUserId !== null && message.authorUserId === ownUserId;
	const highlighted =
		ownUserId !== null &&
		!isOwn &&
		((message.contents !== null &&
			Mentions.mentionsUser(message.contents, ownUserId)) ||
			repliedMessage?.authorUserId === ownUserId);
	const canReply = onReply !== null && !message.pending;

	return (
		<div
			className={clsx(styles.message, styles.messageHoverable, {
				[styles.messageMentionsYou]: highlighted,
				[styles.messageFailed]: message.failed,
				[styles.messageReplyTarget]:
					!message.pending && message.id === replyingToMessageId,
				[styles.messageFlash]: flashing,
			})}
			tabIndex={-1}
			onAnimationEnd={(event) => {
				if (event.target === event.currentTarget) onFlashEnd();
			}}
		>
			{replyToMessageId !== null ? (
				<ReplyReference message={repliedMessage} />
			) : null}
			{continuation ? (
				<div className={styles.continuationGutter} />
			) : author ? (
				<div
					className={clsx(styles.avatarWrapper, {
						[styles.avatarWrapperStaff]: label,
					})}
				>
					<AuthorAvatar author={author} />
					{label ? <span className={styles.avatarBadge}>{label}</span> : null}
				</div>
			) : null}
			<div className={styles.messageBody}>
				{continuation ? null : (
					<div className={styles.messageInfo}>
						{author ? (
							<UserCard
								userId={author.id}
								loadOnOpen
								className={styles.userCardTrigger}
							>
								<span
									className={clsx(styles.messageUser, "truncate")}
									style={
										author.chatNameHue
											? { "--chat-hue": author.chatNameHue }
											: undefined
									}
								>
									{author.username}
								</span>
							</UserCard>
						) : (
							<div className={clsx(styles.messageUser, "truncate")}>???</div>
						)}
						<PronounsTag author={author} />
						{!message.pending ? (
							<MessageTimestamp createdAt={message.createdAt} />
						) : null}
					</div>
				)}
				<div
					className={clsx(styles.messageContents, {
						[styles.messageContentsPending]: message.pending,
					})}
				>
					{text ? (
						<MessageContents text={text} customEmotes={message.customEmotes} />
					) : null}
					{sticker ? (
						<StickerImage
							src={chatStickerUrl(sticker.id)}
							size={STICKER_MESSAGE_SIZE}
							alt={sticker.name}
							className={styles.sticker}
							data-testid="chat-message-sticker"
						/>
					) : customStickerId !== null ? (
						<CustomSticker
							id={customStickerId}
							resolved={message.customSticker}
						/>
					) : null}
				</div>
				{text ? <LinkEmbedCards text={text} /> : null}
				{message.failed && onRetry ? (
					<SendouButton
						variant="minimal-destructive"
						size="miniscule"
						icon={<RotateCw />}
						onClick={() => onRetry(message.publicId)}
						className={styles.retryButton}
					>
						{t("common:chat.retrySend")}
					</SendouButton>
				) : null}
			</div>
			{canReply ? (
				<SendouButton
					variant="minimal"
					size="miniscule"
					shape="square"
					icon={<Reply />}
					aria-label={t("common:chat.reply.action")}
					onClick={() => onReply(message)}
					className={styles.replyButton}
				/>
			) : null}
		</div>
	);
}

function ReplyReference({
	message,
}: {
	message: ClientChatMessage | undefined;
}) {
	const { t } = useTranslation(["common", "weapons", "game-misc"]);
	const { usersById, onJumpToMessage } = React.use(MessagesContext);

	if (!message) {
		return (
			<div className={styles.replyReference}>
				<span className={styles.replyReferenceGutter} />
				<span className={clsx(styles.replyReferenceText, "truncate")}>
					{t("common:chat.reply.unavailable")}
				</span>
			</div>
		);
	}

	const { text, sticker, customStickerId } = Stickers.split(
		Replies.split(message.contents ?? "").rest,
	);
	const customEmoteSnippet = (id: number) => {
		const customEmote = message.customEmotes?.find((emote) => emote.id === id);

		return customEmote && !customEmote.removed
			? `:${customEmote.name}:`
			: t("common:chat.emote.removed");
	};
	const snippet = Mentions.split(text)
		.map((part) =>
			part.type === "mention"
				? `@${usersById.get(part.userId)?.username ?? t("common:chat.mention.unknownUser")}`
				: Emojis.split(part.text)
						.flatMap((emojiPart) =>
							emojiPart.type === "emoji"
								? emojiPart.emoji
								: Emotes.split(emojiPart.text).map((emotePart) =>
										emotePart.type === "emote"
											? `:${siteEmoteShortcode(emotePart.emote, t)}:`
											: emotePart.type === "customEmote"
												? customEmoteSnippet(emotePart.id)
												: emotePart.text,
									),
						)
						.join(""),
		)
		.join("");
	const customStickerSnippet = () => {
		if (customStickerId === null) return null;

		return message.customSticker && !message.customSticker.removed
			? message.customSticker.name
			: t("common:chat.sticker.removed");
	};

	return (
		<button
			type="button"
			className={clsx(styles.replyReference, styles.replyReferenceButton)}
			onClick={() => onJumpToMessage(message.id)}
		>
			<span className={styles.replyReferenceGutter} />
			<span className={styles.replyReferenceContent}>
				{message.author ? <Avatar user={message.author} size="xxxs" /> : null}
				<span className={styles.replyReferenceAuthor}>
					@{message.author?.username ?? "???"}
				</span>
				<span className={clsx(styles.replyReferenceText, "truncate")}>
					{snippet || sticker?.name || customStickerSnippet()}
				</span>
			</span>
		</button>
	);
}

/** A custom sticker, resolved by the server, or from the sender's own stickers while their send is pending. */
function CustomSticker({
	id,
	resolved,
}: {
	id: number;
	resolved: MessageCustomImage | undefined;
}) {
	const { t } = useTranslation(["common"]);
	const ownStickers = useOwnCustomImages().stickers;
	const isStaff = useHasRole("STAFF");

	const ownSticker = ownStickers?.find((own) => own.id === id);
	const sticker =
		resolved ?? (ownSticker ? { ...ownSticker, removed: false } : undefined);

	if (!sticker || sticker.removed) {
		return (
			<div className={styles.stickerRemoved} data-testid="chat-message-sticker">
				{t("common:chat.sticker.removed")}
			</div>
		);
	}

	const image = (
		<StickerImage
			src={customChatImageUrl(sticker.fileName)}
			size={STICKER_MESSAGE_SIZE}
			alt={sticker.name}
			className={isStaff ? undefined : styles.sticker}
			data-testid="chat-message-sticker"
		/>
	);

	if (!isStaff) return image;

	return (
		<button
			type="button"
			className={clsx(styles.sticker, styles.stickerCopyButton)}
			onClick={() => copyCustomImageId(id, "Sticker")}
			aria-label={`Copy sticker id ${id}`}
		>
			{image}
		</button>
	);
}

function AuthorAvatar({ author }: { author: ChatMessageAuthor }) {
	const { noteSentimentByUserId } = React.use(MessagesContext);
	const cardData = useLoadedUserCardData(author.id);
	// a loaded card follows note edits, the room list's sentiment only its next refetch
	const sentiment = cardData
		? cardData.privateNote?.sentiment
		: noteSentimentByUserId[author.id];

	return (
		<UserCard userId={author.id} loadOnOpen>
			<NoteAvatar sentiment={sentiment} size="xs">
				<Avatar user={author} size="xs" alt={author.username} />
			</NoteAvatar>
		</UserCard>
	);
}

function PronounsTag({ author }: { author: ChatMessageAuthor | null }) {
	if (!author?.pronouns) return null;

	return (
		<span className={styles.pronounsTag}>
			{author.pronouns.subject}/{author.pronouns.object}
		</span>
	);
}

export function SystemMessage({
	message,
	text,
}: {
	message: ClientChatMessage;
	text: string;
}) {
	return (
		<div className={styles.message}>
			<div>
				<div className="stack horizontal sm">
					<MessageTimestamp createdAt={message.createdAt} />
				</div>
				<div
					className={clsx(
						styles.messageContents,
						"text-xs text-lighter font-semi-bold",
					)}
				>
					{text}
				</div>
			</div>
		</div>
	);
}

type ResolvedCustomEmotes = ClientChatMessage["customEmotes"];

function MessageContents({
	text,
	customEmotes,
}: {
	text: string;
	customEmotes: ResolvedCustomEmotes;
}) {
	return Mentions.split(text).map((part, i) =>
		part.type === "mention" ? (
			<Mention key={i} userId={part.userId} />
		) : (
			<TextWithEmojis key={i} text={part.text} customEmotes={customEmotes} />
		),
	);
}

function TextWithEmojis({
	text,
	customEmotes,
}: {
	text: string;
	customEmotes: ResolvedCustomEmotes;
}) {
	return Emojis.split(text).map((part, i) =>
		part.type === "emoji" ? (
			<span key={i} className={styles.emoji}>
				{part.emoji}
			</span>
		) : (
			<TextWithEmotes key={i} text={part.text} customEmotes={customEmotes} />
		),
	);
}

function TextWithEmotes({
	text,
	customEmotes,
}: {
	text: string;
	customEmotes: ResolvedCustomEmotes;
}) {
	return Emotes.split(text).map((part, i) =>
		part.type === "emote" ? (
			<SiteEmote key={i} emote={part.emote} />
		) : part.type === "customEmote" ? (
			<CustomEmote
				key={i}
				id={part.id}
				resolved={customEmotes?.find((emote) => emote.id === part.id)}
			/>
		) : (
			<TextWithLinks key={i} text={part.text} />
		),
	);
}

/** A custom emote, resolved by the server, or from the sender's own emotes while their send is pending. */
function CustomEmote({
	id,
	resolved,
}: {
	id: number;
	resolved: MessageCustomImage | undefined;
}) {
	const { t } = useTranslation(["common"]);
	const ownEmotes = useOwnCustomImages().emotes;
	const isStaff = useHasRole("STAFF");

	const ownEmote = ownEmotes?.find((own) => own.id === id);
	const emote =
		resolved ?? (ownEmote ? { ...ownEmote, removed: false } : undefined);

	if (!emote || emote.removed) {
		return (
			<span className={styles.emoteRemoved}>
				{t("common:chat.emote.removed")}
			</span>
		);
	}

	const image = (
		<img
			src={customChatImageUrl(emote.fileName)}
			alt={`:${emote.name}:`}
			title={`:${emote.name}:`}
			className={styles.emote}
			draggable="false"
		/>
	);

	if (!isStaff) return image;

	return (
		<button
			type="button"
			className={styles.emoteCopyButton}
			onClick={() => copyCustomImageId(id, "Emote")}
			aria-label={`Copy emote id ${id}`}
		>
			{image}
		</button>
	);
}

// staff look a custom sticker or emote up by its id on the admin page to remove it
async function copyCustomImageId(id: number, kind: "Sticker" | "Emote") {
	try {
		await navigator.clipboard.writeText(String(id));
		toastQueue.add(
			{ message: `${kind} id ${id} copied`, variant: "success" },
			{ timeout: 3000 },
		);
	} catch {}
}

function SiteEmote({ emote }: { emote: Emotes.SiteEmote }) {
	const { t } = useTranslation(["common", "weapons", "game-misc"]);

	return (
		<img
			src={Emotes.imageUrl(emote)}
			alt={`:${siteEmoteShortcode(emote, t)}:`}
			title={siteEmoteName(emote, t)}
			className={styles.emote}
			draggable="false"
		/>
	);
}

export function Mention({ userId }: { userId: number }) {
	const { t } = useTranslation(["common"]);
	const { usersById, ownUserId } = React.use(MessagesContext);

	return (
		<UserCard userId={userId} loadOnOpen className={styles.userCardTrigger}>
			<span
				className={clsx(styles.mention, {
					[styles.mentionSelf]: userId === ownUserId,
				})}
			>
				@
				{usersById.get(userId)?.username ??
					t("common:chat.mention.unknownUser")}
			</span>
		</UserCard>
	);
}

function TextWithLinks({ text }: { text: string }) {
	const links = MessageLinks.find(text, Config.siteDomain);

	if (links.length === 0) return <>{text}</>;

	const parts: React.ReactNode[] = [];
	let lastIndex = 0;

	for (const [i, link] of links.entries()) {
		if (link.index > lastIndex) {
			parts.push(text.slice(lastIndex, link.index));
		}
		const linkEnd = link.index + link.url.length;
		const nextLinkIndex = links[i + 1]?.index ?? text.length;
		// punctuation right after a pill would otherwise wrap to a line of its own
		const gluedLength =
			link.type === "site"
				? text.slice(linkEnd, nextLinkIndex).search(/\s|$/)
				: 0;
		lastIndex = linkEnd + gluedLength;

		parts.push(
			gluedLength > 0 ? (
				<span key={i} className="whitespace-nowrap">
					<MessageLink link={link} />
					{text.slice(linkEnd, lastIndex)}
				</span>
			) : (
				<MessageLink key={i} link={link} />
			),
		);
	}

	if (lastIndex < text.length) {
		parts.push(text.slice(lastIndex));
	}

	return <>{parts}</>;
}

function MessageLink({ link }: { link: MessageLinks.MessageLink }) {
	switch (link.type) {
		case "splatnetRoom":
			return (
				<span className={styles.roomLinkBlock}>
					<QRCodeSVG
						value={link.url}
						size={120}
						className={styles.roomQrCode}
					/>
					<ExternalLink url={link.url} />
				</span>
			);
		case "site":
			return <SiteLinkPill url={link.url} path={link.path} />;
		case "external":
			return <ExternalLink url={link.url} />;
	}
}

function ExternalLink({ url }: { url: string }) {
	return (
		<a
			href={url}
			target="_blank"
			rel="noopener noreferrer nofollow ugc"
			className={styles.link}
		>
			{url}
		</a>
	);
}

function SiteLinkPill({ url, path }: { url: string; path: string }) {
	const { t } = useTranslation(["common"]);
	const page = MessageLinks.sitePage(path);

	return (
		<PagePill to={path} navItem={page.navItem} title={url}>
			{page.labelKey ? (
				<span className={styles.sitePillLabel}>{t(page.labelKey as any)}</span>
			) : null}
			{page.rest || !page.labelKey ? (
				<span
					className={clsx(styles.sitePillPath, {
						[styles.sitePillPathAfterLabel]: page.labelKey,
					})}
				>
					{page.rest || new URL(url).host}
				</span>
			) : null}
		</PagePill>
	);
}

function MessageTimestamp({ createdAt }: { createdAt: number }) {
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
	const date = databaseTimestampToDate(createdAt);
	const moreThanDayAgo = sub(new Date(), { days: 1 }) > date;

	return (
		<time className={styles.messageTime}>
			{moreThanDayAgo
				? dateTimeFormatter.format(date)
				: timeFormatter.format(date)}
		</time>
	);
}
