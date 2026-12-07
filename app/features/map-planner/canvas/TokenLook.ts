/**
 * How a token looks: the weapon (or the special while in special and the
 * Rainmaker while carrying it, the weapon small at its bottom right), plain for team A and tinted red for team B, the enemy, with a ▼ above it while
 * selected and its status on top: greyed with a cross when dead, dimmed over
 * an ink ripple when sharking, a badge when jumping, the tower's anchor on a
 * badge when playing the tower. A state the player just
 * got (at the end of a tab switch) is slapped on: its mark comes down onto the
 * token from big to its size. Shared by the token layer and the ghost dragged
 * onto the map, so both draw exactly the same pixels. Plain Konva, no React.
 */
import Konva from "konva";
import {
	outlinedMainWeaponImageUrl,
	specialWeaponImageUrl,
} from "~/utils/urls";
import type { PlanPlayer } from "../core/PlanDocument";
import * as PlanKit from "../core/PlanKit";
import { plannerRainmakerUrl } from "../plans-urls";
import anchorUrl from "../zone-anchor.png";

/** Width and height of a token's weapon image in map coordinates. */
const TOKEN_IMAGE_SIZE = 56;
/** Grabbable area around the token's center, in map coordinates. */
const TOKEN_RADIUS = 32;
/** The ▼ above the selected token: width, height and gap to the weapon image. */
const POINTER_SIZE = { width: 20, height: 14, gap: 2, cornerRadius: 3 };
const POINTER_STROKE_WIDTH = 2;
/** How far from the token's center anything of it is drawn, in map coordinates. */
export const TOKEN_EXTENT =
	TOKEN_IMAGE_SIZE / 2 +
	POINTER_SIZE.gap +
	POINTER_SIZE.height +
	POINTER_STROKE_WIDTH;
/** How far team B's tokens are blended towards {@link ENEMY_TINT}, `0–1`. */
const ENEMY_TINT_STRENGTH = 0.5;
const ENEMY_TINT = [255, 40, 40] as const;
const DEAD_OPACITY = 0.8;
const SHARKING_OPACITY = 0.45;
/** Half the length of a dead token's cross arms along each axis. */
const CROSS_HALF_SIZE = 19;
const CROSS_COLOR = "#ef4444";
const OUTLINE_COLOR = "rgba(0, 0, 0, 0.75)";
/** The ink ripple under a sharking token: rings of these half widths, flattened to look lying on the ground. */
const RIPPLE_RADII = [18, 30];
const RIPPLE_FLATTENING = 0.38;
const RIPPLE_CENTER_Y = 18;
/** The weapon shown small at the bottom right of a token in special: its center and size. */
const WEAPON_BADGE = { x: 19, y: 19, size: 29 };
/** The jumping badge at the token's top right. */
const JUMP_BADGE = { x: 21, y: -19, radius: 11 };
/** The badge of a player on the tower at the token's top left, the anchor's height on it. */
const TOWER_BADGE = { x: -21, y: -19, radius: 12, anchorHeight: 15 };
/** A mark being slapped on starts this many times its size and see-through. */
const SLAP_START_SCALE = 1.9;
/** The share of the slap after which the mark is down, the rest being its squash by {@link SLAP_SQUASH} and back. */
const SLAP_IMPACT_AT = 0.65;
const SLAP_SQUASH = 0.12;
/** The share of the slap after which the mark is fully opaque. */
const SLAP_OPAQUE_AT = 0.3;

/** Loaded images by url, shared so a token drawn anywhere finds its image already loaded. */
const images = new Map<string, HTMLImageElement>();

/** A player as their token shows them. */
export type TokenPlayer = PlanPlayer & {
	carriesRainmaker?: boolean;
	ridesTower?: boolean;
};

