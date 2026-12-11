// twin-of: Message.tsx@757b157431de
import type { JSX } from "@solidjs/web";
import { sub } from "date-fns";
import { createMemo, Match, Show, Switch, useContext } from "solid-js";
import { toastQueue } from "~/components/elements/Toast";
import { Reply as ReplyIcon, RotateCw } from "~/components/icons/lucide";
import { NoteAvatar } from "~/components/NoteAvatar";
import { PagePill } from "~/components/PagePill";
import { QRCodeSVG } from "~/components/QRCodeSVG.solid";
import { Config } from "~/config";
import {
	UserCard,
	useLoadedUserCardData,
} from "~/features/user-card/components/UserCard";
import { useTranslation } from "~/modules/i18n/useTranslation";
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
			) : (
				<Show when={author()}>
					{(messageAuthor) => (
						<div
							class={[
								styles.avatarWrapper,
								{ [styles.avatarWrapperStaff]: Boolean(props.label) },
							]}
						>
							<AuthorAvatar author={messageAuthor()} />
							{props.label ? (
								<span class={styles.avatarBadge}>{props.label}</span>
							) : null}
						</div>
					)}
				</Show>
			)}
			<div class={styles.messageBody}>
				{props.continuation ? null : (
					<div class={styles.messageInfo}>
						<Show
							when={author()}
							fallback={<div class={[styles.messageUser, "truncate"]}>???</div>}
						>
							{(messageAuthor) => (
								<UserCard
									userId={messageAuthor().id}
									loadOnOpen
									class={styles.userCardTrigger}
								>
									<span
										class={[styles.messageUser, "truncate"]}
										style={
											messageAuthor().chatNameHue
												? { "--chat-hue": String(messageAuthor().chatNameHue) }
												: undefined
										}
									>
										{messageAuthor().username}
									</span>
								</UserCard>
							)}
						</Show>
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
						<MessageContents
							text={stickerSplit().text}
							customEmotes={props.message.customEmotes}
						/>
					) : null}
					<Show
						when={stickerSplit().sticker}
						fallback={
							stickerSplit().customStickerId !== null ? (
								<CustomSticker
									id={stickerSplit().customStickerId!}
									resolved={props.message.customSticker}
								/>
							) : null
						}
					>
						{(sticker) => (
							<StickerImage
								src={chatStickerUrl(sticker().id)}
								size={STICKER_MESSAGE_SIZE}
								alt={sticker().name}
								class={styles.sticker}
								data-testid="chat-message-sticker"
							/>
						)}
					</Show>
				</div>
				{stickerSplit().text ? (
					<LinkEmbedCards text={stickerSplit().text} />
				) : null}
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
	const { t } = useTranslation(["common", "weapons", "game-misc"]);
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
				const customEmoteSnippet = (id: number) => {
					const customEmote = message().customEmotes?.find(
						(emote) => emote.id === id,
					);

					return customEmote && !customEmote.removed
						? `:${customEmote.name}:`
						: t("common:chat.emote.removed");
				};
				const snippet = () =>
					Mentions.split(split().text)
						.map((part) =>
							part.type === "mention"
								? `@${context.usersById().get(part.userId)?.username ?? t("common:chat.mention.unknownUser")}`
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
					if (split().customStickerId === null) return null;

					const customSticker = message().customSticker;
					return customSticker && !customSticker.removed
						? customSticker.name
						: t("common:chat.sticker.removed");
				};

				return (
					<button
						type="button"
						class={[styles.replyReference, styles.replyReferenceButton]}
						onClick={() => context.onJumpToMessage(message().id)}
					>
						<span class={styles.replyReferenceGutter} />
						<span class={styles.replyReferenceContent}>
							<Show when={message().author}>
								{(messageAuthor) => (
									<Avatar user={messageAuthor()} size="xxxs" />
								)}
							</Show>
							<span class={styles.replyReferenceAuthor}>
								@{message().author?.username ?? "???"}
							</span>
							<span class={[styles.replyReferenceText, "truncate"]}>
								{snippet() || split().sticker?.name || customStickerSnippet()}
							</span>
						</span>
					</button>
				);
			}}
		</Show>
	);
}

