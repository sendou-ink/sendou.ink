/**
 * Avatar accessories: seasonal decorations (e.g. a Santa hat) a user can opt in to wearing on their
 * avatar during the accessory's yearly availability window. The user places the accessory's picture
 * themselves; the placement is turned into a box on the avatar ({@link layerBox}) that both the
 * editor preview and the server compositing the decorated avatar image draw the picture in, so the
 * two always match. The decorated avatar expires when the window ends.
 */

export const AVATAR_ACCESSORY_IDS = ["SANTA_HAT"] as const;
export type AvatarAccessoryId = (typeof AVATAR_ACCESSORY_IDS)[number];

/** Where the accessory sits on the avatar, positions and width as fractions of the avatar's side. */
export interface Placement {
	/** Horizontal position of the accessory's center, 0 = left edge, 1 = right edge. */
	x: number;
	/** Vertical position of the accessory's center, 0 = top edge, 1 = bottom edge. */
	y: number;
	width: number;
	/** Clockwise, degrees. */
	rotation: number;
	/** Mirrored horizontally. */
	flipped: boolean;
}

export const MIN_WIDTH = 0.2;
export const MAX_WIDTH = 1.4;
export const MAX_ROTATION = 180;

/** Inclusive month (1-12) and day, in UTC. A window whose `from` is after `until` spans New Year. */
interface YearlyWindow {
	from: { month: number; day: number };
	until: { month: number; day: number };
}

const ACCESSORIES: Record<
	AvatarAccessoryId,
	{
		/** Pixel size of the accessory's picture, only its aspect ratio matters. */
		imageSize: { width: number; height: number };
		window: YearlyWindow;
		defaultPlacement: Placement;
	}
> = {
	SANTA_HAT: {
		imageSize: { width: 640, height: 421 },
		window: { from: { month: 12, day: 1 }, until: { month: 12, day: 25 } },
		defaultPlacement: {
			x: 0.5,
			y: 0.2,
			width: 0.9,
			rotation: 0,
			flipped: false,
		},
	},
};

/** Side of the coordinate space {@link layerSvg} draws in. */
const LAYER_SIZE = 1000;

export function availableAt(time: Temporal.Instant): AvatarAccessoryId[] {
	const date = utcDate(time);

	return AVATAR_ACCESSORY_IDS.filter((id) =>
		isWithinWindow(ACCESSORIES[id].window, date),
	);
}

/** When an accessory put on at `time` stops showing: the end of its availability window that `time` is in. */
export function expiresAt(
	id: AvatarAccessoryId,
	time: Temporal.Instant,
): Temporal.Instant {
	const date = utcDate(time);
	const { from, until } = ACCESSORIES[id].window;
	const spansNewYear = monthDayValue(from) > monthDayValue(until);
	const endsNextYear =
		spansNewYear && monthDayValue(date) >= monthDayValue(from);

	return Temporal.PlainDate.from({
		year: endsNextYear ? date.year + 1 : date.year,
		...until,
	})
		.add({ days: 1 })
		.toZonedDateTime("UTC")
		.toInstant();
}

/** Starting placement of an accessory in the editor, roughly on top of a centered head. */
export function defaultPlacement(id: AvatarAccessoryId): Placement {
	return { ...ACCESSORIES[id].defaultPlacement };
}

/** `placement` with every value moved within its allowed range and rotation normalized to -180..180. */
export function clampPlacement(placement: Placement): Placement {
	return {
		x: clamp(placement.x, 0, 1),
		y: clamp(placement.y, 0, 1),
		width: clamp(placement.width, MIN_WIDTH, MAX_WIDTH),
		rotation: normalizeRotation(placement.rotation),
		flipped: placement.flipped,
	};
}

/**
 * Box the accessory's picture is drawn in, as fractions of the avatar's side: its top left corner and
 * size before rotating, then turned `rotation` degrees clockwise around its center (and mirrored
 * horizontally when `flipped`).
 */
export function layerBox(id: AvatarAccessoryId, placement: Placement) {
	const { imageSize } = ACCESSORIES[id];
	const { x, y, width, rotation, flipped } = clampPlacement(placement);
	const height = (width * imageSize.height) / imageSize.width;

	return {
		left: x - width / 2,
		top: y - height / 2,
		width,
		height,
		rotation,
		flipped,
	};
}

/**
 * Transparent square SVG `sizePx` wide with the accessory's picture (`imageHref`, a PNG data URL so
 * the SVG is self-contained) drawn at `placement`, meant to be laid over an avatar of the same size.
 * Parts of the accessory outside the avatar are cut off.
 */
export function layerSvg({
	id,
	placement,
	sizePx,
	imageHref,
}: {
	id: AvatarAccessoryId;
	placement: Placement;
	sizePx: number;
	imageHref: string;
}) {
	const box = layerBox(id, placement);
	const centerX = round((box.left + box.width / 2) * LAYER_SIZE);
	const centerY = round((box.top + box.height / 2) * LAYER_SIZE);

	const transform = [
		`translate(${centerX} ${centerY})`,
		`rotate(${round(box.rotation)})`,
		`scale(${box.flipped ? -1 : 1} 1)`,
		`translate(${-centerX} ${-centerY})`,
	].join(" ");

	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${LAYER_SIZE} ${LAYER_SIZE}" width="${sizePx}" height="${sizePx}"><image href="${imageHref}" x="${round(box.left * LAYER_SIZE)}" y="${round(box.top * LAYER_SIZE)}" width="${round(box.width * LAYER_SIZE)}" height="${round(box.height * LAYER_SIZE)}" preserveAspectRatio="none" transform="${transform}"/></svg>`;
}

function isWithinWindow(
	{ from, until }: YearlyWindow,
	date: Temporal.PlainDate,
) {
	const value = monthDayValue(date);
	const fromValue = monthDayValue(from);
	const untilValue = monthDayValue(until);

	if (fromValue <= untilValue) {
		return value >= fromValue && value <= untilValue;
	}

	return value >= fromValue || value <= untilValue;
}

function utcDate(time: Temporal.Instant) {
	return time.toZonedDateTimeISO("UTC").toPlainDate();
}

function monthDayValue({ month, day }: { month: number; day: number }) {
	return month * 100 + day;
}

function normalizeRotation(rotation: number) {
	const normalized = ((((rotation + 180) % 360) + 360) % 360) - 180;
	return normalized === -180 ? 180 : normalized;
}

function clamp(value: number, min: number, max: number) {
	return Math.min(max, Math.max(min, value));
}

function round(value: number) {
	return Math.round(value * 1000) / 1000;
}