/** The Konva nodes of one token, centered on (0, 0), see {@link createParts}. */
export interface TokenParts {
	/** Everything of the token, to add to a group positioned at its center. */
	nodes: Konva.Shape[];
	image: Konva.Image;
	weaponBadge: Konva.Image;
	pointer: Konva.Shape;
	cross: Konva.Shape;
	ripple: Konva.Shape;
	jumpBadge: Konva.Shape;
	towerBadge: Konva.Shape;
}

/** A token's nodes, see {@link TokenParts.nodes}. Shows nothing until {@link update}. */
export function createParts(): TokenParts {
	const pointerTipY = -TOKEN_IMAGE_SIZE / 2 - POINTER_SIZE.gap;
	const pointer = new Konva.Shape({
		sceneFunc: (context, shape) => {
			const top = pointerTipY - POINTER_SIZE.height;
			const halfWidth = POINTER_SIZE.width / 2;
			const radius = POINTER_SIZE.cornerRadius;
			context.beginPath();
			context.moveTo(0, top);
			context.arcTo(halfWidth, top, 0, pointerTipY, radius);
			context.arcTo(0, pointerTipY, -halfWidth, top, radius);
			context.arcTo(-halfWidth, top, halfWidth, top, radius);
			context.closePath();
			context.fillStrokeShape(shape);
		},
		fill: "#ffffff",
		stroke: "rgba(0, 0, 0, 0.75)",
		strokeWidth: POINTER_STROKE_WIDTH,
		lineJoin: "round",
		listening: false,
	});
	const image = new Konva.Image({
		image: undefined,
		width: TOKEN_IMAGE_SIZE,
		height: TOKEN_IMAGE_SIZE,
		offsetX: TOKEN_IMAGE_SIZE / 2,
		offsetY: TOKEN_IMAGE_SIZE / 2,
		hitFunc: (context, shape) => {
			context.beginPath();
			context.arc(
				TOKEN_IMAGE_SIZE / 2,
				TOKEN_IMAGE_SIZE / 2,
				TOKEN_RADIUS,
				0,
				Math.PI * 2,
			);
			context.closePath();
			context.fillStrokeShape(shape);
		},
	});

	const weaponBadge = new Konva.Image({
		image: undefined,
		x: WEAPON_BADGE.x,
		y: WEAPON_BADGE.y,
		width: WEAPON_BADGE.size,
		height: WEAPON_BADGE.size,
		offsetX: WEAPON_BADGE.size / 2,
		offsetY: WEAPON_BADGE.size / 2,
		listening: false,
		visible: false,
	});

	const cross = new Konva.Shape({
		sceneFunc: (context) => {
			context.beginPath();
			context.moveTo(-CROSS_HALF_SIZE, -CROSS_HALF_SIZE);
			context.lineTo(CROSS_HALF_SIZE, CROSS_HALF_SIZE);
			context.moveTo(CROSS_HALF_SIZE, -CROSS_HALF_SIZE);
			context.lineTo(-CROSS_HALF_SIZE, CROSS_HALF_SIZE);
			context.lineCap = "round";
			context.strokeStyle = OUTLINE_COLOR;
			context.lineWidth = 9;
			context.stroke();
			context.strokeStyle = CROSS_COLOR;
			context.lineWidth = 5;
			context.stroke();
		},
		listening: false,
		visible: false,
	});
	const ripple = new Konva.Shape({
		y: RIPPLE_CENTER_Y,
		sceneFunc: (context, shape) => {
			context.beginPath();
			for (const radius of RIPPLE_RADII) {
				context.moveTo(radius, 0);
				context.ellipse(
					0,
					0,
					radius,
					radius * RIPPLE_FLATTENING,
					0,
					0,
					Math.PI * 2,
				);
			}
			context.strokeShape(shape);
		},
		strokeWidth: 3,
		listening: false,
		visible: false,
	});
	const jumpBadge = new Konva.Shape({
		x: JUMP_BADGE.x,
		y: JUMP_BADGE.y,
		sceneFunc: (context, shape) => {
			context.beginPath();
			context.arc(0, 0, JUMP_BADGE.radius, 0, Math.PI * 2);
			context.closePath();
			context.fillStrokeShape(shape);

			context.beginPath();
			for (const chevronY of [-1, 4]) {
				context.moveTo(-4.5, chevronY);
				context.lineTo(0, chevronY - 4.5);
				context.lineTo(4.5, chevronY);
			}
			context.lineCap = "round";
			context.lineJoin = "round";
			context.strokeStyle = "#ffffff";
			context.lineWidth = 2.25;
			context.stroke();
		},
		stroke: OUTLINE_COLOR,
		strokeWidth: 1.5,
		listening: false,
		visible: false,
	});

	const towerBadge = new Konva.Shape({
		x: TOWER_BADGE.x,
		y: TOWER_BADGE.y,
		sceneFunc: (context, shape) => {
			context.beginPath();
			context.arc(0, 0, TOWER_BADGE.radius, 0, Math.PI * 2);
			context.closePath();
			context.fillStrokeShape(shape);

			const anchor = loadImage(anchorUrl);
			if (!anchor.complete || anchor.naturalWidth === 0) return;
			const height = TOWER_BADGE.anchorHeight;
			const width = (anchor.naturalWidth / anchor.naturalHeight) * height;
			context.drawImage(anchor, -width / 2, -height / 2, width, height);
		},
		stroke: OUTLINE_COLOR,
		strokeWidth: 1.5,
		listening: false,
		visible: false,
	});

	return {
		nodes: [ripple, image, weaponBadge, cross, jumpBadge, towerBadge, pointer],
		image,
		weaponBadge,
		pointer,
		cross,
		ripple,
		jumpBadge,
		towerBadge,
	};
}

