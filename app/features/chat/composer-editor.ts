/**
 * The DOM side of the chat box: a contenteditable element holding text and atoms (mentions and emotes,
 * `contenteditable="false"` elements carrying their token), read back into the draft string after every
 * edit. Typing, deleting and IME composition are left to the browser; line breaks, paste, copy, undo and
 * redo are applied to the draft and drawn again, so between edits the element holds only text nodes,
 * atoms and the `<br>` that makes a trailing line break show.
 */
import * as EditHistory from "./core/EditHistory";

const TOKEN_ATTRIBUTE = "data-token";
const TEXT_ATTRIBUTE = "data-text";
const ATOM_TOKEN_REGEX = /<(?:mention|emote)-[A-Za-z0-9-]+>/g;

export interface ComposerEditorCallbacks {
	/** After every edit; `typed` is the character typed right before the caret, when that is all the edit did. */
	onChange: (draft: string, caret: number, typed: string | null) => void;
	onCaretChange: (caret: number) => void;
	onAtomsChange: (atoms: HTMLElement[]) => void;
	isAllowed: (draft: string) => boolean;
	/** Turns pasted plain text into draft text, e.g. typed mentions into tokens. */
	transformPasted: (text: string) => string;
	/** The element a token is drawn as, `null` to leave it as text. Its `data-text` attribute is what copying it gives. */
	createAtom: (token: string) => HTMLElement | null;
}

export interface ComposerEditor {
	focus: () => void;
	/** Replaces the draft between two offsets with draft text, the caret after it. `false` when the result isn't allowed. */
	replace: (start: number, end: number, text: string) => boolean;
	/** Empties the box and its undo history. */
	clear: () => void;
	detach: () => void;
}

