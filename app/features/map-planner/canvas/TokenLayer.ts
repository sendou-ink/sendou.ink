/**
 * The players' tokens on the map, looking as `TokenLook` draws them. Dragging
 * a token moves the player, one undo step per drag; a right click or a long
 * press opens its context menu. During a tab switch a token only one of the
 * tabs has on the map fades in or out, and at its end a token's new state is
 * slapped on. Plain Konva, no Solid.
 */

import * as PlanCommands from "../core/PlanCommands";
import {
	type PlanDocument,
	type Point,
	rainmakerCarrier,
	type SlotIndex,
	teamOfSlot,
	towerRiders,
} from "../core/PlanDocument";
import type { PlanEditor } from "../core/PlanEditor";
import * as PlanSelection from "../core/PlanSelection";
import type { BoardView } from "./BoardView";
import * as Konva from "./Konva";
import * as LongPress from "./LongPress";
import * as TokenLook from "./TokenLook";

const LEFT_MOUSE_BUTTON = 0;

/** See {@link create}. */
export interface TokenLayer {
	destroy: () => void;
}

interface Token {
	group: Konva.Group;
	parts: TokenLook.TokenParts;
}

/** Adds the tokens to `parent`, drawing the view's players and the selection. */
export function create({
	parent,
	editor,
	view,
	selection,
	isPanning,
	canGrab,
	onContextMenu,
	onDrop,
}: {
	parent: Konva.Container;
	editor: PlanEditor;
	view: BoardView;
	selection: PlanSelection.PlanSelection;
	/** Whether the pointer pans the camera now (e.g. Space held), so tokens don't open their menu. */
	isPanning: () => boolean;
	/** Whether tokens can be selected and dragged now, not while panning or drawing over them. */
	canGrab: () => boolean;
	/** The token of `slot` was right clicked or long pressed at a point of the page. */
	onContextMenu: (slot: SlotIndex, clientPoint: Point) => void;
	/** The token of `slot` was dropped at a map point, its drag's undo step still open. */
	onDrop?: (slot: SlotIndex, point: Point) => void;
}): TokenLayer {
	const root = new Konva.Group();
	parent.add(root);
	const tokens = new Map<SlotIndex, Token>();
	const loadingImages = new Set<HTMLImageElement>();
	let isDestroyed = false;

	const onImageLoad = (image: HTMLImageElement) => {
		loadingImages.delete(image);
		if (!isDestroyed) render();
	};

	const createToken = (slot: SlotIndex): Token => {
		const group = new Konva.Group({ draggable: true });
		let isDragged = false;
		const parts = TokenLook.createParts();
		group.add(...parts.nodes);
		const longPress = LongPress.create((clientPoint) => {
			group.stopDrag();
			onContextMenu(slot, clientPoint);
		});

		group.on("pointerdown", (event) => {
			if (!canGrab()) return;
			selection.set({ type: "player", slot });
			longPress.pointerDown(event.evt);
		});
		group.on("pointermove", (event) => longPress.pointerMove(event.evt));
		group.on("pointerup pointercancel", longPress.cancel);
		group.on("contextmenu", (event) => {
			event.evt.preventDefault();
			if (isPanning()) return;
			if (canGrab()) selection.set({ type: "player", slot });
			onContextMenu(slot, [event.evt.clientX, event.evt.clientY]);
		});
		group.on("dragstart", (event) => {
			const button = (event.evt as MouseEvent | undefined)?.button;
			if (
				!canGrab() ||
				longPress.didFire() ||
				(button !== undefined && button !== LEFT_MOUSE_BUTTON)
			) {
				group.stopDrag();
				return;
			}
			editor.beginGroup();
			isDragged = true;
			selection.set({ type: "player", slot });
		});
		// Konva stops firing pointer events on a node it is dragging, so the drag feeds the long press
		group.on("dragmove", (event) => {
			longPress.pointerMove(event.evt);
			const operations = PlanCommands.placePlayer(editor.getDocument(), slot, [
				group.x(),
				group.y(),
			]);
			editor.apply(operations);
			const position = editor.getDocument().slots[slot]?.position;
			if (position) group.position({ x: position[0], y: position[1] });
		});
		group.on("dragend", () => {
			longPress.cancel();
			if (isDragged) onDrop?.(slot, [group.x(), group.y()]);
			isDragged = false;
			editor.endGroup();
		});
		group.on("mouseenter", () => {
			if (canGrab()) parent.getStage()!.container().style.cursor = "grab";
		});
		group.on("mouseleave", () => {
			if (canGrab()) parent.getStage()!.container().style.cursor = "";
		});

		root.add(group);
		return { group, parts };
	};

	const render = (document = view.getDocument()) => {
		const selected = PlanSelection.selectedSlot(selection.get());
		const leaving = view.leaving();
		const landing = view.landing();

		for (const index of document.slots.keys()) {
			const slot = index as SlotIndex;
			const arriving = playerOnMap(document, slot);
			const departing = leaving ? playerOnMap(leaving.document, slot) : null;
			const player = arriving ?? departing;
			const existing = tokens.get(slot);

			if (!player) {
				if (existing) {
					existing.group.destroy();
					tokens.delete(slot);
				}
				continue;
			}

			const token = existing ?? createToken(slot);
			tokens.set(slot, token);
			if (!token.group.isDragging()) {
				token.group.position({ x: player.position[0], y: player.position[1] });
			}
			token.group.opacity(
				!leaving || (arriving && departing)
					? 1
					: arriving
						? leaving.progress
						: 1 - leaving.progress,
			);
			const team = teamOfSlot(slot);
			const cameFrom = landing ? playerOnMap(landing.document, slot) : null;
			const loading = TokenLook.update(token.parts, {
				player,
				isEnemy: team === 1,
				isSelected: selected === slot,
				teamColor: document.teams[team].color,
				...(landing && cameFrom
					? { slap: { previous: cameFrom, progress: landing.progress } }
					: {}),
			});
			if (loading && !loadingImages.has(loading)) {
				loadingImages.add(loading);
				loading.addEventListener("load", () => onImageLoad(loading), {
					once: true,
				});
			}
		}

		if (selected !== null) tokens.get(selected)?.group.moveToTop();
	};

	const unsubscribeView = view.subscribe(
		({ document, previous, isTabSwitchFrame }) => {
			if (
				isTabSwitchFrame ||
				document.slots !== previous.slots ||
				document.teams !== previous.teams ||
				document.objective !== previous.objective
			) {
				render(document);
			}
		},
	);
	const unsubscribeSelection = selection.subscribe(() => render());
	render();

	return {
		destroy: () => {
			isDestroyed = true;
			unsubscribeView();
			unsubscribeSelection();
			root.destroy();
		},
	};
}

/** The slot's player if its token is on the map. */
function playerOnMap(document: PlanDocument, slot: SlotIndex) {
	const player = document.slots[slot];

	return player?.position && !player.hidden
		? {
				...player,
				position: player.position,
				carriesRainmaker: rainmakerCarrier(document) === slot,
				ridesTower: towerRiders(document).includes(slot),
			}
		: null;
}
