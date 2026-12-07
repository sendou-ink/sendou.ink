/**
 * Draws a plan on a Konva stage inside a container element and redraws it
 * on every change of the editor's document. Plain Konva and DOM, no React,
 * so any UI framework can host it. Owns the camera (wheel and pinch zoom,
 * pans with Space, the middle button or two fingers, never past the map's
 * edges) and hands every other press to the drawing tool in hand. A switch
 * between tabs on the same map is animated (see `BoardView`).
 */
import Konva from "konva";
import * as R from "remeda";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { stageMinimapImageUrlWithEnding } from "~/utils/urls";
import * as PlanCamera from "../core/PlanCamera";
import * as PlanCommands from "../core/PlanCommands";
import {
	type PlanDocument,
	type Point,
	type SlotIndex,
	type TeamIndex,
	teamOfSlot,
} from "../core/PlanDocument";
import type { PlanEditor } from "../core/PlanEditor";
import type { Box } from "../core/PlanGeometry";
import * as PlanHotkeys from "../core/PlanHotkeys";
import * as PlanMap from "../core/PlanMap";
import * as PlanSelection from "../core/PlanSelection";
import type { PlanTools, Tool } from "../core/PlanTools";
import {
	plannerCutoutUrl,
	plannerInkMaskUrl,
	plannerZoneHatchingUrl,
} from "../plans-urls";
import * as AimLayer from "./AimLayer";
import * as BoardView from "./BoardView";
import * as CalloutLayer from "./CalloutLayer";
import * as ClamLayer from "./ClamLayer";
import * as DrawingLayer from "./DrawingLayer";
import * as DrawingTools from "./DrawingTools";
import * as Hotkeys from "./Hotkeys";
import * as InkLayer from "./InkLayer";
import * as LongPress from "./LongPress";
import * as MarkerLayer from "./MarkerLayer";
import * as MarkLayer from "./MarkLayer";
import * as RadiusLayer from "./RadiusLayer";
import * as RainmakerCountLayer from "./RainmakerCountLayer";
import * as RainmakerLayer from "./RainmakerLayer";
import * as TextEditor from "./TextEditor";
import * as TokenGhost from "./TokenGhost";
import * as TokenLayer from "./TokenLayer";
import * as TokenLook from "./TokenLook";
import * as TowerLayer from "./TowerLayer";
import * as ZoneLayer from "./ZoneLayer";

const WHEEL_ZOOM_SPEED = 0.002;
/** Trackpad pinches arrive as wheel events with small deltas and `ctrlKey` set. */
const PINCH_WHEEL_ZOOM_SPEED = 0.01;
const WHEEL_LINE_HEIGHT_PX = 16;
const MIDDLE_MOUSE_BUTTON = 1;
const RIGHT_MOUSE_BUTTON = 2;
const TOOL_CURSORS: Record<Tool, string> = {
	select: "",
	pen: "crosshair",
	eraser: "crosshair",
	arrow: "crosshair",
	line: "crosshair",
	text: "text",
	rectangle: "crosshair",
	ellipse: "crosshair",
	ink: "crosshair",
};

/** The pointer input of a canvas that isn't interactive: none. */
const NO_POINTER_INPUT: ReturnType<typeof listenToPointerInput> = {
	isPanning: () => false,
	updateCursor: () => {},
	cancelToolGesture: () => false,
	remove: () => {},
};

/** What a context menu opened on the map is about. */
export type ContextMenuTarget =
	| { type: "player"; slot: SlotIndex }
	| { type: "marker"; id: string }
	| { type: "drawings"; ids: string[] }
	| { type: "zone"; id: string };

/** See {@link create}. */
export interface PlanCanvas {
	/** Shows the whole map. */
	fitView: () => void;
	/** Moves the view to show the map point in the middle, if zoomed in. */
	centerOn: (point: Point) => void;
	/** Stops the drawing tool's press under way, returning whether there was one. */
	cancelGesture: () => boolean;
	/** Starts editing the text of a label. */
	editText: (id: string) => void;
	/**
	 * Gives the slot a player with the weapon and lets the pointer carry its token onto the map,
	 * from a drag that started outside the canvas (e.g. in the weapon picker). Released over the
	 * map it is placed there, anywhere else on its team's side. One undo step.
	 */
	dragNewPlayer: (args: {
		slot: SlotIndex;
		weaponId: MainWeaponId;
		clientPoint: Point;
	}) => void;
	/** Shows or hides the map image, e.g. hidden until the user picked a map. */
	setMapShown: (shown: boolean) => void;
	/** Shows or hides the stage's callouts, which start hidden. */
	setCalloutsShown: (shown: boolean) => void;
	/** Shows the Rainmaker count a team's carrier would have all over the map, `null` hiding it as it starts. */
	setRainmakerCountTeam: (team: TeamIndex | null) => void;
	/** Where the Tower Control tower stands on the map, `null` while it isn't shown. */
	towerPoint: () => Point | null;
	/** Shows or hides where clams appear on a Clam Blitz map, which starts hidden. */
	setClamSpawnsShown: (shown: boolean) => void;
	/** Settles once the plan's map is on the board with its marks, or failed to load. */
	whenMapLoaded: () => Promise<void>;
	/**
	 * The whole map with everything on it as a PNG of the map's box in the render at its pixels,
	 * whatever the zoom, transparent outside the cutout. A label being typed is saved first, the
	 * selection is left out, the callouts are in it when shown. Only the tab shown, as it is once
	 * a tab switch under way has ended and its images have loaded.
	 */
	exportImage: () => Promise<Blob>;
	/** Removes the stage and every listener from the page. */
	destroy: () => void;
}