/** Makes `root` the chat box, calling the latest `callbacks` as it is edited. */
export function attachComposerEditor(
	root: HTMLElement,
	callbacks: { current: ComposerEditorCallbacks },
): ComposerEditor {
	let draft = "";
	let history = EditHistory.create();

	const write = (next: string, caret: number) => {
		render(root, next, callbacks.current.createAtom);
		if (document.activeElement === root) placeCaret(root, caret);
	};

	const publish = (caret: number, typed: string | null) => {
		callbacks.current.onAtomsChange(
			Array.from(root.querySelectorAll<HTMLElement>(`[${TOKEN_ATTRIBUTE}]`)),
		);
		callbacks.current.onChange(draft, caret, typed);
	};

	const commit = (
		next: string,
		caret: number,
		kind: EditHistory.EditKind,
		typed: string | null,
	) => {
		draft = next;
		history = EditHistory.record(
			history,
			{ draft: next, caret },
			kind,
			Date.now(),
		);
		publish(caret, typed);
	};

	const replace = (start: number, end: number, text: string) => {
		const next = draft.slice(0, start) + text + draft.slice(end);
		if (!callbacks.current.isAllowed(next)) return false;

		const caret = start + text.length;
		write(next, caret);
		commit(next, caret, "other", null);
		return true;
	};

	const selection = () =>
		selectionOffsets(root) ?? { start: draft.length, end: draft.length };

	const insertPasted = (pasted: string) => {
		const { start, end } = selection();
		const characters = Array.from(pasted);
		const textOf = (count: number) =>
			callbacks.current.transformPasted(characters.slice(0, count).join(""));
		const fits = (count: number) =>
			callbacks.current.isAllowed(
				draft.slice(0, start) + textOf(count) + draft.slice(end),
			);

		let low = 0;
		let high = characters.length;
		while (low < high) {
			const middle = Math.ceil((low + high) / 2);
			if (fits(middle)) {
				low = middle;
			} else {
				high = middle - 1;
			}
		}
		if (low > 0) replace(start, end, textOf(low));
	};

	const sync = (inputType: string, composing: boolean) => {
		const next = serialize(root, "draft");
		const caret = selectionOffsets(root)?.start ?? next.length;
		if (!composing && !isClean(root, next)) write(next, caret);
		if (next === draft) return;

		const typed = composing ? null : typedCharacter(draft, next, caret);
		commit(next, caret, editKind(inputType), typed);
	};

	const restore = (result: ReturnType<typeof EditHistory.undo>) => {
		if (!result) return;

		history = result.history;
		draft = result.snapshot.draft;
		write(draft, result.snapshot.caret);
		publish(result.snapshot.caret, null);
	};

	const onBeforeInput = (event: InputEvent) => {
		if (isInsideAtom(event.target)) return;

		switch (event.inputType) {
			case "historyUndo":
				event.preventDefault();
				restore(EditHistory.undo(history));
				return;
			case "historyRedo":
				event.preventDefault();
				restore(EditHistory.redo(history));
				return;
			case "insertParagraph":
			case "insertLineBreak": {
				event.preventDefault();
				const { start, end } = selection();
				replace(start, end, "\n");
				return;
			}
			case "insertFromDrop":
			case "deleteByDrag":
				event.preventDefault();
				return;
			case "insertText": {
				if (event.isComposing || !event.data) return;
				const { start, end } = selection();
				const next = draft.slice(0, start) + event.data + draft.slice(end);
				if (!callbacks.current.isAllowed(next)) event.preventDefault();
				return;
			}
		}

		if (event.inputType.startsWith("format")) event.preventDefault();
	};

	const onInput = (event: Event) => {
		if (isInsideAtom(event.target)) return;

		const inputEvent = event as InputEvent;
		sync(inputEvent.inputType ?? "", inputEvent.isComposing);
	};

	const onCompositionEnd = (event: CompositionEvent) => {
		if (isInsideAtom(event.target)) return;

		sync("insertCompositionText", false);
	};

	const onKeyDown = (event: KeyboardEvent) => {
		if (isInsideAtom(event.target)) return;
		if (!(event.ctrlKey || event.metaKey) || event.altKey) return;

		const key = event.key.toLowerCase();
		if (key === "z") {
			event.preventDefault();
			restore(
				event.shiftKey ? EditHistory.redo(history) : EditHistory.undo(history),
			);
		} else if (key === "y" && event.ctrlKey) {
			event.preventDefault();
			restore(EditHistory.redo(history));
		}
	};

	const onPaste = (event: ClipboardEvent) => {
		if (isInsideAtom(event.target)) return;

		event.preventDefault();
		const pasted = (event.clipboardData?.getData("text/plain") ?? "").replace(
			/\r\n?/g,
			"\n",
		);
		if (pasted) insertPasted(pasted);
	};

	const onCopy = (event: ClipboardEvent) => {
		if (isInsideAtom(event.target)) return;

		const range = selectedRange(root);
		if (!range || range.collapsed) return;

		event.preventDefault();
		event.clipboardData?.setData(
			"text/plain",
			serialize(range.cloneContents(), "text"),
		);
	};

	const onCut = (event: ClipboardEvent) => {
		onCopy(event);
		if (!event.defaultPrevented) return;

		const { start, end } = selection();
		replace(start, end, "");
	};

	const onDrop = (event: DragEvent) => {
		if (!isInsideAtom(event.target)) event.preventDefault();
	};

	const onSelectionChange = () => {
		if (document.activeElement !== root) return;

		const offsets = selectionOffsets(root);
		if (offsets) callbacks.current.onCaretChange(offsets.start);
	};

	root.addEventListener("beforeinput", onBeforeInput);
	root.addEventListener("input", onInput);
	root.addEventListener("compositionend", onCompositionEnd);
	root.addEventListener("keydown", onKeyDown);
	root.addEventListener("paste", onPaste);
	root.addEventListener("copy", onCopy);
	root.addEventListener("cut", onCut);
	root.addEventListener("drop", onDrop);
	document.addEventListener("selectionchange", onSelectionChange);

	return {
		focus: () => {
			root.focus();
			if (!selectionOffsets(root)) placeCaret(root, draft.length);
		},
		replace,
		clear: () => {
			draft = "";
			history = EditHistory.create();
			write("", 0);
			publish(0, null);
		},
		detach: () => {
			root.removeEventListener("beforeinput", onBeforeInput);
			root.removeEventListener("input", onInput);
			root.removeEventListener("compositionend", onCompositionEnd);
			root.removeEventListener("keydown", onKeyDown);
			root.removeEventListener("paste", onPaste);
			root.removeEventListener("copy", onCopy);
			root.removeEventListener("cut", onCut);
			root.removeEventListener("drop", onDrop);
			document.removeEventListener("selectionchange", onSelectionChange);
		},
	};
}

function render(
	root: HTMLElement,
	draft: string,
	createAtom: ComposerEditorCallbacks["createAtom"],
) {
	// atoms kept across redraws, so a mention's user card and an emote's loaded image stay
	const reusableAtoms = new Map<string, HTMLElement[]>();
	for (const atom of root.querySelectorAll<HTMLElement>(
		`[${TOKEN_ATTRIBUTE}]`,
	)) {
		const token = atom.getAttribute(TOKEN_ATTRIBUTE)!;
		reusableAtoms.set(token, [...(reusableAtoms.get(token) ?? []), atom]);
	}
	const atomFor = (token: string) => {
		const reused = reusableAtoms.get(token)?.shift();
		if (reused) return reused;

		const atom = createAtom(token);
		if (!atom) return null;
		atom.setAttribute(TOKEN_ATTRIBUTE, token);
		atom.contentEditable = "false";
		return atom;
	};

	const nodes: Node[] = [];
	let lastIndex = 0;
	for (const match of draft.matchAll(ATOM_TOKEN_REGEX)) {
		const atom = atomFor(match[0]);
		if (!atom) continue;

		if (match.index > lastIndex) {
			nodes.push(document.createTextNode(draft.slice(lastIndex, match.index)));
		}
		nodes.push(atom);
		lastIndex = match.index + match[0].length;
	}
	if (lastIndex < draft.length) {
		nodes.push(document.createTextNode(draft.slice(lastIndex)));
	}
	if (draft.endsWith("\n")) nodes.push(document.createElement("br"));

	root.replaceChildren(...nodes);
}

