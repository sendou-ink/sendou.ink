import clsx from "clsx";
import * as React from "react";
import styles from "./WaveLogo.module.css";
import type { WaveLogoGeometry } from "./wave-logo-types";

const INK_CLASS_NAMES = { a: styles.inkA, b: styles.inkB };
const FALLBACK_EASING = "ease-in";

// an unswept line is hidden outright: a zero length dash with a round cap can render as a dot
const SWEEP_KEYFRAMES: Keyframe[] = [
	{ strokeDashoffset: 1, visibility: "hidden" },
	{ strokeDashoffset: 0, visibility: "visible" },
];

// visible from the moment it starts
const FLIP_KEYFRAMES: Keyframe[] = [
	{ visibility: "hidden" },
	{ visibility: "visible" },
];

const TAKEOVER_KEYFRAMES = {
	sweep: SWEEP_KEYFRAMES,
	flip: FLIP_KEYFRAMES,
};

/**
 * The wave logo drawn from a built geometry (the logo generator's), as a square tile `size` px wide, or as wide as
 * its class makes it without one. With `heightWithoutTile` it is the S and the word alone at that height in px, on
 * whatever is behind them, whenever the mark can do without its tile (the lines only fill the text); a light page
 * then gets the pair's darker inks. Hovering it has the top ink take over unless `isStatic`: the other ink's lines
 * one at a time, then after a short pause a solid word all at once. Leaving snaps it back at once.
 */