/** Shows the editor's plan in `container`, filling it and following its size. */
export function create({
	container,
	editor,
	selection,
	tools,
	isMapShown: initialIsMapShown = true,
	isInteractive = true,
	onContextMenu,
}: {
	container: HTMLDivElement;
	editor: PlanEditor;
	selection: PlanSelection.PlanSelection;
	tools: PlanTools;
	/** `false` leaves the map blank (and its image unloaded) until {@link PlanCanvas.setMapShown}. */
	isMapShown?: boolean;
	/** `false` makes it a picture to look at: no press, wheel or key reaches the canvas, e.g. a saved note played back. */
	isInteractive?: boolean;
	/** A token, marker, drawing or zone was right clicked or long pressed at a point of the page. */
	onContextMenu: (target: ContextMenuTarget, clientPoint: Point) => void;
}): PlanCanvas {
	const stage = new Konva.Stage({
		container,
		width: container.clientWidth,
		height: container.clientHeight,
	});
	if (!isInteractive) {
		container.style.pointerEvents = "none";
		stage.listening(false);
	}
	const mapLayer = new Konva.Layer({ listening: false });
	const mapImage = new Konva.Image({ image: undefined });
	mapLayer.add(mapImage);
	const inkLayer = new Konva.Layer({ listening: false });
	/** Over the ink, so the objective's state always shows. */
	const objectiveLayer = new Konva.Layer();
	const drawingLayer = new Konva.Layer();
	/** Radii, markers and tokens, in this order. Only markers and tokens listen. */
	const pieceLayer = new Konva.Layer();
	const calloutLayer = new Konva.Layer({ listening: false });
	/** What the tools show over everything: the selection and its handles. */
	const overlayLayer = new Konva.Layer();
	stage.add(
		mapLayer,
		inkLayer,
		objectiveLayer,
		drawingLayer,
		pieceLayer,
		calloutLayer,
		overlayLayer,
	);
	const view = BoardView.create({
		editor,
		isAnimated: () =>
			!window.matchMedia("(prefers-reduced-motion: reduce)").matches,
	});
	const callouts = CalloutLayer.create({ parent: calloutLayer, editor });
	const zones = ZoneLayer.create({ parent: objectiveLayer, view });
	const rainmakerCount = RainmakerCountLayer.create({
		parent: objectiveLayer,
		view,
		onCountsLoaded: () => rainmaker.refresh(),
	});
	const clams = ClamLayer.create({ parent: objectiveLayer, view });
	const marks = MarkLayer.create({ parent: objectiveLayer, view });
	const tower = TowerLayer.create({
		parent: objectiveLayer,
		editor,
		view,
		canGrab: () => canGrabPieces(),
	});
	const rainmaker = RainmakerLayer.create({
		parent: objectiveLayer,
		editor,
		view,
		canGrab: () => canGrabPieces(),
		countsAt: rainmakerCount.countsAt,
	});
	const ink = InkLayer.create({
		parent: inkLayer,
		overlay: overlayLayer,
		editor,
		view,
	});

	let mapKey = PlanMap.keyOfPlan(editor.getDocument());
	const viewport = (): PlanCamera.Viewport => ({
		width: stage.width(),
		height: stage.height(),
		bounds: PlanMap.boundsOf(mapKey),
	});
	let camera = PlanCamera.fit(viewport());

	let drawings: DrawingLayer.DrawingLayer | null = null;
	let textEditor: TextEditor.TextEditor | null = null;
	const setCamera = (next: PlanCamera.Camera) => {
		const zoomChanged = next.scale !== camera.scale;
		camera = next;
		stage.scale({ x: camera.scale, y: camera.scale });
		stage.position({ x: camera.x, y: camera.y });
		if (zoomChanged) drawings?.onZoom();
		textEditor?.reposition();
	};

	let isMapShown = initialIsMapShown;
	mapImage.visible(isMapShown);
	zones.setShown(isMapShown);
	marks.setShown(isMapShown);
	tower.setShown(isMapShown);
	rainmakerCount.setShown(isMapShown);
	rainmaker.setShown(isMapShown);
	clams.setShown(isMapShown);

	/** The map asked for last: its key and, while the map is shown, its image. */
	let wantedMap = "";
	/** The map whose data the layers hold. */
	let dataKey: PlanMap.MapKey | null = null;
	/** Settles once the map asked for last is on the board, or failed to load. */
	let mapLoaded = Promise.resolve();
	let isDestroyed = false;
	/**
	 * Puts the plan's map on the board: its image, its ink mask and what its data file holds, all
	 * at once when everything has loaded. Until then the map before stays as it was, so nothing
	 * of it goes missing or shows on the other's image in between.
	 */
	const loadMap = () => {
		const document = editor.getDocument();
		const key = PlanMap.keyOfPlan(document);
		const pictured = isMapShown ? mapImageOf(document) : null;
		const wanted = `${key} ${pictured?.url ?? ""}`;
		if (wanted === wantedMap) return;
		wantedMap = wanted;

		const loadData = async () => {
			if (key === dataKey) return undefined;

			const data = await PlanMap.loadData(key).catch(() => null);
			const hatchings = await Promise.all(
				(data?.zones ?? []).map((zone, index) =>
					zone.hatching ? loadImage(plannerZoneHatchingUrl(key, index)) : null,
				),
			);
			return { data, hatchings };
		};
		mapLoaded = Promise.all([
			pictured ? loadImage(pictured.url) : null,
			pictured?.inkMaskUrl ? loadImage(pictured.inkMaskUrl) : null,
			loadData(),
		]).then(([image, inkMask, loaded]) => {
			if (isDestroyed || wanted !== wantedMap) return;

			if (pictured) {
				if (image) mapImage.setAttrs({ image, ...pictured.box });
				ink.setInkable(inkMask ? { image: inkMask, box: pictured.box } : null);
			}
			if (loaded) {
				const { data, hatchings } = loaded;
				const projection = data?.projection ?? null;
				dataKey = key;
				ink.setOutline(data?.outline ?? [boxPolygon(PlanMap.boundsOf(key))]);
				zones.setZones(key, data?.zones ?? [], hatchings);
				marks.setMarks(data?.marks ?? [], projection);
				tower.setTrack(data?.tower ?? null, projection);
				rainmakerCount.setMap(
					key,
					data?.rainmaker && projection
						? { marks: data.marks ?? [], projection }
						: null,
				);
				rainmaker.setStart(data?.rainmaker?.start ?? null, projection);
				clams.setSpawns(data?.clams?.spawns ?? [], projection);
			}
			preloadPhases(document);
		});
	};

	/** Another stage shows the whole map again; its modes and layout variants share their bounds. */
	const render = (document: PlanDocument, previous?: PlanDocument) => {
		const key = PlanMap.keyOfPlan(document);
		const shouldRefit =
			(previous && previous.stageId !== document.stageId) ||
			!R.isDeepEqual(PlanMap.boundsOf(key), PlanMap.boundsOf(mapKey));
		mapKey = key;
		loadMap();
		if (shouldRefit) setCamera(PlanCamera.fit(viewport()));
	};

	const unsubscribe = editor.subscribe(
		({ document, previous, switchedTab }) => {
			if (switchedTab) leaveTab(document);
			render(document, previous);
		},
	);
	render(editor.getDocument());
	setCamera(camera);

	const resizeObserver = new ResizeObserver(() => {
		const wasFitted = PlanCamera.isFitted(camera, viewport());
		stage.size({
			width: container.clientWidth,
			height: container.clientHeight,
		});
		setCamera(
			wasFitted
				? PlanCamera.fit(viewport())
				: PlanCamera.clamp(camera, viewport()),
		);
	});
	resizeObserver.observe(container);

	const fitView = () => setCamera(PlanCamera.fit(viewport()));
	/** Going on working ends a tab switch still under way, before the press or the wheel is handled. */
	const settleView = () => view.settle();
	container.addEventListener("pointerdown", settleView, { capture: true });
	container.addEventListener("wheel", settleView, {
		capture: true,
		passive: true,
	});
	const drawingArea = () => PlanCamera.drawingArea(viewport());
	drawings = DrawingLayer.create({
		parent: drawingLayer,
		overlay: overlayLayer,
		editor,
		selection,
		drawingArea,
	});
	textEditor = TextEditor.create({
		container,
		editor,
		selection,
		tools,
		getCamera: () => camera,
		onEditingChange: (id) => drawings?.setHidden(id),
	});
	const toolContext: DrawingTools.ToolContext = {
		editor,
		selection,
		tools,
		drawings,
		textEditor,
		ink,
		zoneAt: zones.zoneAt,
		zoneAreas: zones.areas,
		checkpointAt: (point) =>
			tower.checkpointAt(point) ?? marks.checkpointAt(point),
		basketAt: marks.basketAt,
		toMap: (point) => PlanCamera.toMap(camera, point),
		drawingArea,
		zoom: () => camera.scale,
	};
	const pointerInput = !isInteractive
		? NO_POINTER_INPUT
		: listenToPointerInput({
				container,
				getCamera: () => camera,
				setCamera: (next) => setCamera(PlanCamera.clamp(next, viewport())),
				viewport,
				toolCursor: () => TOOL_CURSORS[tools.get().tool],
				startToolGesture: (point, event) => {
					if (tools.get().tool === "select") {
						const [x, y] = point;
						if (
							drawings?.isOnHandle(point) ||
							pieceLayer.getIntersection({ x, y }) !== null ||
							objectiveLayer.getIntersection({ x, y }) !== null
						) {
							return null;
						}
					}
					return DrawingTools.startGesture(toolContext, point, event);
				},
			});
	/** What was under way or selected on the tab left doesn't carry over, but for a player the new tab has too. */
	const leaveTab = (document: PlanDocument) => {
		pointerInput.cancelToolGesture();
		const selectedSlot = PlanSelection.selectedSlot(selection.get());
		if (selectedSlot === null || !document.slots[selectedSlot]) {
			selection.set(null);
		}
	};
	/** Tokens and markers are dragged with the select tool, every other tool draws over them. */
	const canGrabPieces = () =>
		!pointerInput.isPanning() && tools.get().tool === "select";

	const onDoubleClick = (event: MouseEvent) => {
		if (tools.get().tool !== "select" || isOnTextField(event)) return;

		const point = localPoint(container, event);
		if (pieceLayer.getIntersection({ x: point[0], y: point[1] })) return;

		const id = drawings?.drawingAt(point);
		if (id) textEditor?.openExisting(id);
	};
	container.addEventListener("dblclick", onDoubleClick);

	/**
	 * Opens the menu of the drawing at a point of the page: of the selection when the drawing is
	 * part of it, otherwise of the drawing alone, selecting it with the select tool. Returns
	 * whether there was a drawing there (tokens and markers open their own menus).
	 */
	const openDrawingMenu = (clientPoint: Point) => {
		const point = localPoint(container, {
			clientX: clientPoint[0],
			clientY: clientPoint[1],
		});
		if (pieceLayer.getIntersection({ x: point[0], y: point[1] })) return false;

		const id = drawings?.drawingAt(point);
		if (!id) return false;

		const selectedIds = PlanSelection.selectedDrawingIds(selection.get());
		const ids = selectedIds.includes(id) ? selectedIds : [id];
		if (tools.get().tool === "select") {
			selection.set({ type: "drawings", ids });
		}
		onContextMenu({ type: "drawings", ids }, clientPoint);
		return true;
	};
	/** Opens the menu of the zone at a point of the page, returning whether there was one. */
	const openZoneMenu = (clientPoint: Point) => {
		const point = localPoint(container, {
			clientX: clientPoint[0],
			clientY: clientPoint[1],
		});
		if (pieceLayer.getIntersection({ x: point[0], y: point[1] })) return false;

		const id = zones.zoneAt(PlanCamera.toMap(camera, point));
		if (!id) return false;

		onContextMenu({ type: "zone", id }, clientPoint);
		return true;
	};
	const onDrawingContextMenu = (event: MouseEvent) => {
		if (isOnTextField(event)) return;

		const clientPoint: Point = [event.clientX, event.clientY];
		if (!openDrawingMenu(clientPoint)) openZoneMenu(clientPoint);
	};
	container.addEventListener("contextmenu", onDrawingContextMenu);

	/** A long press with the select tool opens a drawing's or zone's menu like a right click, instead of moving the drawing or flipping the zone. */
	const drawingLongPress = LongPress.create((clientPoint) => {
		if (tools.get().tool !== "select" || pointerInput.isPanning()) return;
		if (openDrawingMenu(clientPoint) || openZoneMenu(clientPoint)) {
			pointerInput.cancelToolGesture();
		}
	});
	const touchPointers = new Set<number>();
	const onTouchDown = (event: PointerEvent) => {
		if (event.pointerType !== "touch") return;

		touchPointers.add(event.pointerId);
		if (touchPointers.size === 1 && !isOnTextField(event)) {
			drawingLongPress.pointerDown(event);
		} else {
			drawingLongPress.cancel();
		}
	};
	const onTouchEnd = (event: PointerEvent) => {
		touchPointers.delete(event.pointerId);
		drawingLongPress.cancel();
	};
	container.addEventListener("pointerdown", onTouchDown);
	container.addEventListener("pointermove", drawingLongPress.pointerMove);
	container.addEventListener("pointerup", onTouchEnd);
	container.addEventListener("pointercancel", onTouchEnd);

	/** The brush follows a mouse or pen hovering the map while the ink tool is in hand. */
	let lastHover: { point: Point } | null = null;
	const showBrushAtHover = () => {
		const isShown =
			lastHover && tools.get().tool === "ink" && !pointerInput.isPanning();
		ink.showBrush(
			isShown ? PlanCamera.toMap(camera, lastHover!.point) : null,
			tools.get().ink,
		);
	};
	const onHover = (event: PointerEvent) => {
		// a finger shows the brush only while painting, see DrawingTools
		if (event.pointerType === "touch") return;

		lastHover = { point: localPoint(container, event) };
		showBrushAtHover();
	};
	const onHoverEnd = () => {
		lastHover = null;
		showBrushAtHover();
	};
	container.addEventListener("pointermove", onHover);
	container.addEventListener("pointerleave", onHoverEnd);

	let toolInHand = tools.get().tool;
	const unsubscribeTools = tools.subscribe(() => {
		showBrushAtHover();
		const { tool } = tools.get();
		if (tool === toolInHand) return;

		toolInHand = tool;
		textEditor?.close();
		pointerInput.cancelToolGesture();
		pointerInput.updateCursor();
		if (tool !== "select") selection.set(null);
	});
	/** Selecting a player (from its slot, a hotkey, the weapon picker) takes the select tool, the only one showing a selection. */
	const unsubscribeSelection = selection.subscribe(() => {
		if (selection.get()?.type === "player" && tools.get().tool !== "select") {
			tools.set({ tool: "select" });
		}
	});

	const radiusLayer = RadiusLayer.create({ parent: pieceLayer, view });
	const markerLayer = MarkerLayer.create({
		parent: pieceLayer,
		editor,
		isPanning: pointerInput.isPanning,
		canGrab: canGrabPieces,
		onContextMenu: (id, clientPoint) =>
			onContextMenu({ type: "marker", id }, clientPoint),
	});
	const tokenLayer = TokenLayer.create({
		parent: pieceLayer,
		editor,
		view,
		selection,
		isPanning: pointerInput.isPanning,
		canGrab: canGrabPieces,
		onContextMenu: (slot, clientPoint) =>
			onContextMenu({ type: "player", slot }, clientPoint),
		onDrop: (slot, point) => {
			const towerPoint = tower.towerPoint();
			if (!towerPoint || !tower.isOnTower(point)) return;

			editor.apply(
				PlanCommands.rideTower(editor.getDocument(), slot, {
					tower: towerPoint,
					near: point,
				}),
			);
		},
	});
	const aimLayer = AimLayer.create({
		parent: pieceLayer,
		editor,
		view,
		canGrab: canGrabPieces,
	});

	/** The map point under a point of the page, `null` off the canvas or off the map. */
	const clientToMap = ([clientX, clientY]: Point): Point | null => {
		const rect = container.getBoundingClientRect();
		const containerPoint: Point = [clientX - rect.left, clientY - rect.top];
		if (
			containerPoint[0] < 0 ||
			containerPoint[1] < 0 ||
			containerPoint[0] > rect.width ||
			containerPoint[1] > rect.height
		) {
			return null;
		}

		const [x, y] = PlanCamera.toMap(camera, containerPoint);
		const bounds = PlanMap.boundsOf(mapKey);
		if (
			x < bounds.x ||
			y < bounds.y ||
			x > bounds.x + bounds.width ||
			y > bounds.y + bounds.height
		) {
			return null;
		}
		return [x, y];
	};

	const dragNewPlayer: PlanCanvas["dragNewPlayer"] = ({
		slot,
		weaponId,
		clientPoint,
	}) => {
		editor.beginGroup();
		editor.apply(
			PlanCommands.setWeapon(editor.getDocument(), slot, weaponId, {
				onMap: false,
			}),
		);
		selection.set({ type: "player", slot });

		const player = editor.getDocument().slots[slot];
		if (!player) {
			editor.endGroup();
			return;
		}

		const rect = container.getBoundingClientRect();
		const team = teamOfSlot(slot);
		const ghost = TokenGhost.create({
			player,
			isEnemy: team === 1,
			teamColor: editor.getDocument().teams[team].color,
			scale: camera.scale,
			pixelOrigin: [rect.left, rect.top],
		});
		/** Over the map the ghost sits exactly where the token will be dropped, on whole map pixels. */
		const dropPointOf = (pointer: Point) => {
			const mapPoint = clientToMap(pointer);
			if (!mapPoint) return { mapPoint: null, ghostCenter: pointer };

			const rounded: Point = [Math.round(mapPoint[0]), Math.round(mapPoint[1])];
			return {
				mapPoint: rounded,
				ghostCenter: [
					rect.left + camera.x + rounded[0] * camera.scale,
					rect.top + camera.y + rounded[1] * camera.scale,
				] as Point,
			};
		};
		ghost.moveTo(dropPointOf(clientPoint).ghostCenter);
		const previousCursor = document.documentElement.style.cursor;
		document.documentElement.style.cursor = "grabbing";

		const onMove = (event: PointerEvent) =>
			ghost.moveTo(dropPointOf([event.clientX, event.clientY]).ghostCenter);
		const onEnd = (event: PointerEvent) => {
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onEnd);
			window.removeEventListener("pointercancel", onEnd);
			document.documentElement.style.cursor = previousCursor;

			const position =
				event.type === "pointerup"
					? dropPointOf([event.clientX, event.clientY]).mapPoint
					: null;
			editor.apply(
				PlanCommands.placePlayer(
					editor.getDocument(),
					slot,
					position ?? undefined,
				),
			);
			editor.endGroup();
			// the token layer draws in the next animation frame, the ghost goes in that same frame
			requestAnimationFrame(() => ghost.destroy());
		};

		window.addEventListener("pointermove", onMove);
		window.addEventListener("pointerup", onEnd);
		window.addEventListener("pointercancel", onEnd);
	};

	return {
		fitView,
		centerOn: (point) => {
			if (PlanCamera.isFitted(camera, viewport())) return;
			setCamera(PlanCamera.centerOn(camera, viewport(), point));
		},
		cancelGesture: pointerInput.cancelToolGesture,
		editText: (id) => textEditor?.openExisting(id),
		dragNewPlayer,
		setMapShown: (shown) => {
			isMapShown = shown;
			mapImage.visible(shown);
			zones.setShown(shown);
			marks.setShown(shown);
			tower.setShown(shown);
			rainmakerCount.setShown(shown);
			rainmaker.setShown(shown);
			clams.setShown(shown);
			loadMap();
		},
		setCalloutsShown: callouts.setShown,
		setRainmakerCountTeam: rainmakerCount.setTeam,
		towerPoint: tower.towerPoint,
		setClamSpawnsShown: clams.setSpawnsShown,
		whenMapLoaded: () => mapLoaded,
		exportImage: async () => {
			textEditor?.close();
			view.settle();
			await mapLoaded;
			await zones.ready();
			await marks.ready;
			await tower.ready;
			await rainmaker.ready;
			await rainmakerCount.ready();
			await callouts.ready();
			await TokenLook.imagesLoaded();

			const bounds = exportedBox(
				PlanMap.boundsOf(mapKey),
				drawings?.extent() ?? null,
			);
			overlayLayer.visible(false);
			stage.scale({ x: 1, y: 1 });
			stage.position({ x: -bounds.x, y: -bounds.y });
			let image: HTMLCanvasElement;
			try {
				image = stage.toCanvas({
					x: 0,
					y: 0,
					width: bounds.width,
					height: bounds.height,
					pixelRatio: 1,
				});
			} finally {
				stage.scale({ x: camera.scale, y: camera.scale });
				stage.position({ x: camera.x, y: camera.y });
				overlayLayer.visible(true);
			}

			return new Promise((resolve, reject) =>
				image.toBlob(
					(blob) =>
						blob ? resolve(blob) : reject(new Error("Empty plan image")),
					"image/png",
				),
			);
		},
		destroy: () => {
			isDestroyed = true;
			unsubscribe();
			unsubscribeTools();
			unsubscribeSelection();
			resizeObserver.disconnect();
			pointerInput.remove();
			container.removeEventListener("pointerdown", settleView, {
				capture: true,
			});
			container.removeEventListener("wheel", settleView, { capture: true });
			container.removeEventListener("dblclick", onDoubleClick);
			container.removeEventListener("contextmenu", onDrawingContextMenu);
			container.removeEventListener("pointerdown", onTouchDown);
			container.removeEventListener(
				"pointermove",
				drawingLongPress.pointerMove,
			);
			container.removeEventListener("pointerup", onTouchEnd);
			container.removeEventListener("pointercancel", onTouchEnd);
			container.removeEventListener("pointermove", onHover);
			container.removeEventListener("pointerleave", onHoverEnd);
			drawingLongPress.cancel();
			textEditor?.destroy();
			drawings?.destroy();
			ink.destroy();
			zones.destroy();
			marks.destroy();
			tower.destroy();
			rainmaker.destroy();
			rainmakerCount.destroy();
			clams.destroy();
			callouts.destroy();
			radiusLayer.destroy();
			markerLayer.destroy();
			tokenLayer.destroy();
			aimLayer.destroy();
			view.destroy();
			stage.destroy();
		},
	};
}