/** A custom sticker, resolved by the server, or from the sender's own stickers while their send is pending. */
function CustomSticker(props: {
	id: number;
	resolved: MessageCustomImage | undefined;
}) {
	const { t } = useTranslation(["common"]);
	const ownCustomImages = useOwnCustomImages();
	const isStaff = useHasRole("STAFF");

	const sticker = () => {
		if (props.resolved) return props.resolved;

		const ownSticker = ownCustomImages
			.stickers()
			?.find((own) => own.id === props.id);
		return ownSticker ? { ...ownSticker, removed: false } : undefined;
	};
	const shownSticker = () => {
		const current = sticker();
		return current && !current.removed ? current : undefined;
	};

	return (
		<Show
			when={shownSticker()}
			fallback={
				<div class={styles.stickerRemoved} data-testid="chat-message-sticker">
					{t("common:chat.sticker.removed")}
				</div>
			}
		>
			{(visibleSticker) => {
				const image = () => (
					<StickerImage
						src={customChatImageUrl(visibleSticker().fileName)}
						size={STICKER_MESSAGE_SIZE}
						alt={visibleSticker().name}
						class={isStaff() ? undefined : styles.sticker}
						data-testid="chat-message-sticker"
					/>
				);

				return (
					<>
						{isStaff() ? (
							<button
								type="button"
								class={[styles.sticker, styles.stickerCopyButton]}
								onClick={() => copyCustomImageId(props.id, "Sticker")}
								aria-label={`Copy sticker id ${props.id}`}
							>
								{image()}
							</button>
						) : (
							image()
						)}
					</>
				);
			}}
		</Show>
	);
}