/**
 * Shows the player's image, tinted for the enemy, its status and the ▼ when selected. Returns
 * an image element still loading, to listen for its `load` and update again.
 */
export function update(
	parts: TokenParts,
	{
		player,
		isEnemy,
		isSelected,
		teamColor,
		slap,
	}: {
		player: TokenPlayer;
		isEnemy: boolean;
		isSelected: boolean;
		/** `#rrggbb` of the player's team, for the ripple and the badge. */
		teamColor: string;
		/**
		 * The player as the token showed them until now and how far (0–1) what they got since is in
		 * being slapped on: the mark of a new status, the special's icon, the Rainmaker, the tower's
		 * badge, another weapon.
		 */
		slap?: { previous: TokenPlayer; progress: number };
	},
): HTMLImageElement | null {
	const isDead = player.status === "dead";
	const carriesRainmaker = player.carriesRainmaker ?? false;
	const gotStatus = (status: PlanPlayer["status"]) =>
		player.status === status && slap?.previous.status !== status;
	const gotImage =
		slap !== undefined &&
		(slap.previous.weaponId !== player.weaponId ||
			(player.specialActive && !slap.previous.specialActive) ||
			(carriesRainmaker && !slap.previous.carriesRainmaker));
	const land = (node: Konva.Shape, isSlapped: boolean, restingOpacity = 1) => {
		const look =
			isSlapped && slap ? slapLook(slap.progress) : { scale: 1, opacity: 1 };
		node.scale({ x: look.scale, y: look.scale });
		node.opacity(restingOpacity * look.opacity);
	};

	parts.pointer.visible(isSelected);
	parts.cross.visible(isDead);
	land(parts.cross, gotStatus("dead"));
	parts.ripple.visible(player.status === "sharking");
	parts.ripple.stroke(teamColor);
	land(parts.ripple, gotStatus("sharking"));
	parts.jumpBadge.visible(player.status === "jumping");
	parts.jumpBadge.fill(teamColor);
	land(parts.jumpBadge, gotStatus("jumping"));
	const ridesTower = player.ridesTower ?? false;
	parts.towerBadge.visible(ridesTower);
	parts.towerBadge.fill(teamColor);
	land(
		parts.towerBadge,
		ridesTower && slap !== undefined && !slap.previous.ridesTower,
	);
	const opacity = isDead
		? DEAD_OPACITY
		: player.status === "sharking"
			? SHARKING_OPACITY
			: 1;
	land(parts.image, gotImage, opacity);
	const hasBadge = carriesRainmaker || player.specialActive;
	parts.weaponBadge.visible(hasBadge);
	parts.weaponBadge.opacity(opacity);

	const weaponUrl = `${outlinedMainWeaponImageUrl(player.weaponId)}.avif`;
	const loading = showImage(parts.image, {
		url: carriesRainmaker
			? plannerRainmakerUrl()
			: player.specialActive
				? `${specialWeaponImageUrl(PlanKit.specialOf(player.weaponId))}.avif`
				: weaponUrl,
		isEnemy,
		isDead,
	});
	const badgeLoading = hasBadge
		? showImage(parts.weaponBadge, { url: weaponUrl, isEnemy, isDead })
		: null;
	const anchor = ridesTower ? loadImage(anchorUrl) : null;
	const anchorLoading = anchor && !anchor.complete ? anchor : null;
	return loading ?? badgeLoading ?? anchorLoading;
}