/** The map's bounds grown to take in the drawings beside the map. */
function exportedBox(bounds: Box, drawingsExtent: Box | null): Box {
	if (!drawingsExtent) return bounds;

	const left = Math.min(bounds.x, drawingsExtent.x);
	const top = Math.min(bounds.y, drawingsExtent.y);
	const right = Math.max(
		bounds.x + bounds.width,
		drawingsExtent.x + drawingsExtent.width,
	);
	const bottom = Math.max(
		bounds.y + bounds.height,
		drawingsExtent.y + drawingsExtent.height,
	);
	return {
		x: Math.floor(left),
		y: Math.floor(top),
		width: Math.ceil(right - left),
		height: Math.ceil(bottom - top),
	};
}

/** The image at the url once it has loaded, `null` when it fails to. */
function loadImage(url: string) {
	return new Promise<HTMLImageElement | null>((resolve) => {
		const image = new window.Image();
		image.crossOrigin = "anonymous";
		image.onload = () => resolve(image);
		image.onerror = () => resolve(null);
		image.src = url;
	});
}

/**
 * Fetches the files of the other layouts the plan's stage has in its mode, so that a skip to the
 * next phase finds them loaded and changes the map at once.
 */
function preloadPhases(document: PlanDocument) {
	const { stageId, objective } = document;
	const phases = [undefined, ...PlanMap.variantsOf(stageId, objective.mode)];
	for (const variant of phases) {
		if (variant === document.variant) continue;

		const key = PlanMap.keyOf({ stageId, mode: objective.mode, variant });
		if (!PlanMap.cutoutOf(key)) continue;

		void loadImage(plannerCutoutUrl(key));
		void loadImage(plannerInkMaskUrl(key));
		void PlanMap.loadData(key)
			.then((data) => {
				for (const [index, zone] of (data?.zones ?? []).entries()) {
					if (zone.hatching) void loadImage(plannerZoneHatchingUrl(key, index));
				}
			})
			.catch(() => {});
	}
}

