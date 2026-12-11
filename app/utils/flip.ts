import { toKebabCase } from "remeda";

const FLIP_ID_ATTRIBUTE = "data-flip-id";
const MOVE_ANIMATION_ID = "flip-move";
/** How long an item glides to its new spot, for animating what moves along with the items in step. */
export const MOVE_DURATION_MS = 250;
const MIN_MOVE_PX = 0.5;
/** Timing function of the glide, see `MOVE_DURATION_MS`. */
export const EASING = "ease";

interface FlipItem {
	element: HTMLElement;
	rect: DOMRect;
	parent: Element | null;
	nextSibling: Node | null;
}

/** Where each `data-flip-id` element inside a root was on screen. */
export type Snapshot = Map<string, FlipItem>;

export interface PlayOptions {
	/** How long entering items fade in and removed items fade out. */
	fadeDuration?: number;
}

/** Records the on-screen rect of every `data-flip-id` element inside `root`. */
export function snapshot(root: ParentNode): Snapshot {
	const items: Snapshot = new Map();

	for (const element of flipElements(root)) {
		const id = element.getAttribute(FLIP_ID_ATTRIBUTE)!;
		const rect = element.getBoundingClientRect();
		const existing = items.get(id);
		if (existing && isRendered(existing.rect)) continue;

		items.set(id, {
			element,
			rect,
			parent: element.parentElement,
			nextSibling: element.nextSibling,
		});
	}

	return items;
}

/** Animates moved, added and removed `data-flip-id` items since `before`. */
export function play(
	root: ParentNode,
	before: Snapshot,
	{ fadeDuration = MOVE_DURATION_MS }: PlayOptions = {},
) {
	if (prefersReducedMotion()) return;

	for (const element of flipElements(root)) {
		cancelMoveAnimations(element);
	}
	const after = snapshot(root);

	for (const [id, item] of after) {
		const previous = before.get(id);
		if (!previous) {
			fadeIn(item.element, fadeDuration);
			continue;
		}

		slide(item, previous.rect);
	}

	for (const [id, item] of before) {
		if (after.has(id) || item.element.isConnected) continue;

		fadeOutInPlace(item, fadeDuration);
	}
}

/**
 * `element.animate` from the first value of each property to the second, the first held as an inline style until the
 * animation ends: WebKit paints the first animation of a page a frame late, which would show that frame the element
 * at its end state, jumping back to the start the frame after. Stop it with {@link cancel}, which lets go of the held
 * style at once. A later animation of the same property takes the hold over, so letting go always brings back the
 * value from before any animation held it.
 */
export function animate(
	element: HTMLElement,
	keyframes: Record<string, [string, string]>,
	options: KeyframeAnimationOptions,
) {
	const holder = Symbol("held style holder");
	const heldStyles = heldStylesOf(element);
	const names = Object.entries(keyframes).map(([property, [from]]) => {
		const name = toKebabCase(property);
		const base =
			heldStyles.get(name)?.base ?? element.style.getPropertyValue(name);
		heldStyles.set(name, { base, holder });
		element.style.setProperty(name, from);
		return name;
	});

	const release = () => {
		for (const name of names) {
			const held = heldStyles.get(name);
			if (held?.holder !== holder) continue;

			heldStyles.delete(name);
			if (held.base) element.style.setProperty(name, held.base);
			else element.style.removeProperty(name);
		}
	};

	const animation = element.animate(keyframes, options);
	heldStyleReleases.set(animation, release);
	animation.finished.then(release, release);

	return animation;
}

/** Cancels an animation, one started with {@link animate} letting go of its held style right away. */
export function cancel(animation: Animation) {
	animation.cancel();
	heldStyleReleases.get(animation)?.();
}

const heldStyleReleases = new WeakMap<Animation, () => void>();

/** Per element and style property: the inline value from before {@link animate} held it, and which animation holds it now. */
const heldStylesByElement = new WeakMap<
	HTMLElement,
	Map<string, { base: string; holder: symbol }>
>();

function heldStylesOf(element: HTMLElement) {
	let heldStyles = heldStylesByElement.get(element);
	if (!heldStyles) {
		heldStyles = new Map();
		heldStylesByElement.set(element, heldStyles);
	}
	return heldStyles;
}

function flipElements(root: ParentNode) {
	return root.querySelectorAll<HTMLElement>(`[${FLIP_ID_ATTRIBUTE}]`);
}

function slide(item: FlipItem, from: DOMRect) {
	const to = item.rect;
	if (!isRendered(from) || !isRendered(to)) return;
	if (isOffscreen(from) && isOffscreen(to)) return;

	const dx = from.left - to.left;
	const dy = from.top - to.top;
	if (Math.abs(dx) < MIN_MOVE_PX && Math.abs(dy) < MIN_MOVE_PX) return;

	animate(
		item.element,
		{ translate: [`${dx}px ${dy}px`, "0 0"] },
		{ id: MOVE_ANIMATION_ID, duration: MOVE_DURATION_MS, easing: EASING },
	);
}

function fadeIn(element: HTMLElement, duration: number) {
	animate(element, { opacity: ["0", "1"] }, { duration, easing: EASING });
}

/** Puts the removed element back as an inert, absolutely positioned ghost for the length of its fade. */
function fadeOutInPlace(item: FlipItem, duration: number) {
	const { element: ghost, rect, parent, nextSibling } = item;
	if (!parent?.isConnected || !isRendered(rect) || isOffscreen(rect)) return;

	cancelMoveAnimations(ghost);
	ghost.removeAttribute(FLIP_ID_ATTRIBUTE);
	ghost.setAttribute("aria-hidden", "true");
	ghost.inert = true;
	Object.assign(ghost.style, {
		position: "absolute",
		top: "0",
		left: "0",
		width: `${rect.width}px`,
		height: `${rect.height}px`,
		margin: "0",
		boxSizing: "border-box",
		pointerEvents: "none",
	});
	parent.insertBefore(
		ghost,
		nextSibling?.parentNode === parent ? nextSibling : null,
	);

	const placed = ghost.getBoundingClientRect();
	ghost.style.translate = `${rect.left - placed.left}px ${rect.top - placed.top}px`;

	ghost
		.animate(
			{ opacity: [1, 0] },
			{ duration, easing: EASING, fill: "forwards" },
		)
		.finished.catch(() => {})
		.finally(() => ghost.remove());
}

function cancelMoveAnimations(element: HTMLElement) {
	for (const animation of element.getAnimations()) {
		if (animation.id === MOVE_ANIMATION_ID) cancel(animation);
	}
}

function isRendered(rect: DOMRect) {
	return rect.width > 0 || rect.height > 0;
}

function isOffscreen(rect: DOMRect) {
	return rect.bottom < 0 || rect.top > window.innerHeight;
}

function prefersReducedMotion() {
	return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
