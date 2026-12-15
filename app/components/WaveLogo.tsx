import clsx from "clsx";
import * as React from "react";
import styles from "./WaveLogo.module.css";
import * as WaveLogoSinking from "./WaveLogoSinking";
import type { WaveLogoGeometry } from "./wave-logo-types";

const INK_CLASS_NAMES = { a: styles.inkA, b: styles.inkB };
const RISE_DURATION_MS = 1400;
const RISE_EASING = "cubic-bezier(0.45, 0, 0.55, 1)";
const DARKENING_DURATION_MS = 2400;
const DARKENING_EASING = "ease-in-out";

// where across the logo a flake falls and how big it is, both as fractions of the logo's width, how long one fall
// takes and how far into it the flake is when the page loads
const SNOWFLAKES = [
	{ x: 0.1, radius: 0.042, fallMs: 5200, phase: 0.05 },
	{ x: 0.62, radius: 0.034, fallMs: 6400, phase: 0.4 },
	{ x: 0.34, radius: 0.05, fallMs: 5800, phase: 0.7 },
	{ x: 0.86, radius: 0.038, fallMs: 6800, phase: 0.15 },
	{ x: 0.22, radius: 0.03, fallMs: 4800, phase: 0.55 },
	{ x: 0.74, radius: 0.046, fallMs: 6000, phase: 0.85 },
	{ x: 0.48, radius: 0.036, fallMs: 5400, phase: 0.28 },
	{ x: 0.94, radius: 0.04, fallMs: 6600, phase: 0.62 },
];

/** What a season puts on the wave logo, in place of its geometry's inks and on top of it. */
export interface WaveLogoDress {
	inks: WaveLogoGeometry["inks"];
	inksOnLight: WaveLogoGeometry["inksOnLight"];
	/** What ink B darkens toward when the logo sinks, when not the usual deep blue. */
	deepInk?: string;
	/** Whether snow falls over the logo, all the time. */
	hasSnowfall: boolean;
}

/**
 * The wave logo drawn from a built geometry (the logo generator's), as a square tile `size` px wide, or as wide as
 * its class makes it without one. With `heightWithoutTile` it is the S and the word alone at that height in px, on
 * whatever is behind them, whenever the mark can do without its tile (the lines only fill the text); a light page
 * then gets the pair's darker inks. Hovering it sinks it unless `isStatic`: the bottom ink rises to the top with
 * its wave travelling to the right, then slowly turns darker. Leaving snaps it back at once. A `dress` changes
 * its inks and can have snow fall over it.
 */