/** The map's cutout, where it goes and its mask of what ink can colour; the whole MINI render and no mask for a map without a cutout. */
function mapImageOf(document: PlanDocument) {
	const key = PlanMap.keyOfPlan(document);
	const cutout = PlanMap.cutoutOf(key);
	if (cutout) {
		return {
			url: plannerCutoutUrl(key),
			box: cutout,
			inkMaskUrl: plannerInkMaskUrl(key),
		};
	}

	return {
		url: stageMinimapImageUrlWithEnding({
			stageId: document.stageId,
			mode: document.objective.mode,
			style: "MINI",
			waterLevel: document.variant === "lowTide" ? "down" : "up",
		}),
		box: PlanMap.boundsOf(key),
		inkMaskUrl: null,
	};
}

/**
 * Wheel zooms around the pointer, two pointers pinch and pan, and so do Space held or the middle
 * mouse button with one. Any other press with the left button or one finger goes to the tool in
 * hand (unless `startToolGesture` leaves it to Konva, e.g. to drag a token); a second finger
 * landing during it cancels it and pinches instead. The right button is left to context menus.
 */
function listenToPointerInput({
	container,
	getCamera,
	setCamera,
	viewport,
	toolCursor,
	startToolGesture,
}: {
	container: HTMLDivElement;
	getCamera: () => PlanCamera.Camera;
	setCamera: (camera: PlanCamera.Camera) => void;
	viewport: () => PlanCamera.Viewport;
	/** The cursor of the tool in hand. */
	toolCursor: () => string;
	/** The tool's gesture for a press at a container point, `null` to leave the press to Konva. */
	startToolGesture: (
		point: Point,
		event: PointerEvent,
	) => DrawingTools.Gesture | null;
}) {
	/** Pointers panning or pinching the camera, by pointer id. */
	const panPointers = new Map<number, Point>();
	let toolPress: {
		pointerId: number;
		gesture: DrawingTools.Gesture;
		last: Point;
	} | null = null;
	let spaceHeld = false;

	container.style.touchAction = "none";

	const updateCursor = () => {
		container.style.cursor =
			panPointers.size > 0 ? "grabbing" : spaceHeld ? "grab" : toolCursor();
	};

	const cancelToolGesture = () => {
		if (!toolPress) return false;

		toolPress.gesture.cancel();
		toolPress = null;
		return true;
	};

	const onWheel = (event: WheelEvent) => {
		event.preventDefault();

		const deltaY =
			event.deltaMode === WheelEvent.DOM_DELTA_LINE
				? event.deltaY * WHEEL_LINE_HEIGHT_PX
				: event.deltaY;
		const speed = event.ctrlKey ? PINCH_WHEEL_ZOOM_SPEED : WHEEL_ZOOM_SPEED;

		setCamera(
			PlanCamera.zoomAt(
				getCamera(),
				viewport(),
				localPoint(container, event),
				Math.exp(-deltaY * speed),
			),
		);
	};

	const onPointerDown = (event: PointerEvent) => {
		if (event.button === RIGHT_MOUSE_BUTTON || isOnTextField(event)) return;

		const point = localPoint(container, event);
		if (toolPress) {
			if (event.pointerType !== "touch") return;

			const { pointerId, last } = toolPress;
			cancelToolGesture();
			panPointers.set(pointerId, last);
		}

		const isPanButton = event.button === MIDDLE_MOUSE_BUTTON || spaceHeld;
		if (event.button === MIDDLE_MOUSE_BUTTON) event.preventDefault();

		if (!isPanButton && panPointers.size === 0) {
			const gesture = startToolGesture(point, event);
			if (!gesture) return;

			toolPress = { pointerId: event.pointerId, gesture, last: point };
			capturePointer(container, event.pointerId);
			return;
		}

		capturePointer(container, event.pointerId);
		panPointers.set(event.pointerId, point);
		updateCursor();
	};

	const onPointerMove = (event: PointerEvent) => {
		const after = localPoint(container, event);
		if (toolPress?.pointerId === event.pointerId) {
			toolPress.last = after;
			toolPress.gesture.move(after);
			return;
		}

		const before = panPointers.get(event.pointerId);
		if (!before) return;

		const others = [...panPointers].filter(([id]) => id !== event.pointerId);
		panPointers.set(event.pointerId, after);

		if (others.length === 0) {
			setCamera(
				PlanCamera.panBy(getCamera(), viewport(), [
					after[0] - before[0],
					after[1] - before[1],
				]),
			);
			return;
		}

		const [, other] = others[0];
		const centerBefore = midpoint(before, other);
		const centerAfter = midpoint(after, other);
		const panned = PlanCamera.panBy(getCamera(), viewport(), [
			centerAfter[0] - centerBefore[0],
			centerAfter[1] - centerBefore[1],
		]);
		setCamera(
			PlanCamera.zoomAt(
				panned,
				viewport(),
				centerAfter,
				distance(after, other) / Math.max(distance(before, other), 1),
			),
		);
	};

	const onPointerEnd = (event: PointerEvent) => {
		if (toolPress?.pointerId === event.pointerId) {
			const { gesture } = toolPress;
			toolPress = null;
			if (event.type === "pointerup") {
				gesture.end(localPoint(container, event));
			} else {
				gesture.cancel();
			}
			return;
		}

		if (!panPointers.delete(event.pointerId)) return;
		updateCursor();
	};

	const onKeyDown = (event: KeyboardEvent) => {
		if (!PlanHotkeys.isPanKey(event) || Hotkeys.isForFocusedElement(event)) {
			return;
		}

		event.preventDefault();
		spaceHeld = true;
		updateCursor();
	};

	const onKeyUp = (event: KeyboardEvent) => {
		if (!PlanHotkeys.isPanKey(event)) return;

		spaceHeld = false;
		updateCursor();
	};

	const onBlur = () => {
		spaceHeld = false;
		updateCursor();
	};

	const onContextMenu = (event: MouseEvent) => {
		if (!isOnTextField(event)) event.preventDefault();
	};

	container.addEventListener("wheel", onWheel, { passive: false });
	container.addEventListener("pointerdown", onPointerDown);
	container.addEventListener("pointermove", onPointerMove);
	container.addEventListener("pointerup", onPointerEnd);
	container.addEventListener("pointercancel", onPointerEnd);
	container.addEventListener("contextmenu", onContextMenu);
	window.addEventListener("keydown", onKeyDown);
	window.addEventListener("keyup", onKeyUp);
	window.addEventListener("blur", onBlur);
	updateCursor();

	return {
		/** Whether the pointer pans whatever it is over right now. */
		isPanning: () => spaceHeld,
		updateCursor,
		/** Stops the tool's press under way, returning whether there was one. */
		cancelToolGesture,
		remove: () => {
			container.removeEventListener("wheel", onWheel);
			container.removeEventListener("pointerdown", onPointerDown);
			container.removeEventListener("pointermove", onPointerMove);
			container.removeEventListener("pointerup", onPointerEnd);
			container.removeEventListener("pointercancel", onPointerEnd);
			container.removeEventListener("contextmenu", onContextMenu);
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("keyup", onKeyUp);
			window.removeEventListener("blur", onBlur);
		},
	};
}

function boxPolygon({ x, y, width, height }: Box): Point[] {
	return [
		[x, y],
		[x + width, y],
		[x + width, y + height],
		[x, y + height],
	];
}

/** A point of the page as a point of the container. */
function localPoint(
	container: HTMLElement,
	event: Pick<MouseEvent, "clientX" | "clientY">,
): Point {
	const rect = container.getBoundingClientRect();
	return [event.clientX - rect.left, event.clientY - rect.top];
}

/** Whether the event happened in a label's text field, which handles its own pointer and menu. */
function isOnTextField(event: Event) {
	return (
		event.target instanceof HTMLElement &&
		event.target.closest("textarea") !== null
	);
}

/** Keeps the pointer's events coming while it is outside the container, unless it is already gone. */
function capturePointer(container: HTMLElement, pointerId: number) {
	try {
		container.setPointerCapture(pointerId);
	} catch {
		// released before its pointerdown reached us
	}
}

function midpoint([ax, ay]: Point, [bx, by]: Point): Point {
	return [(ax + bx) / 2, (ay + by) / 2];
}

function distance([ax, ay]: Point, [bx, by]: Point) {
	return Math.hypot(ax - bx, ay - by);
}