export function WaveLogo({
	geometry,
	size,
	heightWithoutTile,
	isStatic = false,
	className,
	style,
}: {
	geometry: WaveLogoGeometry;
	size?: number;
	heightWithoutTile?: number;
	isStatic?: boolean;
	className?: string;
	style?: React.CSSProperties;
}) {
	const svgRef = React.useRef<SVGSVGElement>(null);
	const textClipId = React.useId();
	const inkTextClipId = React.useId();
	const takeoverRef = React.useRef<Animation[]>([]);

	const { min, side } = geometry.viewBox;
	const { glyph, inkText, inkTextCover } = geometry;
	const markBox = heightWithoutTile === undefined ? null : geometry.markBox;
	const linesClipPath = geometry.isWavesInText
		? `url(#${textClipId})`
		: undefined;
	const marks = [
		{
			key: "s",
			d: glyph.d,
			transform: `translate(${glyph.x} ${glyph.y}) scale(${glyph.scale})`,
			gapStrokeWidth: geometry.gapStrokeWidth / glyph.scale,
		},
		...(inkText
			? [
					{
						key: "ink",
						d: inkText.d,
						transform: `translate(${inkText.x} ${inkText.y}) scale(${inkText.scale})`,
						gapStrokeWidth: geometry.gapStrokeWidth / inkText.scale,
					},
				]
			: []),
	];

	const handlePointerEnter = () => {
		if (!svgRef.current) return;

		cancelTakeover(takeoverRef.current);
		takeoverRef.current = startTakeover(svgRef.current, geometry.takeover);
	};

	const handlePointerLeave = () => {
		cancelTakeover(takeoverRef.current);
		takeoverRef.current = [];
	};

	return (
		<span
			className={clsx(markBox ? styles.mark : styles.tile, className)}
			style={
				{
					"--wave-ink-a": geometry.inks.a,
					"--wave-ink-b": geometry.inks.b,
					"--wave-ink-a-on-light": geometry.inksOnLight.a,
					"--wave-ink-b-on-light": geometry.inksOnLight.b,
					...(markBox && heightWithoutTile
						? { width: (heightWithoutTile * markBox.width) / markBox.height }
						: {
								"--wave-tile-radius": `${geometry.tileRadius}%`,
								"--wave-tile-background": geometry.background,
								width: size,
							}),
					...style,
				} as React.CSSProperties
			}
			data-without-tile={markBox ? "" : undefined}
			onPointerEnter={isStatic ? undefined : handlePointerEnter}
			onPointerLeave={isStatic ? undefined : handlePointerLeave}
		>
			<svg
				ref={svgRef}
				className={styles.svg}
				viewBox={
					markBox
						? `${markBox.x} ${markBox.y} ${markBox.width} ${markBox.height}`
						: `${min} ${min} ${side} ${side}`
				}
				aria-hidden="true"
			>
				{geometry.isWavesInText ? (
					<clipPath id={textClipId}>
						{marks
							.filter((mark) => mark.key === "s" || !inkTextCover)
							.map((mark) => (
								<path key={mark.key} d={mark.d} transform={mark.transform} />
							))}
					</clipPath>
				) : null}
				<g
					fill="none"
					strokeWidth={geometry.strokeWidth}
					strokeLinecap="round"
					strokeMiterlimit={geometry.miterLimit}
					clipPath={linesClipPath}
				>
					{geometry.segments.map((segment) => (
						<path
							key={segment.key}
							className={INK_CLASS_NAMES[segment.ink]}
							d={segment.d}
							strokeWidth={segment.strokeWidth}
						/>
					))}
					{geometry.segments.map((segment) =>
						isStatic || segment.takeoverStep === null ? null : (
							<path
								key={`${segment.key}-sweep`}
								className={clsx(styles.sweep, INK_CLASS_NAMES.a)}
								d={segment.d}
								strokeWidth={segment.strokeWidth}
								pathLength={1}
								data-takeover="sweep"
								data-step={segment.takeoverStep}
							/>
						),
					)}
				</g>
				{inkText && inkTextCover ? (
					<>
						<clipPath id={inkTextClipId}>
							<path
								d={inkText.d}
								transform={`translate(${inkText.x} ${inkText.y}) scale(${inkText.scale})`}
							/>
						</clipPath>
						<g clipPath={`url(#${inkTextClipId})`} fill="none">
							<path
								className={INK_CLASS_NAMES.b}
								d={inkTextCover.d}
								strokeWidth={inkTextCover.strokeWidth}
							/>
							{isStatic ? null : (
								<path
									className={clsx(styles.flip, INK_CLASS_NAMES.a)}
									d={inkTextCover.d}
									strokeWidth={inkTextCover.strokeWidth}
									data-takeover="flip"
									data-step={inkTextCover.takeoverStep}
								/>
							)}
						</g>
					</>
				) : null}
				{geometry.isWavesInText
					? null
					: marks.map((mark) => (
							<path
								key={mark.key}
								d={mark.d}
								transform={mark.transform}
								fill="none"
								stroke={geometry.background}
								strokeWidth={mark.gapStrokeWidth}
								strokeLinejoin="round"
							/>
						))}
				{geometry.isWavesInText
					? null
					: marks.map((mark) => (
							<path
								key={mark.key}
								d={mark.d}
								transform={mark.transform}
								fill={geometry.sColor}
							/>
						))}
			</svg>
		</span>
	);
}

function startTakeover(
	svg: SVGSVGElement,
	timing: WaveLogoGeometry["takeover"],
) {
	const parts = [...svg.querySelectorAll<SVGPathElement>("[data-takeover]")];
	const isInstant = window.matchMedia(
		"(prefers-reduced-motion: reduce)",
	).matches;
	const duration = isInstant ? 0 : timing.duration;
	const stagger = isInstant ? 0 : timing.stagger;
	const easing = CSS.supports("transition-timing-function", timing.easing)
		? timing.easing
		: FALLBACK_EASING;

	return parts.map((part) => {
		const kind = part.dataset.takeover as keyof typeof TAKEOVER_KEYFRAMES;

		return part.animate(TAKEOVER_KEYFRAMES[kind], {
			duration,
			delay: Number(part.dataset.step) * (duration + stagger),
			easing,
			fill: "both",
		});
	});
}

// straight back to the mark at rest, nothing is played backwards
function cancelTakeover(animations: Animation[]) {
	for (const animation of animations) {
		animation.cancel();
	}
}
