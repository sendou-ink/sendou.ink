// twin-of: Composer.tsx@f7a5a9a7a3aa
import * as R from "remeda";
import {
	createMemo,
	createSignal,
	createUniqueId,
	flush,
	useContext,
} from "solid-js";
import * as v from "valibot";
import { Reply, SendHorizontal, X } from "~/components/icons/lucide";
import { useEventsReadyState } from "~/features/events/events-hooks";
import { useCooldown } from "~/hooks/useCooldown";
import { useDebounce } from "~/hooks/useDebounce";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { shortNanoid } from "~/utils/id";
import type { CommonUser } from "~/utils/kysely.server";
import { Avatar } from "../../../components/Avatar";
import { SendouButton } from "../../../components/elements/Button";
import { MESSAGE_MAX_LENGTH } from "../chat-constants";
import { sendChatMessageSchema } from "../chat-schemas";
import type { ClientChatMessage } from "../chat-types";
import * as Cooldowns from "../core/Cooldowns";
import * as Mentions from "../core/Mentions";
import * as Replies from "../core/Replies";
import * as Stickers from "../core/Stickers";
import type { ChatProps } from "./Chat";
import styles from "./Composer.module.css";
import {
	type ComposerSuggestion,
	ComposerSuggestions,
	composerSuggestionId,
} from "./ComposerSuggestions";
import { MessagesContext } from "./MessagesContext";
import { StickerImage } from "./StickerImage";

const CONNECTION_STATUS_GRACE_MS = 1_500;
const CHARACTER_COUNT_SHOWN_FROM = MESSAGE_MAX_LENGTH - 40;
const STICKER_PREVIEW_SIZE = 32;
const STICKER_SUGGESTION_SIZE = 24;

