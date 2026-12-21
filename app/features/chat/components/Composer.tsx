import clsx from "clsx";
import { Link2, Reply, SendHorizontal, X } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import * as R from "remeda";
import * as v from "valibot";
import { Config } from "~/config";
import { useEventsReadyState } from "~/features/events/events-hooks";
import { useCooldown } from "~/hooks/useCooldown";
import { useDebounce } from "~/hooks/useDebounce";
import { useHasRole } from "~/modules/permissions/hooks";
import { shortNanoid } from "~/utils/id";
import type { CommonUser } from "~/utils/kysely.server";
import { chatStickerUrl, customChatImageUrl } from "~/utils/urls";
import { Avatar } from "../../../components/Avatar";
import { SendouButton } from "../../../components/elements/Button";
import { messageMaxRawLength } from "../chat-constants";
import { useOwnCustomImages } from "../chat-hooks";
import { sendChatMessageSchemaOf } from "../chat-schemas";
import type { ClientChatMessage, CustomChatImage } from "../chat-types";
import * as Cooldowns from "../core/Cooldowns";
import * as Emojis from "../core/Emojis";
import * as Emotes from "../core/Emotes";
import * as LinkEmbeds from "../core/LinkEmbeds";
import * as Mentions from "../core/Mentions";
import * as Replies from "../core/Replies";
import * as Shortcodes from "../core/Shortcodes";
import * as Stickers from "../core/Stickers";
import { loadEmojiEntries, loadedEmojiEntries } from "../emoji-data";
import { siteEmoteEntries } from "../site-emotes";
import type { ChatProps } from "./Chat";
import styles from "./Composer.module.css";
import { ComposerInput, type ComposerInputHandle } from "./ComposerInput";
import {
	type ComposerSuggestion,
	ComposerSuggestions,
	composerSuggestionId,
} from "./ComposerSuggestions";
import { MessagesContext } from "./MessagesContext";
import { StickerImage } from "./StickerImage";

const CONNECTION_STATUS_GRACE_MS = 1_500;
const CHARACTER_COUNT_SHOWN_BEFORE_MAX = 40;
const STICKER_PREVIEW_SIZE = 32;
const STICKER_SUGGESTION_SIZE = 24;
const EMOTE_SUGGESTION_SIZE = 24;
const PHONE_KEYBOARD_QUERY = "(pointer: coarse)";
const SUGGESTIONS_LABEL = {
	mention: "common:chat.mention.suggestions",
	shortcode: "common:chat.emote.suggestions",
	sticker: "common:chat.sticker.suggestions",
} as const;