/** The image at `url`, loaded once and shared by everything drawn on a canvas, CORS-enabled so the canvas stays readable. */
export function loadImage(url: string) {
	const cached = images.get(url);
	if (cached) return cached;

	const image = new window.Image();
	image.crossOrigin = "anonymous";
	image.src = url;
	images.set(url, image);
	return image;
}

/** Settles once every image asked for so far has loaded or failed, e.g. before the canvas is exported. */
export function imagesLoaded() {
	return Promise.all(
		[...images.values()].map((image) =>
			image.complete
				? null
				: new Promise<void>((resolve) => {
						image.addEventListener("load", () => resolve(), { once: true });
						image.addEventListener("error", () => resolve(), { once: true });
					}),
		),
	);
}

/**
 * How big and how opaque a mark is `progress` (0–1) into being slapped on: it comes down faster
 * and faster from {@link SLAP_START_SCALE}, hits, squashes a little and springs back.
 */
function slapLook(progress: number) {
	const opacity = Math.min(progress / SLAP_OPAQUE_AT, 1);
	if (progress < SLAP_IMPACT_AT) {
		const fall = (progress / SLAP_IMPACT_AT) ** 3;

		return { scale: SLAP_START_SCALE + (1 - SLAP_START_SCALE) * fall, opacity };
	}

	const rebound = (progress - SLAP_IMPACT_AT) / (1 - SLAP_IMPACT_AT);
	return { scale: 1 - SLAP_SQUASH * Math.sin(Math.PI * rebound), opacity };
}

/** Puts the image on the node, greyed and tinted as asked, unless it already shows that. */
function showImage(
	node: Konva.Image,
	{ url, isEnemy, isDead }: { url: string; isEnemy: boolean; isDead: boolean },
) {
	const image = loadImage(url);
	if (!image.complete || image.naturalWidth === 0) return image;

	const shownKey = `${url}|${isEnemy}|${isDead}`;
	if (node.getAttr("shownKey") === shownKey) return null;
	node.setAttr("shownKey", shownKey);

	node.image(image);
	const filters = [
		...(isDead ? [Konva.Filters.Grayscale] : []),
		...(isEnemy ? [enemyTint] : []),
	];
	node.filters(filters);
	if (filters.length > 0) {
		node.cache({ pixelRatio: image.naturalWidth / node.width() });
	} else {
		node.clearCache();
	}
	return null;
}

function enemyTint(imageData: ImageData) {
	const { data } = imageData;
	for (let index = 0; index < data.length; index += 4) {
		for (let channel = 0; channel < 3; channel++) {
			data[index + channel] =
				data[index + channel] * (1 - ENEMY_TINT_STRENGTH) +
				ENEMY_TINT[channel] * ENEMY_TINT_STRENGTH;
		}
	}
}