export function Composer(props: {
	onSend: ChatProps["onSend"];
	mentionCandidates: CommonUser[];
	replyTo: ClientChatMessage | null;
	onCancelReply: () => void;
	/** Receives the message input, e.g. for focusing it from a reply action. */
	inputRef: (el: HTMLInputElement) => void;
}) {
	const { t } = useTranslation(["common", "forms"]);
	const messagesContext = useContext(MessagesContext);
	const readyState = useEventsReadyState();
	const [contents, setContents] = createSignal("");
	const [caret, setCaret] = createSignal(0);
	const [isFocused, setIsFocused] = createSignal(false);
	const [activeSuggestionIndex, setActiveSuggestionIndex] = createSignal(0);
	const [dismissedQueryStart, setDismissedQueryStart] = createSignal<
		number | null
	>(null);
	const [pickedMentions, setPickedMentions] = createSignal<
		Mentions.PickedMention[]
	>([]);
	const [sticker, setSticker] = createSignal<Stickers.ChatSticker | null>(null);
	let input: HTMLInputElement | undefined;
	let composerRow: HTMLDivElement | undefined;
	const suggestionsId = createUniqueId();
	const [connectionStatusShown, setConnectionStatusShown] = createSignal(false);
	useDebounce(
		() => setConnectionStatusShown(readyState() !== "CONNECTED"),
		CONNECTION_STATUS_GRACE_MS,
		() => readyState(),
	);

	const sendingDisabled = () => readyState() !== "CONNECTED";
	const showConnectionStatus = () =>
		sendingDisabled() && connectionStatusShown();
	const isEmpty = () => contents().trim().length === 0 && !sticker();

	const activeQuery = createMemo(() =>
		isFocused() ? composerQuery(contents(), caret()) : null,
	);
	const suggestions = createMemo((): Suggestion[] => {
		const query = activeQuery();
		return query && query.start !== dismissedQueryStart()
			? suggestionsFor(query, props.mentionCandidates)
			: [];
	});
	const suggestionsOpen = () => suggestions().length > 0;
	const activeSuggestion = () =>
		suggestions()[Math.min(activeSuggestionIndex(), suggestions().length - 1)];

	const encodedText = createMemo(() =>
		Mentions.encode(contents(), props.mentionCandidates, pickedMentions()),
	);
	const mentionOnCooldown = createMemo(() =>
		R.firstBy(
			Mentions.mentionedUserIds(encodedText()).flatMap((userId) => {
				const until = Cooldowns.until(Cooldowns.mentionKey(userId));
				return until === null ? [] : [{ userId, until }];
			}),
			[(cooldown) => cooldown.until, "desc"],
		),
	);
	const mentionCooldownSecondsLeft = useCooldown(
		() => mentionOnCooldown()?.until ?? null,
	);
	const stickerCooldownSecondsLeft = useCooldown(() =>
		sticker() ? Cooldowns.until(Cooldowns.STICKER_COOLDOWN_KEY) : null,
	);
	const mentionOnCooldownShown = () =>
		mentionOnCooldown() !== undefined && mentionCooldownSecondsLeft() > 0;
	const stickerOnCooldownShown = () =>
		sticker() !== null && stickerCooldownSecondsLeft() > 0;
	const onCooldown = () => mentionOnCooldownShown() || stickerOnCooldownShown();

	const status = () => {
		if (showConnectionStatus()) {
			return t(
				readyState() === "CONNECTING"
					? "common:chat.connecting"
					: "common:chat.disconnected",
			);
		}
		if (mentionOnCooldownShown()) {
			return t("common:chat.status.mentionCooldown", {
				username: props.mentionCandidates.find(
					(user) => user.id === mentionOnCooldown()?.userId,
				)?.username,
				seconds: mentionCooldownSecondsLeft(),
			});
		}
		if (stickerOnCooldownShown()) {
			return t("common:chat.status.stickerCooldown", {
				seconds: stickerCooldownSecondsLeft(),
			});
		}
		if (contents().length >= CHARACTER_COUNT_SHOWN_FROM) {
			return t("common:chat.status.characterCount", {
				used: contents().length,
				max: MESSAGE_MAX_LENGTH,
			});
		}

		return null;
	};

	const syncCaret = (target: HTMLInputElement) =>
		setCaret(target.selectionStart ?? target.value.length);

	const replaceQuery = (
		query: { start: number },
		replacement: string,
		onReplaced?: (next: string) => void,
	) => {
		if (!input) return;

		const before = `${contents().slice(0, query.start)}${replacement}`;
		const next = before + contents().slice(caret());
		if (next.length > MESSAGE_MAX_LENGTH) return;

		onReplaced?.(next);
		input.value = next;
		setContents(next);
		flush();
		input.setSelectionRange(before.length, before.length);
		setCaret(before.length);
	};

	const selectSuggestion = (suggestion: Suggestion) => {
		const query = activeQuery();
		if (!query) return;

		if (suggestion.kind === "sticker") {
			setSticker(suggestion.sticker);
			replaceQuery(query, "", (next) =>
				setPickedMentions(
					Mentions.shiftPicked(pickedMentions(), contents(), next),
				),
			);
			return;
		}

		const { user } = suggestion;
		replaceQuery(query, `@${user.username} `, (next) =>
			setPickedMentions([
				...Mentions.shiftPicked(pickedMentions(), contents(), next),
				{ userId: user.id, username: user.username, start: query.start },
			]),
		);
	};

	const handleKeyDown = (event: KeyboardEvent) => {
		if (!suggestionsOpen()) {
			const removesAttachment =
				event.key === "Escape" ||
				(event.key === "Backspace" && contents().length === 0);
			if (removesAttachment && (sticker() || props.replyTo)) {
				event.preventDefault();
				if (sticker()) {
					setSticker(null);
				} else {
					props.onCancelReply();
				}
			}
			return;
		}

		switch (event.key) {
			case "ArrowDown":
			case "ArrowUp": {
				event.preventDefault();
				const step = event.key === "ArrowDown" ? 1 : -1;
				const current = suggestions();
				const nextIndex =
					(current.indexOf(activeSuggestion()) + step + current.length) %
					current.length;
				setActiveSuggestionIndex(nextIndex);
				document
					.getElementById(
						composerSuggestionId(suggestionsId, current[nextIndex].key),
					)
					?.scrollIntoView({ block: "nearest" });
				break;
			}
			case "Enter":
			case "Tab": {
				event.preventDefault();
				selectSuggestion(activeSuggestion());
				break;
			}
			case "Escape": {
				event.preventDefault();
				setDismissedQueryStart(activeQuery()!.start);
				break;
			}
		}
	};

	const handleSubmit = (event: SubmitEvent) => {
		event.preventDefault();
		if (sendingDisabled() || isEmpty() || onCooldown()) return;

		const replyTo = props.replyTo;
		const currentSticker = sticker();
		const parsed = v.safeParse(sendChatMessageSchema, {
			publicId: shortNanoid(),
			contents: [
				replyTo ? Replies.token(replyTo.id) : null,
				encodedText().trim(),
				currentSticker ? Stickers.token(currentSticker.id) : null,
			]
				.filter(Boolean)
				.join(" "),
		});
		if (!parsed.success) return;

		props.onSend(parsed.output);
		Cooldowns.start(
			Mentions.mentionedUserIds(parsed.output.contents).map(
				Cooldowns.mentionKey,
			),
			Cooldowns.MENTION_COOLDOWN_MS,
		);
		if (currentSticker) {
			Cooldowns.start(
				[Cooldowns.STICKER_COOLDOWN_KEY],
				Cooldowns.STICKER_COOLDOWN_MS,
			);
		}
		if (input) input.value = "";
		setContents("");
		setPickedMentions([]);
		setSticker(null);
		props.onCancelReply();
		setDismissedQueryStart(null);
		input?.focus();
	};

	return (
		<>
			{props.replyTo ? (
				<div class={styles.composerAttachment}>
					<Reply size={18} class={styles.composerAttachmentIcon} />
					<button
						type="button"
						class={[
							styles.composerAttachmentLabel,
							"truncate",
							styles.composerAttachmentLink,
						]}
						onClick={() => {
							if (props.replyTo) {
								messagesContext.onJumpToMessage(props.replyTo.id);
							}
						}}
					>
						{t("common:chat.reply.replyingTo", {
							username: props.replyTo?.author?.username ?? "???",
						})}
					</button>
					<SendouButton
						variant="minimal-destructive"
						size="small"
						shape="square"
						icon={<X />}
						aria-label={t("common:chat.reply.cancel")}
						onClick={() => {
							props.onCancelReply();
							input?.focus();
						}}
						class={styles.composerAttachmentRemove}
					/>
				</div>
			) : null}
			{sticker() ? (
				<div class={styles.composerAttachment}>
					<StickerImage sticker={sticker()!} size={STICKER_PREVIEW_SIZE} />
					<span class={[styles.composerAttachmentLabel, "truncate"]}>
						{sticker()?.name}
					</span>
					<SendouButton
						variant="minimal-destructive"
						size="small"
						shape="square"
						icon={<X />}
						aria-label={t("common:chat.sticker.remove")}
						onClick={() => {
							setSticker(null);
							input?.focus();
						}}
						class={styles.composerAttachmentRemove}
					/>
				</div>
			) : null}
			<div
				role="status"
				class={[
					styles.composerStatus,
					{
						[styles.composerStatusWarning]:
							showConnectionStatus() && readyState() !== "CONNECTING",
					},
				]}
			>
				{status()}
			</div>
			<form class={styles.composer} onSubmit={handleSubmit}>
				<div ref={composerRow} class={styles.composerRow}>
					<input
						ref={(el) => {
							input = el;
							props.inputRef(el);
						}}
						value={contents()}
						onInput={(event) => {
							const target = event.currentTarget;
							setPickedMentions(
								Mentions.shiftPicked(
									pickedMentions(),
									contents(),
									target.value,
								),
							);
							setContents(target.value);
							syncCaret(target);
							setActiveSuggestionIndex(0);
							if (
								composerQuery(target.value, target.selectionStart ?? 0)
									?.start !== dismissedQueryStart()
							) {
								setDismissedQueryStart(null);
							}
						}}
						onSelect={(event) => syncCaret(event.currentTarget)}
						onKeyDown={handleKeyDown}
						onFocus={() => setIsFocused(true)}
						onBlur={() => setIsFocused(false)}
						placeholder={t("forms:placeholders.chatMessage")}
						maxlength={MESSAGE_MAX_LENGTH}
						disabled={sendingDisabled()}
						role="combobox"
						aria-autocomplete="list"
						aria-expanded={suggestionsOpen() ? "true" : "false"}
						aria-controls={suggestionsId}
						aria-activedescendant={
							suggestionsOpen()
								? composerSuggestionId(suggestionsId, activeSuggestion().key)
								: undefined
						}
					/>
					<ComposerSuggestions
						id={suggestionsId}
						anchorRef={() => composerRow}
						suggestions={suggestions()}
						activeKey={suggestionsOpen() ? activeSuggestion().key : null}
						onSelect={selectSuggestion}
						aria-label={t(
							activeQuery()?.kind === "sticker"
								? "common:chat.sticker.suggestions"
								: "common:chat.mention.suggestions",
						)}
					/>
					<SendouButton
						type="submit"
						class={styles.sendButton}
						shape="square"
						isDisabled={sendingDisabled() || isEmpty() || onCooldown()}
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
		| { kind: "sticker"; sticker: Stickers.ChatSticker }
	);

function composerQuery(text: string, caret: number) {
	const mentionQuery = Mentions.activeQuery(text, caret);
	if (mentionQuery) return { kind: "mention" as const, ...mentionQuery };

	const stickerQuery = Stickers.activeQuery(text, caret);
	if (stickerQuery) return { kind: "sticker" as const, ...stickerQuery };

	return null;
}

function suggestionsFor(
	query: NonNullable<ReturnType<typeof composerQuery>>,
	mentionCandidates: CommonUser[],
): Suggestion[] {
	if (query.kind === "sticker") {
		return Stickers.suggestions(query.query).map((sticker) => ({
			kind: "sticker",
			key: `sticker-${sticker.id}`,
			label: sticker.name,
			image: <StickerImage sticker={sticker} size={STICKER_SUGGESTION_SIZE} />,
			sticker,
		}));
	}

	return Mentions.suggestions(mentionCandidates, query.query).map((user) => ({
		kind: "mention",
		key: `user-${user.id}`,
		label: user.username,
		image: <Avatar user={user} size="xxxs" />,
		user,
	}));
}
