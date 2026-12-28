import type { JSX } from "@solidjs/web";
import { createMemo, createUniqueId, For, Show } from "solid-js";
import styles from "./WaveLogo.module.css";
import * as WaveLogoShapes from "./WaveLogoShapes";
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
export function WaveLogo(props: {
	geometry: WaveLogoGeometry;
	size?: number;
	heightWithoutTile?: number;
	isStatic?: boolean;
	dress?: WaveLogoDress | null;
	class?: JSX.ClassValue;
	style?: JSX.CSSProperties;
}) {
	let svg: SVGSVGElement | undefined;
	const textClipId = createUniqueId();
	const inkTextClipId = createUniqueId();
	const linesId = createUniqueId();
	const repeatClipId = createUniqueId();
	let sinkingAnimations: Animation[] = [];

	const inks = () => props.dress?.inks ?? props.geometry.inks;
	const inksOnLight = () =>
		props.dress?.inksOnLight ?? props.geometry.inksOnLight;
	const markBox = () =>
		props.heightWithoutTile === undefined ? null : props.geometry.markBox;
	const marks = () => {
		const { glyph, inkText, gapStrokeWidth } = props.geometry;

		return [
			{
				d: glyph.d,
				transform: `translate(${glyph.x} ${glyph.y}) scale(${glyph.scale})`,
				gapStrokeWidth: gapStrokeWidth / glyph.scale,
				isS: true,
			},
			...(inkText
				? [
						{
							d: inkText.d,
							transform: `translate(${inkText.x} ${inkText.y}) scale(${inkText.scale})`,
							gapStrokeWidth: gapStrokeWidth / inkText.scale,
							isS: false,
						},
					]
				: []),
		];
	};
	const lineShapes = () => WaveLogoShapes.ofSegments(props.geometry.segments);
	const shapeId = (index: number) => `${linesId}-${index}`;
	const sinking = createMemo(() =>
		props.isStatic ? null : WaveLogoSinking.motion(props.geometry),
	);
	const snowflakes = () => {
		if (!props.dress?.hasSnowfall) return [];

		const { min, side } = props.geometry.viewBox;
		return snowflakesOver(
			markBox() ?? { x: min, y: min, width: side, height: side },
		);
	};
	const sizeStyle = (): JSX.CSSProperties => {
		const box = markBox();
		if (box && props.heightWithoutTile) {
			return {
				width: `${(props.heightWithoutTile * box.width) / box.height}px`,
			};
		}

		return {
			"--wave-tile-radius": `${props.geometry.tileRadius}%`,
			"--wave-tile-background": props.geometry.background,
			width: props.size === undefined ? undefined : `${props.size}px`,
		};
	};

	const handlePointerEnter = () => {
		const motion = sinking();
		if (!svg || !motion) return;

		cancelSinking(sinkingAnimations);
		sinkingAnimations = startSinking(svg, motion);
	};

	const handlePointerLeave = () => {
		cancelSinking(sinkingAnimations);
		sinkingAnimations = [];
	};

	return (
		<span
			class={[markBox() ? styles.mark : styles.tile, props.class]}
			style={{
				"--wave-ink-a": inks().a,
				"--wave-ink-b": inks().b,
				"--wave-ink-a-on-light": inksOnLight().a,
				"--wave-ink-b-on-light": inksOnLight().b,
				"--wave-ink-deep-toward": props.dress?.deepInk,
				...sizeStyle(),
				...props.style,
			}}
			data-without-tile={markBox() ? "" : undefined}
			onPointerEnter={handlePointerEnter}
			onPointerLeave={handlePointerLeave}
		>
			<svg
				ref={svg}
				class={styles.svg}
				viewBox={
					markBox()
						? `${markBox()!.x} ${markBox()!.y} ${markBox()!.width} ${markBox()!.height}`
						: `${props.geometry.viewBox.min} ${props.geometry.viewBox.min} ${props.geometry.viewBox.side} ${props.geometry.viewBox.side}`
				}
				aria-hidden="true"
			>
				{props.geometry.isWavesInText ? (
					<clipPath id={textClipId}>
						<For
							each={marks().filter(
								(mark) => mark.isS || !props.geometry.inkTextCover,
							)}
							keyed={(mark) => mark.isS}
						>
							{(mark) => <path d={mark().d} transform={mark().transform} />}
						</For>
					</clipPath>
				) : null}
				<Show when={sinking()}>
					{(motion) => (
						<clipPath id={repeatClipId}>
							<rect
								x={motion().repeat.x}
								y={props.geometry.viewBox.min - props.geometry.viewBox.side}
								width={motion().repeat.width}
								height={3 * props.geometry.viewBox.side}
							/>
						</clipPath>
					)}
				</Show>
				<defs>
					<For each={lineShapes().shapes}>
						{(d, index) => <path id={shapeId(index())} d={d} />}
					</For>
				</defs>
				<g
					fill="none"
					stroke-width={props.geometry.strokeWidth}
					stroke-linecap="round"
					stroke-miterlimit={props.geometry.miterLimit}
					clip-path={
						props.geometry.isWavesInText ? `url(#${textClipId})` : undefined
					}
				>
					<g data-sinking="rise">
						<g data-sinking="drift">
							<g id={linesId}>
								<For each={lineShapes().lines}>
									{(line) => (
										<use
											href={`#${shapeId(line.shapeIndex)}`}
											y={line.y}
											class={INK_CLASS_NAMES[line.segment.ink]}
											stroke-width={line.segment.strokeWidth}
										/>
									)}
								</For>
							</g>
							<Show when={sinking()}>
								{(motion) => (
									<>
										<For each={motion().repeat.offsets}>
											{(offset) => (
												<g transform={`translate(${offset})`}>
													<use
														href={`#${linesId}`}
														clip-path={`url(#${repeatClipId})`}
													/>
												</g>
											)}
										</For>
										<path
											class={INK_CLASS_NAMES.b}
											d={motion().flood.d}
											stroke-width={motion().flood.strokeWidth}
											stroke-linecap="butt"
										/>
									</>
								)}
							</Show>
						</g>
					</g>
				</g>
				<Show
					when={
						props.geometry.inkText && props.geometry.inkTextCover
							? {
									inkText: props.geometry.inkText,
									inkTextCover: props.geometry.inkTextCover,
								}
							: null
					}
				>
					{(cover) => (
						<>
							<clipPath id={inkTextClipId}>
								<path
									d={cover().inkText.d}
									transform={`translate(${cover().inkText.x} ${cover().inkText.y}) scale(${cover().inkText.scale})`}
								/>
							</clipPath>
							<g clip-path={`url(#${inkTextClipId})`} fill="none">
								<path
									class={INK_CLASS_NAMES.b}
									d={cover().inkTextCover.d}
									stroke-width={cover().inkTextCover.strokeWidth}
								/>
							</g>
						</>
					)}
				</Show>
				{props.geometry.isWavesInText ? null : (
					<For each={marks()} keyed={(mark) => mark.isS}>
						{(mark) => (
							<path
								d={mark().d}
								transform={mark().transform}
								fill="none"
								stroke={props.geometry.background}
								stroke-width={mark().gapStrokeWidth}
								stroke-linejoin="round"
							/>
						)}
					</For>
				)}
				{props.geometry.isWavesInText ? null : (
					<For each={marks()} keyed={(mark) => mark.isS}>
						{(mark) => (
							<path
								d={mark().d}
								transform={mark().transform}
								fill={props.geometry.sColor}
							/>
						)}
					</For>
				)}
				<For each={snowflakes()} keyed={(flake) => flake.cx}>
					{(flake) => (
						<circle
							class={styles.snowflake}
							cx={flake().cx}
							cy={flake().cy}
							r={flake().radius}
							style={{
								"--wave-snowflake-fall": `${flake().fallBy}px`,
								"--wave-snowflake-sway": `${flake().swayBy}px`,
								"animation-duration": `${flake().fallMs}ms`,
								"animation-delay": `${-flake().phase * flake().fallMs}ms`,
							}}
						/>
					)}
				</For>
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
