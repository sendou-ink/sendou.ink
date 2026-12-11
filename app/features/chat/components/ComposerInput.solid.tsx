// twin-of: ComposerInput.tsx@c314a0beb592
import { Portal } from "@solidjs/web";
import { createSignal, For, onSettled, useContext } from "solid-js";
import { useTranslation } from "~/modules/i18n/useTranslation";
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
export function ComposerInput(props: {
	/** Receives the handle for driving the box, once it is attached. */
	ref: (handle: ComposerInputHandle) => void;
	/** The sender's own custom emotes, the only ones the box can hold. */
	customEmotes: CustomChatImage[];
	onChange: ComposerEditorCallbacks["onChange"];
	onCaretChange: (caret: number) => void;
	isAllowed: (draft: string) => boolean;
	transformPasted: (text: string) => string;
	onKeyDown: (event: KeyboardEvent) => void;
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
	const messagesContext = useContext(MessagesContext);
	let root!: HTMLDivElement;
	let editor: ComposerEditor | null = null;
	const [atoms, setAtoms] = createSignal<HTMLElement[]>([]);
	const [isEmpty, setIsEmpty] = createSignal(true);

	// read at call time, so the editor always reaches the latest props
	const callbacks: { current: ComposerEditorCallbacks } = {
		current: {
			onChange: (draft, caret, typed) => {
				setIsEmpty(draft === "");
				props.onChange(draft, caret, typed);
			},
			onCaretChange: (caret) => props.onCaretChange(caret),
			onAtomsChange: (next) =>
				setAtoms((current) =>
					current.length === next.length &&
					current.every((atom, i) => atom === next[i])
						? current
						: next,
				),
			isAllowed: (draft) => props.isAllowed(draft),
			transformPasted: (text) => props.transformPasted(text),
			createAtom: (token) =>
				createAtom(token, {
					usersById: messagesContext.usersById(),
					customEmotes: props.customEmotes,
					t,
				}),
		},
	};

	onSettled(() => {
		const attached = attachComposerEditor(root, callbacks);
		editor = attached;
		props.ref({
			focus: () => editor?.focus(),
			replace: (start, end, text) => editor?.replace(start, end, text) ?? false,
			clear: () => editor?.clear(),
		});

		return () => {
			attached.detach();
			editor = null;
		};
	});

	return (
		<>
			{/* biome-ignore lint/a11y/useAriaActivedescendantWithTabindex: tabindex is set, the rule reads only React's tabIndex */}
			{/* biome-ignore lint/a11y/useFocusableInteractive: tabindex is set, the rule reads only React's tabIndex */}
			<div
				ref={root}
				contenteditable={props.disabled ? "false" : "true"}
				role="combobox"
				aria-label={props.label}
				aria-autocomplete="list"
				aria-expanded={props["aria-expanded"] ? "true" : "false"}
				aria-controls={props["aria-controls"]}
				aria-activedescendant={props["aria-activedescendant"]}
				aria-disabled={props.disabled ? "true" : undefined}
				data-placeholder={props.placeholder}
				tabindex={props.disabled ? -1 : 0}
				data-empty={isEmpty() ? "true" : undefined}
				class={[styles.input, { [styles.inputDisabled]: props.disabled }]}
				onKeyDown={(event) => props.onKeyDown(event)}
				onFocus={() => props.onFocus()}
				onBlur={() => props.onBlur()}
			/>
			<For each={atoms()}>
				{(atom) => {
					const userId = atom.dataset.mention;
					if (userId === undefined) return null;

					return (
						<Portal mount={atom}>
							<Mention userId={Number(userId)} />
						</Portal>
					);
				}}
			</For>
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