function AuthorAvatar(props: { author: ChatMessageAuthor }) {
	const context = useContext(MessagesContext);
	const cardData = useLoadedUserCardData(() => props.author.id);
	// a loaded card follows note edits, the room list's sentiment only its next refetch
	const sentiment = () => {
		const card = cardData();
		return card
			? card.privateNote?.sentiment
			: context.noteSentimentByUserId()[props.author.id];
	};

	return (
		<UserCard userId={props.author.id} loadOnOpen>
			<NoteAvatar sentiment={sentiment()} size="xs">
				<Avatar user={props.author} size="xs" alt={props.author.username} />
			</NoteAvatar>
		</UserCard>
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

type ResolvedCustomEmotes = ClientChatMessage["customEmotes"];

function MessageContents(props: {
	text: string;
	customEmotes: ResolvedCustomEmotes;
}) {
	return (
		<>
			{Mentions.split(props.text).map((part) =>
				part.type === "mention" ? (
					<Mention userId={part.userId} />
				) : (
					<TextWithEmojis text={part.text} customEmotes={props.customEmotes} />
				),
			)}
		</>
	);
}

function TextWithEmojis(props: {
	text: string;
	customEmotes: ResolvedCustomEmotes;
}) {
	return (
		<>
			{Emojis.split(props.text).map((part) =>
				part.type === "emoji" ? (
					<span class={styles.emoji}>{part.emoji}</span>
				) : (
					<TextWithEmotes text={part.text} customEmotes={props.customEmotes} />
				),
			)}
		</>
	);
}

function TextWithEmotes(props: {
	text: string;
	customEmotes: ResolvedCustomEmotes;
}) {
	return (
		<>
			{Emotes.split(props.text).map((part) =>
				part.type === "emote" ? (
					<SiteEmote emote={part.emote} />
				) : part.type === "customEmote" ? (
					<CustomEmote
						id={part.id}
						resolved={props.customEmotes?.find((emote) => emote.id === part.id)}
					/>
				) : (
					<TextWithLinks text={part.text} />
				),
			)}
		</>
	);
}

/** A custom emote, resolved by the server, or from the sender's own emotes while their send is pending. */
function CustomEmote(props: {
	id: number;
	resolved: MessageCustomImage | undefined;
}) {
	const { t } = useTranslation(["common"]);
	const ownCustomImages = useOwnCustomImages();
	const isStaff = useHasRole("STAFF");

	const emote = () => {
		if (props.resolved) return props.resolved;

		const ownEmote = ownCustomImages
			.emotes()
			?.find((own) => own.id === props.id);
		return ownEmote ? { ...ownEmote, removed: false } : undefined;
	};
	const shownEmote = () => {
		const current = emote();
		return current && !current.removed ? current : undefined;
	};

	return (
		<Show
			when={shownEmote()}
			fallback={
				<span class={styles.emoteRemoved}>
					{t("common:chat.emote.removed")}
				</span>
			}
		>
			{(visibleEmote) => {
				const image = () => (
					<img
						src={customChatImageUrl(visibleEmote().fileName)}
						alt={`:${visibleEmote().name}:`}
						title={`:${visibleEmote().name}:`}
						class={styles.emote}
						draggable={false}
					/>
				);

				return (
					<>
						{isStaff() ? (
							<button
								type="button"
								class={styles.emoteCopyButton}
								onClick={() => copyCustomImageId(props.id, "Emote")}
								aria-label={`Copy emote id ${props.id}`}
							>
								{image()}
							</button>
						) : (
							image()
						)}
					</>
				);
			}}
		</Show>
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

function SiteEmote(props: { emote: Emotes.SiteEmote }) {
	const { t } = useTranslation(["common", "weapons", "game-misc"]);

	return (
		<img
			src={Emotes.imageUrl(props.emote)}
			alt={`:${siteEmoteShortcode(props.emote, t)}:`}
			title={siteEmoteName(props.emote, t)}
			class={styles.emote}
			draggable={false}
		/>
	);
}

export function Mention(props: { userId: number }) {
	const { t } = useTranslation(["common"]);
	const context = useContext(MessagesContext);

	return (
		<UserCard userId={props.userId} loadOnOpen class={styles.userCardTrigger}>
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
		</UserCard>
	);
}

function TextWithLinks(props: { text: string }) {
	const parts = createMemo(() => {
		const text = props.text;
		const links = MessageLinks.find(text, Config.siteDomain);
		if (links.length === 0) return [text];

		const result: JSX.Element[] = [];
		let lastIndex = 0;

		for (const [i, link] of links.entries()) {
			if (link.index > lastIndex) {
				result.push(text.slice(lastIndex, link.index));
			}
			const linkEnd = link.index + link.url.length;
			const nextLinkIndex = links[i + 1]?.index ?? text.length;
			// punctuation right after a pill would otherwise wrap to a line of its own
			const gluedLength =
				link.type === "site"
					? text.slice(linkEnd, nextLinkIndex).search(/\s|$/)
					: 0;
			lastIndex = linkEnd + gluedLength;

			result.push(
				gluedLength > 0 ? (
					<span class="whitespace-nowrap">
						<MessageLink link={link} />
						{text.slice(linkEnd, lastIndex)}
					</span>
				) : (
					<MessageLink link={link} />
				),
			);
		}

		if (lastIndex < text.length) {
			result.push(text.slice(lastIndex));
		}

		return result;
	});

	return <>{parts()}</>;
}

function MessageLink(props: { link: MessageLinks.MessageLink }) {
	const siteLink = () => (props.link.type === "site" ? props.link : null);

	return (
		<Switch>
			<Match when={props.link.type === "splatnetRoom"}>
				<span class={styles.roomLinkBlock}>
					<QRCodeSVG
						value={props.link.url}
						size={120}
						class={styles.roomQrCode}
					/>
					<ExternalLink url={props.link.url} />
				</span>
			</Match>
			<Match when={siteLink()}>
				{(link) => <SiteLinkPill url={link().url} path={link().path} />}
			</Match>
			<Match when={props.link.type === "external"}>
				<ExternalLink url={props.link.url} />
			</Match>
		</Switch>
	);
}

function ExternalLink(props: { url: string }) {
	return (
		<a
			href={props.url}
			target="_blank"
			rel="noopener noreferrer nofollow ugc"
			class={styles.link}
		>
			{props.url}
		</a>
	);
}

function SiteLinkPill(props: { url: string; path: string }) {
	const { t } = useTranslation(["common"]);
	const page = () => MessageLinks.sitePage(props.path);

	return (
		<PagePill to={props.path} navItem={page().navItem} title={props.url}>
			{page().labelKey ? (
				<span class={styles.sitePillLabel}>{t(page().labelKey as any)}</span>
			) : null}
			{page().rest || !page().labelKey ? (
				<span
					class={[
						styles.sitePillPath,
						{ [styles.sitePillPathAfterLabel]: Boolean(page().labelKey) },
					]}
				>
					{page().rest || new URL(props.url).host}
				</span>
			) : null}
		</PagePill>
	);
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
