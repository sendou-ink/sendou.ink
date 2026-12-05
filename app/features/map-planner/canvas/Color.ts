/**
 * Colours as the canvas draws them.
 */

/** A `#rrggbb` colour as `rgba()` with the given opacity. */
export function withAlpha(hexColor: string, alpha: number) {
	const value = Number.parseInt(hexColor.slice(1), 16);

	return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}