export function WaveLogo({
	geometry,
	size,
	heightWithoutTile,
	isStatic = false,
	dress,
	className,
	style,
}: {
	geometry: WaveLogoGeometry;
	size?: number;
	heightWithoutTile?: number;
	isStatic?: boolean;
	dress?: WaveLogoDress;
	className?: string;
	style?: React.CSSProperties;
}) {
	const svgRef = React.useRef<SVGSVGElement>(null);
	const textClipId = React.useId();
	const inkTextClipId = React.useId();
	const linesId = React.useId();
	const repeatClipId = React.useId();
	const sinkingRef = React.useRef<Animation[]>([]);

	const { min, side } = geometry.viewBox;
	const { glyph, inkText, inkTextCover } = geometry;
	const inks = dress?.inks ?? geometry.inks;
	const inksOnLight = dress?.inksOnLight ?? geometry.inksOnLight;
	const markBox = heightWithoutTile === undefined ? null : geometry.markBox;
	const linesClipPath = geometry.isWavesInText
		? `url(#${textClipId})`
		: undefined;
	const marks = [
		{
			key: "s",
			d: glyph.d,
			transform: `translate(${glyph.x} ${glyph.y}) scale(${glyph.scale})`,
			scale: glyph.scale,
		},
		...(inkText
			? [
					{
						key: "ink",
						d: inkText.d,
						transform: `translate(${inkText.x} ${inkText.y}) scale(${inkText.scale})`,
						scale: inkText.scale,
					},
				]
			: []),
	];

	const sinking = isStatic ? null : WaveLogoSinking.motion(geometry);
	const snowflakes = dress?.hasSnowfall
		? snowflakesOver(markBox ?? { x: min, y: min, width: side, height: side })
		: [];

	const handlePointerEnter = () => {
		if (!svgRef.current || !sinking) return;

		cancelSinking(sinkingRef.current);
		sinkingRef.current = startSinking(svgRef.current, sinking);
	};

	const handlePointerLeave = () => {
		cancelSinking(sinkingRef.current);
		sinkingRef.current = [];
	};

	return (
		<span
			className={clsx(markBox ? styles.mark : styles.tile, className)}
			style={
				{
					"--wave-ink-a": inks.a,
					"--wave-ink-b": inks.b,
					"--wave-ink-a-on-light": inksOnLight.a,
					"--wave-ink-b-on-light": inksOnLight.b,
					"--wave-ink-deep-toward": dress?.deepInk,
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
				{sinking ? (
					<clipPath id={repeatClipId}>
						<rect
							x={sinking.repeat.x}
							y={min - side}
							width={sinking.repeat.width}
							height={3 * side}
						/>
					</clipPath>
				) : null}
				<g
					fill="none"
					strokeWidth={geometry.strokeWidth}
					strokeLinecap="round"
					strokeMiterlimit={geometry.miterLimit}
					clipPath={linesClipPath}
				>
					<g data-sinking="rise">
						<g data-sinking="drift">
							<g id={linesId}>
								{geometry.segments.map((segment) => (
									<path
										key={segment.key}
										className={INK_CLASS_NAMES[segment.ink]}
										d={segment.d}
										strokeWidth={segment.strokeWidth}
									/>
								))}
							</g>
							{sinking ? (
								<>
									{sinking.repeat.offsets.map((offset) => (
										<g key={offset} transform={`translate(${offset})`}>
											<use
												href={`#${linesId}`}
												clipPath={`url(#${repeatClipId})`}
											/>
										</g>
									))}
									<path
										className={INK_CLASS_NAMES.b}
										d={sinking.flood.d}
										strokeWidth={sinking.flood.strokeWidth}
										strokeLinecap="butt"
									/>
								</>
							) : null}
						</g>
					</g>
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
								strokeWidth={geometry.gapStrokeWidth / mark.scale}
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
				{snowflakes.map((flake) => (
					<circle
						key={flake.cx}
						className={styles.snowflake}
						cx={flake.cx}
						cy={flake.cy}
						r={flake.radius}
						style={
							{
								"--wave-snowflake-fall": `${flake.fallBy}px`,
								"--wave-snowflake-sway": `${flake.swayBy}px`,
								animationDuration: `${flake.fallMs}ms`,
								animationDelay: `${-flake.phase * flake.fallMs}ms`,
							} as React.CSSProperties
						}
					/>
				))}
			</svg>
		</span>
	);
}

function startSinking(
	svg: SVGSVGElement,
	sinking: NonNullable<ReturnType<typeof WaveLogoSinking.motion>>,
) {
	const rise = svg.querySelector<SVGGElement>('[data-sinking="rise"]');
	const drift = svg.querySelector<SVGGElement>('[data-sinking="drift"]');
	if (!rise || !drift) return [];

	const isInstant = window.matchMedia(
		"(prefers-reduced-motion: reduce)",
	).matches;
	const riseDuration = isInstant ? 0 : RISE_DURATION_MS;

	return [
		rise.animate(
			[
				{ transform: "translateY(0)" },
				{ transform: `translateY(${-sinking.riseBy}px)` },
			],
			{ duration: riseDuration, easing: RISE_EASING, fill: "forwards" },
		),
		drift.animate(
			[
				{ transform: "translateX(0)" },
				{ transform: `translateX(${sinking.driftBy}px)` },
			],
			{ duration: riseDuration, fill: "forwards" },
		),
		svg.animate([{ color: "var(--wave-ink-deep)" }], {
			duration: isInstant ? 0 : DARKENING_DURATION_MS,
			delay: riseDuration,
			easing: DARKENING_EASING,
			fill: "forwards",
		}),
	];
}

function snowflakesOver(area: {
	x: number;
	y: number;
	width: number;
	height: number;
}) {
	return SNOWFLAKES.map((flake) => {
		const radius = flake.radius * area.width;

		return {
			cx: area.x + flake.x * area.width,
			cy: area.y - radius,
			radius,
			fallBy: area.height + radius,
			swayBy: radius * 2,
			fallMs: flake.fallMs,
			phase: flake.phase,
		};
	});
}

// straight back to the mark at rest, nothing is played backwards
function cancelSinking(animations: Animation[]) {
	for (const animation of animations) {
		animation.cancel();
	}
}