/**
 * The draft text of a node's children: atoms as their token (or, for copying, their `data-text`) and line
 * breaks as `\n`. A `<br>` closing the content adds nothing, it only makes a trailing line break show.
 */
function serialize(container: Node, mode: "draft" | "text"): string {
	const children = Array.from(container.childNodes);
	const last = children.at(-1);

	return children
		.map((child) =>
			child === last && isLineBreak(child) ? "" : serializeNode(child, mode),
		)
		.join("");
}

function serializeNode(node: Node, mode: "draft" | "text"): string {
	if (node.nodeType === Node.TEXT_NODE) {
		return (node as Text).data.replaceAll(" ", " ");
	}
	if (!(node instanceof HTMLElement)) return "";

	const token = node.getAttribute(TOKEN_ATTRIBUTE);
	if (token) {
		return mode === "draft" ? token : (node.getAttribute(TEXT_ATTRIBUTE) ?? "");
	}
	if (isLineBreak(node)) return "\n";

	const contents = serialize(node, mode);
	const isBlock = node.tagName === "DIV" || node.tagName === "P";
	return isBlock && node.previousSibling ? `\n${contents}` : contents;
}

/** Whether the element holds only what `render` draws, so it needs no redraw after the browser's edit. */
function isClean(root: HTMLElement, draft: string) {
	const children = Array.from(root.childNodes);
	const last = children.at(-1);
	if (draft.endsWith("\n") && !(last && isLineBreak(last))) return false;

	return children.every(
		(child) =>
			child.nodeType === Node.TEXT_NODE ||
			(child instanceof HTMLElement && child.hasAttribute(TOKEN_ATTRIBUTE)) ||
			(child === last && isLineBreak(child)),
	);
}

function selectedRange(root: HTMLElement) {
	const selection = document.getSelection();
	if (!selection || selection.rangeCount === 0) return null;

	const range = selection.getRangeAt(0);
	if (
		!root.contains(range.startContainer) ||
		!root.contains(range.endContainer)
	)
		return null;

	return range;
}

function selectionOffsets(root: HTMLElement) {
	const range = selectedRange(root);
	if (!range) return null;

	return {
		start: offsetOf(root, range.startContainer, range.startOffset),
		end: offsetOf(root, range.endContainer, range.endOffset),
	};
}

/** The draft offset of a DOM position; inside an atom counts as after it. */
function offsetOf(root: HTMLElement, node: Node, offset: number) {
	const range = document.createRange();
	range.setStart(root, 0);
	range.setEnd(node, offset);

	return serialize(range.cloneContents(), "draft").length;
}

function placeCaret(root: HTMLElement, offset: number) {
	const [node, nodeOffset] = positionAt(root, offset);
	document.getSelection()?.collapse(node, nodeOffset);
}

function positionAt(root: HTMLElement, offset: number): [Node, number] {
	const children = Array.from(root.childNodes);
	let remaining = offset;

	for (const [index, child] of children.entries()) {
		if (child.nodeType === Node.TEXT_NODE) {
			const { length } = child as Text;
			if (remaining <= length) return [child, remaining];
			remaining -= length;
			continue;
		}

		const token =
			child instanceof HTMLElement ? child.getAttribute(TOKEN_ATTRIBUTE) : null;
		if (!token) continue;
		if (remaining <= 0) return [root, index];
		remaining -= token.length;
	}

	const last = children.at(-1);
	return [
		root,
		last && isLineBreak(last) ? children.length - 1 : children.length,
	];
}

function typedCharacter(previous: string, next: string, caret: number) {
	if (next.length !== previous.length + 1 || caret < 1) return null;
	if (previous !== next.slice(0, caret - 1) + next.slice(caret)) return null;

	return next[caret - 1];
}

function editKind(inputType: string): EditHistory.EditKind {
	if (inputType.startsWith("insert")) return "insert";
	if (inputType.startsWith("delete")) return "delete";
	return "other";
}

function isLineBreak(node: Node) {
	return node instanceof HTMLElement && node.tagName === "BR";
}

// a mention's user card lives inside its atom, its own inputs and clipboard are none of the box's business
function isInsideAtom(target: EventTarget | null) {
	return (
		target instanceof Element && target.closest(`[${TOKEN_ATTRIBUTE}]`) !== null
	);
}