export function Composer({
	onSend,
	mentionCandidates,
	replyTo,
	onCancelReply,
	inputRef,
	maxLength,
	hideSeparator = false,
}: {
	onSend: ChatProps["onSend"];
	mentionCandidates: CommonUser[];
	replyTo: ClientChatMessage | null;
	onCancelReply: () => void;
	inputRef: React.RefObject<ComposerInputHandle | null>;
	/** Most characters a message may count, see `messageMaxLength`. */
	maxLength: number;
	hideSeparator?: boolean;
}) {
	const { t } = useTranslation(["common", "forms", "weapons", "game-misc"]);
	const { onJumpToMessage } = React.use(MessagesContext);
	const readyState = useEventsReadyState();
	const [contents, setContents] = React.useState("");
	const [caret, setCaret] = React.useState(0);
	const [isFocused, setIsFocused] = React.useState(false);
	const [activeSuggestionIndex, setActiveSuggestionIndex] = React.useState(0);
	const [dismissedQueryStart, setDismissedQueryStart] = React.useState<
		number | null
	>(null);
	const [sticker, setSticker] = React.useState<PickedSticker | null>(null);
	const isSupporter = useHasRole("SUPPORTER");
	const ownImages = useOwnCustomImages();
	const [emojiEntries, setEmojiEntries] = React.useState(loadedEmojiEntries);
	const composerRowRef = React.useRef<HTMLDivElement>(null);
	const formRef = React.useRef<HTMLFormElement>(null);
	const suggestionsId = React.useId();
	const [connectionStatusShown, setConnectionStatusShown] =
		React.useState(false);
	useDebounce(
		() => setConnectionStatusShown(readyState !== "CONNECTED"),
		CONNECTION_STATUS_GRACE_MS,
		[readyState],
	);

	const sendingDisabled = readyState !== "CONNECTED";
	const showConnectionStatus = sendingDisabled && connectionStatusShown;
	const isEmpty = contents.trim().length === 0 && !sticker;

	// own custom emotes first, then site emotes, so they keep a name a later entry shares
	const shortcodeEntries = () => [
		...(ownImages.emotes ?? []).map(Shortcodes.customEmoteEntry),
		...siteEmoteEntries(t),
		...(emojiEntries ?? []),
	];

	const activeQuery = isFocused ? composerQuery(contents, caret) : null;
	const suggestions =
		activeQuery && activeQuery.start !== dismissedQueryStart
			? suggestionsFor(
					activeQuery,
					mentionCandidates,
					() => shortcodeEntries(),
					ownImages.stickers ?? [],
				)
			: [];
	const suggestionsOpen = suggestions.length > 0;
	const activeSuggestion =
		suggestions[Math.min(activeSuggestionIndex, suggestions.length - 1)];

	// what is sent: emoji and emotes are sent as tokens much longer than the one character they count as
	const messageContents = (draft: string) =>
		[
			replyTo ? Replies.token(replyTo.id) : null,
			Emojis.encode(
				Shortcodes.encode(
					withoutBlankLineRuns(
						Mentions.encode(draft, mentionCandidates).trim(),
					),
					Shortcodes.index(shortcodeEntries()),
				),
			),
			sticker ? Stickers.token(sticker.id) : null,
		]
			.filter(Boolean)
			.join(" ");
	// the counted length reaches the max as soon as either the visible or the sent length runs out
	const usedLength = (draft: string) =>
		Math.max(
			visibleLength(draft),
			Math.ceil(
				(messageContents(draft).length * maxLength) /
					messageMaxRawLength(maxLength),
			),
		);

	const encodedText = Mentions.encode(contents, mentionCandidates);
	const length = usedLength(contents);
	const mentionOnCooldown = R.firstBy(
		Mentions.mentionedUserIds(encodedText).flatMap((userId) => {
			const until = Cooldowns.until(Cooldowns.mentionKey(userId));
			return until === null ? [] : [{ userId, until }];
		}),
		[(cooldown) => cooldown.until, "desc"],
	);
	const mentionCooldownSecondsLeft = useCooldown(
		mentionOnCooldown?.until ?? null,
	);
	const stickerCooldownSecondsLeft = useCooldown(
		sticker ? Cooldowns.until(Cooldowns.STICKER_COOLDOWN_KEY) : null,
	);
	const mentionOnCooldownShown =
		mentionOnCooldown !== undefined && mentionCooldownSecondsLeft > 0;
	const stickerOnCooldownShown =
		sticker !== null && stickerCooldownSecondsLeft > 0;
	const onCooldown = mentionOnCooldownShown || stickerOnCooldownShown;

	const status = showConnectionStatus
		? t(
				readyState === "CONNECTING"
					? "common:chat.connecting"
					: "common:chat.disconnected",
			)
		: mentionOnCooldownShown
			? t("common:chat.status.mentionCooldown", {
					username: mentionCandidates.find(
						(user) => user.id === mentionOnCooldown.userId,
					)?.username,
					seconds: mentionCooldownSecondsLeft,
				})
			: stickerOnCooldownShown
				? t("common:chat.status.stickerCooldown", {
						seconds: stickerCooldownSecondsLeft,
					})
				: length >= maxLength - CHARACTER_COUNT_SHOWN_BEFORE_MAX
					? t("common:chat.status.characterCount", {
							used: length,
							max: maxLength,
						})
					: null;

	const replaceQuery = (query: { start: number }, replacement: string) =>
		inputRef.current?.replace(query.start, caret, replacement);

	// a picked suggestion is a word of its own, so what is typed next doesn't stick to it
	const replaceQueryWithWord = (query: { start: number }, word: string) =>
		replaceQuery(query, /^\s/.test(contents.slice(caret)) ? word : `${word} `);

	// a closing `:` or a character ending a name turns what was typed into the emoji, emote or mention
	const convertTyped = (draft: string, draftCaret: number, typed: string) => {
		const input = inputRef.current;
		if (!input) return false;

		if (typed === ":") {
			const completed = Shortcodes.completed(
				draft,
				draftCaret,
				Shortcodes.index(shortcodeEntries()),
			);
			return completed
				? input.replace(
						completed.start,
						draftCaret,
						Shortcodes.draftText(completed.entry),
					)
				: false;
		}

		const mention = Mentions.completedAt(draft, draftCaret, mentionCandidates);
		return mention
			? input.replace(
					mention.start,
					draftCaret,
					`${Mentions.token(mention.userId)}${typed}`,
				)
			: false;
	};

	const handleChange = (
		draft: string,
		draftCaret: number,
		typed: string | null,
	) => {
		if (!emojiEntries && draft.includes(":")) {
			loadEmojiEntries().then(setEmojiEntries, () => {});
		}

		if (typed !== null && convertTyped(draft, draftCaret, typed)) return;

		setContents(draft);
		setCaret(draftCaret);
		setActiveSuggestionIndex(0);
		if (composerQuery(draft, draftCaret)?.start !== dismissedQueryStart) {
			setDismissedQueryStart(null);
		}
	};

	const selectSuggestion = (suggestion: Suggestion) => {
		if (!activeQuery) return;

		if (suggestion.kind === "shortcode") {
			replaceQueryWithWord(activeQuery, Shortcodes.draftText(suggestion.entry));
			return;
		}

		if (suggestion.kind === "sticker") {
			setSticker(suggestion.sticker);
			replaceQuery(activeQuery, "");
			return;
		}

		replaceQueryWithWord(activeQuery, Mentions.token(suggestion.user.id));
	};

	const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
		if (!suggestionsOpen) {
			if (
				event.key === "Enter" &&
				!event.shiftKey &&
				!isComposing(event) &&
				!matchMedia(PHONE_KEYBOARD_QUERY).matches
			) {
				event.preventDefault();
				formRef.current?.requestSubmit();
				return;
			}

			const removesAttachment =
				event.key === "Escape" ||
				(event.key === "Backspace" && contents.length === 0);
			if (removesAttachment && (sticker || replyTo)) {
				event.preventDefault();
				if (sticker) {
					setSticker(null);
				} else {
					onCancelReply();
				}
			}
			return;
		}

		switch (event.key) {
			case "ArrowDown":
			case "ArrowUp": {
				event.preventDefault();
				const step = event.key === "ArrowDown" ? 1 : -1;
				const nextIndex =
					(suggestions.indexOf(activeSuggestion) + step + suggestions.length) %
					suggestions.length;
				setActiveSuggestionIndex(nextIndex);
				document
					.getElementById(
						composerSuggestionId(suggestionsId, suggestions[nextIndex].key),
					)
					?.scrollIntoView({ block: "nearest" });
				break;
			}
			case "Enter":
			case "Tab": {
				event.preventDefault();
				selectSuggestion(activeSuggestion);
				break;
			}
			case "Escape": {
				event.preventDefault();
				setDismissedQueryStart(activeQuery!.start);
				break;
			}
		}
	};

	const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
		// a form of a mention's user card in the box (its private note) reaches here through React
		if (event.target !== event.currentTarget) return;

		event.preventDefault();
		if (sendingDisabled || isEmpty || onCooldown) return;

		const parsed = v.safeParse(sendChatMessageSchemaOf(maxLength), {
			publicId: shortNanoid(),
			contents: messageContents(contents),
		});
		if (!parsed.success) return;

		onSend(parsed.output);
		Cooldowns.start(
			Mentions.mentionedUserIds(parsed.output.contents).map(
				Cooldowns.mentionKey,
			),
			Cooldowns.MENTION_COOLDOWN_MS,
		);
		if (sticker) {
			Cooldowns.start(
				[Cooldowns.STICKER_COOLDOWN_KEY],
				Cooldowns.STICKER_COOLDOWN_MS,
			);
		}
		inputRef.current?.clear();
		setSticker(null);
		onCancelReply();
		setDismissedQueryStart(null);
		inputRef.current?.focus();
	};

	return (
		<>
			{replyTo ? (
				<div className={styles.composerAttachment}>
					<Reply size={18} className={styles.composerAttachmentIcon} />
					<button
						type="button"
						className={clsx(
							styles.composerAttachmentLabel,
							"truncate",
							styles.composerAttachmentLink,
						)}
						onClick={() => onJumpToMessage(replyTo.id)}
					>
						{t("common:chat.reply.replyingTo", {
							username: replyTo.author?.username ?? "???",
						})}
					</button>
					<SendouButton
						variant="minimal-destructive"
						size="small"
						shape="square"
						icon={<X />}
						aria-label={t("common:chat.reply.cancel")}
						onClick={() => {
							onCancelReply();
							inputRef.current?.focus();
						}}
						className={styles.composerAttachmentRemove}
					/>
				</div>
			) : null}
			{sticker ? (
				<div className={styles.composerAttachment}>
					<StickerImage src={sticker.src} size={STICKER_PREVIEW_SIZE} />
					<span className={clsx(styles.composerAttachmentLabel, "truncate")}>
						{sticker.name}
					</span>
					<SendouButton
						variant="minimal-destructive"
						size="small"
						shape="square"
						icon={<X />}
						aria-label={t("common:chat.sticker.remove")}
						onClick={() => {
							setSticker(null);
							inputRef.current?.focus();
						}}
						className={styles.composerAttachmentRemove}
					/>
				</div>
			) : null}
			{LinkEmbeds.countForText(contents, Config.siteDomain) >
			LinkEmbeds.MAX_EMBEDS_PER_MESSAGE ? (
				<div
					className={styles.composerAttachment}
					data-testid="chat-embed-limit-notice"
				>
					<Link2 size={18} className={styles.composerAttachmentIcon} />
					<span className={clsx(styles.composerAttachmentLabel, "truncate")}>
						{t("common:chat.embed.limitNotice", {
							max: LinkEmbeds.MAX_EMBEDS_PER_MESSAGE,
						})}
					</span>
				</div>
			) : null}
			<div
				role="status"
				className={clsx(styles.composerStatus, {
					[styles.composerStatusWarning]:
						showConnectionStatus && readyState !== "CONNECTING",
				})}
			>
				{status}
			</div>
			<form
				ref={formRef}
				className={clsx(styles.composer, {
					[styles.composerNoSeparator]: hideSeparator,
				})}
				onSubmit={handleSubmit}
			>
				<div ref={composerRowRef} className={styles.composerRow}>
					<ComposerInput
						ref={inputRef}
						customEmotes={ownImages.emotes ?? []}
						onChange={handleChange}
						onCaretChange={setCaret}
						isAllowed={(draft) => usedLength(draft) <= maxLength}
						transformPasted={(text) =>
							Shortcodes.encode(
								Mentions.encode(text, mentionCandidates),
								Shortcodes.index(shortcodeEntries()),
							)
						}
						onKeyDown={handleKeyDown}
						onFocus={() => {
							setIsFocused(true);
							if (isSupporter) ownImages.load();
						}}
						onBlur={() => setIsFocused(false)}
						disabled={sendingDisabled}
						label={t("common:chat.message")}
						placeholder={t("forms:placeholders.chatMessage")}
						aria-expanded={suggestionsOpen}
						aria-controls={suggestionsId}
						aria-activedescendant={
							suggestionsOpen
								? composerSuggestionId(suggestionsId, activeSuggestion.key)
								: undefined
						}
					/>
					<ComposerSuggestions
						id={suggestionsId}
						anchorRef={composerRowRef}
						suggestions={suggestions}
						activeKey={suggestionsOpen ? activeSuggestion.key : null}
						onSelect={selectSuggestion}
						aria-label={t(SUGGESTIONS_LABEL[activeQuery?.kind ?? "mention"])}
					/>
					<SendouButton
						type="submit"
						className={styles.sendButton}
						shape="square"
						isDisabled={sendingDisabled || isEmpty || onCooldown}
						aria-label={t("common:chat.send")}
						icon={<SendHorizontal size={18} />}
						data-testid="chat-submit-button"
					/>
				</div>
			</form>
		</>
	);
}

