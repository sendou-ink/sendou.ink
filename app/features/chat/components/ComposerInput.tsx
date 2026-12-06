import clsx from "clsx";
import * as React from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useLatestRef } from "~/hooks/useLatestRef";
import { customChatImageUrl } from "~/utils/urls";
import type { CustomChatImage } from "../chat-types";
import {
	attachComposerEditor,
	type ComposerEditor,
	type ComposerEditorCallbacks,
} from "../composer-editor";
import * as Emotes from "../core/Emotes";
import * as Mentions from "../core/Mentions";
import { siteEmoteName, siteEmoteShortcode } from "../site-emotes";
import styles from "./ComposerInput.module.css";
import { Mention } from "./Message";
import { MessagesContext } from "./MessagesContext";

export interface ComposerInputHandle {
	focus: () => void;
	/** Replaces the draft between two offsets with draft text (tokens drawn as mentions and emotes), the caret after it. `false` when the result isn't allowed. */
	replace: (start: number, end: number, text: string) => boolean;
	clear: () => void;
}

/**
 * The chat box: a contenteditable showing mentions and emotes the way a sent message does. Its draft is
 * the message text with mentions and emotes as their tokens, emojis as glyphs.
 */
export function ComposerInput({
	ref,
	customEmotes,
	onChange,
	onCaretChange,
	isAllowed,
	transformPasted,
	onKeyDown,
	onFocus,
	onBlur,
	disabled,
	label,
	placeholder,
	"aria-expanded": ariaExpanded,
	"aria-controls": ariaControls,
	"aria-activedescendant": ariaActiveDescendant,
}: {
	ref: React.Ref<ComposerInputHandle>;
	/** The sender's own custom emotes, the only ones the box can hold. */
	customEmotes: CustomChatImage[];
	onChange: ComposerEditorCallbacks["onChange"];
	onCaretChange: (caret: number) => void;
	isAllowed: (draft: string) => boolean;
	transformPasted: (text: string) => string;
	onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void;
	onFocus: () => void;
	onBlur: () => void;
	disabled: boolean;
	label: string;
	placeholder: string;
	"aria-expanded": boolean;
	"aria-controls": string;
	"aria-activedescendant": string | undefined;
}) {
	const { t } = useTranslation(["common", "weapons", "game-misc"]);
	const { usersById } = React.use(MessagesContext);
	const rootRef = React.useRef<HTMLDivElement>(null);
	const editorRef = React.useRef<ComposerEditor>(null);
	const [atoms, setAtoms] = React.useState<HTMLElement[]>([]);
	const [isEmpty, setIsEmpty] = React.useState(true);

	const callbacksRef = useLatestRef<ComposerEditorCallbacks>({
		onChange: (draft, caret, typed) => {
			setIsEmpty(draft === "");
			onChange(draft, caret, typed);
		},
		onCaretChange,
		onAtomsChange: (next) =>
			setAtoms((current) =>
				current.length === next.length &&
				current.every((atom, i) => atom === next[i])
					? current
					: next,
			),
		isAllowed,
		transformPasted,
		createAtom: (token) => createAtom(token, { usersById, customEmotes, t }),
	});

	React.useEffect(() => {
		const editor = attachComposerEditor(rootRef.current!, callbacksRef);
		editorRef.current = editor;

		return () => {
			editor.detach();
			editorRef.current = null;
		};
	}, [callbacksRef]);

	React.useImperativeHandle(
		ref,
		() => ({
			focus: () => editorRef.current?.focus(),
			replace: (start, end, text) =>
				editorRef.current?.replace(start, end, text) ?? false,
			clear: () => editorRef.current?.clear(),
		}),
		[],
	);

	return (
		<>
			<div
				ref={rootRef}
				contentEditable={!disabled}
				suppressContentEditableWarning
				role="combobox"
				aria-label={label}
				aria-autocomplete="list"
				aria-expanded={ariaExpanded}
				aria-controls={ariaControls}
				aria-activedescendant={ariaActiveDescendant}
				aria-disabled={disabled || undefined}
				data-placeholder={placeholder}
				tabIndex={disabled ? -1 : 0}
				data-empty={isEmpty || undefined}
				className={clsx(styles.input, { [styles.inputDisabled]: disabled })}
				onKeyDown={onKeyDown}
				onFocus={onFocus}
				onBlur={onBlur}
			/>
			{atoms.map((atom) => {
				const userId = atom.dataset.mention;
				if (userId === undefined) return null;

				return createPortal(
					<Mention userId={Number(userId)} />,
					atom,
					atom.dataset.key,
				);
			})}
		</>
	);
}

let atomCount = 0;

function createAtom(
	token: string,
	{
		usersById,
		customEmotes,
		t,
	}: {
		usersById: Map<number, { username: string }>;
		customEmotes: CustomChatImage[];
		t: Parameters<typeof siteEmoteName>[1];
	},
) {
	const [part] = Mentions.split(token);
	if (part?.type === "mention") {
		const atom = document.createElement("span");
		atom.dataset.mention = String(part.userId);
		atom.dataset.key = String(atomCount++);
		atom.dataset.text = `@${usersById.get(part.userId)?.username ?? t("common:chat.mention.unknownUser")}`;
		return atom;
	}

	const [emotePart] = Emotes.split(token);
	if (emotePart?.type === "emote") {
		return emoteAtom({
			src: Emotes.imageUrl(emotePart.emote),
			shortcode: `:${siteEmoteShortcode(emotePart.emote, t)}:`,
			title: siteEmoteName(emotePart.emote, t),
		});
	}

	const customEmote =
		emotePart?.type === "customEmote"
			? customEmotes.find((emote) => emote.id === emotePart.id)
			: undefined;
	if (customEmote) {
		return emoteAtom({
			src: customChatImageUrl(customEmote.fileName),
			shortcode: `:${customEmote.name}:`,
			title: `:${customEmote.name}:`,
		});
	}

	return null;
}

function emoteAtom({
	src,
	shortcode,
	title,
}: {
	src: string;
	shortcode: string;
	title: string;
}) {
	const atom = document.createElement("img");
	atom.src = src;
	atom.alt = shortcode;
	atom.title = title;
	atom.draggable = false;
	atom.className = styles.emote;
	atom.dataset.text = shortcode;
	return atom;
}