type Suggestion = ComposerSuggestion &
	(
		| { kind: "mention"; user: CommonUser }
		| { kind: "shortcode"; entry: Shortcodes.Entry }
		| { kind: "sticker"; sticker: PickedSticker }
	);

/** A sticker picked for the message: built in (slug id) or one of the sender's custom stickers (number id). */
interface PickedSticker {
	id: string | number;
	name: string;
	src: string;
}

function composerQuery(text: string, caret: number) {
	const mentionQuery = Mentions.activeQuery(text, caret);
	if (mentionQuery) return { kind: "mention" as const, ...mentionQuery };

	// before stickers, so the + of :+1: isn't taken for a sticker query
	const shortcodeQuery = Shortcodes.activeQuery(text, caret);
	if (shortcodeQuery) return { kind: "shortcode" as const, ...shortcodeQuery };

	const stickerQuery = Stickers.activeQuery(text, caret);
	if (stickerQuery) return { kind: "sticker" as const, ...stickerQuery };

	return null;
}

function suggestionsFor(
	query: NonNullable<ReturnType<typeof composerQuery>>,
	mentionCandidates: CommonUser[],
	shortcodeEntries: () => Shortcodes.Entry[],
	ownStickers: CustomChatImage[],
): Suggestion[] {
	if (query.kind === "shortcode") {
		return Shortcodes.suggestions(shortcodeEntries(), query.query).map(
			(entry) => ({
				kind: "shortcode",
				key: shortcodeSuggestionKey(entry),
				label: `:${Shortcodes.shortcodeFor(entry, query.query)}:`,
				image:
					entry.kind === "emoji" ? (
						<span className={styles.emojiSuggestionGlyph} aria-hidden>
							{entry.emoji}
						</span>
					) : (
						<img
							src={
								entry.kind === "emote"
									? Emotes.imageUrl(entry.emote)
									: customChatImageUrl(entry.emote.fileName)
							}
							alt=""
							width={EMOTE_SUGGESTION_SIZE}
							height={EMOTE_SUGGESTION_SIZE}
							className={styles.emoteSuggestionImage}
						/>
					),
				entry,
			}),
		);
	}

	if (query.kind === "sticker") {
		return Stickers.suggestions(query.query, ownStickers).map((suggestion) => {
			const sticker: PickedSticker = {
				id: suggestion.sticker.id,
				name: suggestion.sticker.name,
				src:
					suggestion.type === "custom"
						? customChatImageUrl(suggestion.sticker.fileName)
						: chatStickerUrl(suggestion.sticker.id),
			};

			return {
				kind: "sticker",
				key: `sticker-${sticker.id}`,
				label: sticker.name,
				image: (
					<StickerImage src={sticker.src} size={STICKER_SUGGESTION_SIZE} />
				),
				sticker,
			};
		});
	}

	return Mentions.suggestions(mentionCandidates, query.query).map((user) => ({
		kind: "mention",
		key: `user-${user.id}`,
		label: user.username,
		image: <Avatar user={user} size="xxxs" />,
		user,
	}));
}

function shortcodeSuggestionKey(entry: Shortcodes.Entry) {
	switch (entry.kind) {
		case "emoji":
			return `emoji-${entry.emoji}`;
		case "emote":
			return `emote-${Emotes.emoteId(entry.emote)}`;
		case "customEmote":
			return `custom-emote-${entry.emote.id}`;
	}
}

function isComposing(event: React.KeyboardEvent) {
	// Safari reports the Enter that confirms an IME composition as keyCode 229 after compositionend
	return event.nativeEvent.isComposing || event.keyCode === 229;
}

/** The length the server holds a message to: a mention, emote or emoji counts as one character. */
function visibleLength(draft: string) {
	return Mentions.visibleLength(
		Emotes.collapseTokens(Emojis.collapseTokens(Emojis.encode(draft))),
	);
}

function withoutBlankLineRuns(text: string) {
	return text.replace(/\n{3,}/g, "\n\n");
}
