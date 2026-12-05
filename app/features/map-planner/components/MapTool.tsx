import clsx from "clsx";
import { ChevronLeft, ChevronRight } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { useLoaderData } from "react-router";
import { SendouButton } from "~/components/elements/Button";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { modesShort } from "~/modules/in-game-lists/modes";
import { stageIds } from "~/modules/in-game-lists/stage-ids";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import { stageMinimapImageUrlWithEnding } from "~/utils/urls";
import * as MapCutout from "../core/MapCutout";
import type * as PlanCallouts from "../core/PlanCallouts";
import { MAP_SIZE } from "../core/PlanDocument";
import * as PlanMap from "../core/PlanMap";
import type { loader } from "../loaders/plans.map-tool.server";
import { mapToolActionSchema } from "../plans-schemas";
import { mapToolSearchParams } from "../plans-search-params";
import styles from "./MapTool.module.css";
import { CalloutOverlay, CalloutRail } from "./MapToolCallouts";

const VIEWS = ["cutout", "overlay", "render"] as const;
type View = (typeof VIEWS)[number];
const BACKDROPS = ["dark", "checker", "light", "magenta"] as const;
type Backdrop = (typeof BACKDROPS)[number];
const BACKDROP_CLASSES: Record<Backdrop, string> = {
	dark: styles.backdropDark,
	checker: styles.backdropChecker,
	light: styles.backdropLight,
	magenta: styles.backdropMagenta,
};
const ZOOMS = ["fit", 1, 2, 4] as const;
type Zoom = (typeof ZOOMS)[number];
/** How strongly the overlay view tints what the cutout leaves out. */
const OVERLAY_TINT = 0.55;

const SLIDERS = [
	{
		setting: "edgeThreshold",
		label: "Edge threshold",
		min: 15,
		max: 90,
		hint: "How sharp an edge has to be to count as map. Lower when parts of the map go missing, raise when backdrop is kept.",
	},
	{
		setting: "barrierRadius",
		label: "Edge seal",
		min: 1,
		max: 5,
		hint: "Closes small breaks in the rim. Raise when the backdrop leaks into floors.",
	},
	{ setting: "shrink", label: "Shrink", min: 0, max: 4 },
	{ setting: "feather", label: "Feather", min: 0, max: 3 },
	{
		setting: "defringe",
		label: "Defringe",
		min: 0,
		max: 6,
		hint: "Greys the rim pixels the backdrop tinted.",
	},
] as const satisfies Array<{
	setting: keyof MapCutout.Settings;
	label: string;
	min: number;
	max: number;
	hint?: string;
}>;

interface Render {
	rgba: Uint8ClampedArray<ArrayBuffer>;
	width: number;
	height: number;
}

/**
 * The map tool, a development page: tweaks how a map is cut out of its render (the cutout
 * settings and fixes of single regions) and the stage's callouts, and saves both into the
 * checkout's files.
 */
export function MapTool() {
	const { t } = useTranslation(["game-misc"]);
	const data = useLoaderData<typeof loader>();
	const [{ map: mapKey, layer }, setParams] =
		useSearchParamsTyped(mapToolSearchParams);
	const { stageId, mode, variant } = PlanMap.parseKey(mapKey)!;
	const keys = PlanMap.allKeys();
	const step = (by: number) =>
		setParams({
			map: keys[(keys.indexOf(mapKey) + by + keys.length) % keys.length],
		});
	const pick = (
		next: Partial<NonNullable<ReturnType<typeof PlanMap.parseKey>>>,
	) => {
		const picked = { stageId, mode, variant, ...next };
		setParams({
			map: PlanMap.keyOf({
				...picked,
				variant:
					picked.variant &&
					PlanMap.variantsOf(picked.stageId, picked.mode).includes(
						picked.variant,
					)
						? picked.variant
						: undefined,
			}),
		});
	};

	return (
		<div className={styles.tool}>
			<div className={styles.bar}>
				<SendouButton
					variant="outlined"
					size="small"
					shape="square"
					icon={<ChevronLeft />}
					aria-label="Previous map"
					onClick={() => step(-1)}
				/>
				<select
					aria-label="Stage"
					value={stageId}
					onChange={(event) =>
						pick({ stageId: Number(event.target.value) as typeof stageId })
					}
				>
					{stageIds.map((id) => (
						<option key={id} value={id}>
							{id} · {t(`game-misc:STAGE_${id}`)}
						</option>
					))}
				</select>
				<SendouChipRadioGroup aria-label="Mode">
					{modesShort.map((modeShort) => (
						<SendouChipRadio
							key={modeShort}
							name="map-tool-mode"
							value={modeShort}
							checked={modeShort === mode}
							onChange={() => pick({ mode: modeShort })}
						>
							{modeShort}
						</SendouChipRadio>
					))}
				</SendouChipRadioGroup>
				{PlanMap.variantsOf(stageId, mode).length > 0 ? (
					<select
						aria-label="Layout"
						value={variant ?? ""}
						onChange={(event) =>
							pick({
								variant: (event.target.value || undefined) as typeof variant,
							})
						}
					>
						<option value="">Standard</option>
						{PlanMap.variantsOf(stageId, mode).map((mapVariant) => (
							<option key={mapVariant} value={mapVariant}>
								{mapVariant}
							</option>
						))}
					</select>
				) : null}
				<SendouButton
					variant="outlined"
					size="small"
					shape="square"
					icon={<ChevronRight />}
					aria-label="Next map"
					onClick={() => step(1)}
				/>
				<div className={styles.segments}>
					{(["cutout", "callouts"] as const).map((value) => (
						<button
							key={value}
							type="button"
							aria-pressed={layer === value}
							onClick={() => setParams({ layer: value })}
						>
							{value === "cutout" ? "Cutout" : "Callouts"}
						</button>
					))}
				</div>
			</div>
			<StageEditor
				key={stageId}
				mapKey={mapKey}
				layer={layer}
				storedSettings={data.cutoutSettings[mapKey]}
				storedCallouts={data.callouts[stageId] ?? []}
			/>
		</div>
	);
}

interface EditorProps {
	mapKey: PlanMap.MapKey;
	layer: "cutout" | "callouts";
	storedSettings: MapCutout.StoredSettings;
	storedCallouts: PlanCallouts.Callout[];
}

/** What is edited per stage and kept while its modes are flipped through: the callouts and the zoom. Remounted for another stage. */
function StageEditor(props: EditorProps) {
	const [callouts, setCallouts] = React.useState(props.storedCallouts);
	const [selectedCallout, setSelectedCallout] = React.useState<number | null>(
		null,
	);
	const [zoom, setZoom] = React.useState<Zoom>("fit");

	return (
		<MapEditor
			key={props.mapKey}
			{...props}
			callouts={callouts}
			setCallouts={setCallouts}
			selectedCallout={selectedCallout}
			setSelectedCallout={setSelectedCallout}
			zoom={zoom}
			setZoom={setZoom}
		/>
	);
}

/** One map's cutout being edited, with its stage's callouts. Remounted for another map. */
function MapEditor({
	mapKey,
	layer,
	storedSettings,
	storedCallouts,
	callouts,
	setCallouts,
	selectedCallout,
	setSelectedCallout,
	zoom,
	setZoom,
}: EditorProps & {
	callouts: PlanCallouts.Callout[];
	setCallouts: (callouts: PlanCallouts.Callout[]) => void;
	selectedCallout: number | null;
	setSelectedCallout: (index: number | null) => void;
	zoom: Zoom;
	setZoom: (zoom: Zoom) => void;
}) {
	const { stageId, mode, variant } = PlanMap.parseKey(mapKey)!;
	const [settings, setSettings] = React.useState(() =>
		MapCutout.settingsOf(storedSettings),
	);
	const drawnSettings = React.useDeferredValue(settings);
	const [view, setView] = React.useState<View>("cutout");
	const [backdrop, setBackdrop] = React.useState<Backdrop>("dark");
	const [alsoOtherModes, setAlsoOtherModes] = React.useState(false);
	const [render, setRender] = React.useState<Render | "failed" | null>(null);
	const [stats, setStats] = React.useState<{
		box: MapCutout.Cutout["box"];
		gapsRemoved: number;
	} | null>(null);
	const canvasRef = React.useRef<HTMLCanvasElement>(null);
	const cutterRef = React.useRef<ReturnType<typeof createCutter> | null>(null);
	const { submit, state } = useActionSubmit(mapToolActionSchema, {
		encType: "application/json",
	});

	React.useEffect(() => {
		let isCancelled = false;
		loadRender(
			stageMinimapImageUrlWithEnding({
				stageId,
				mode,
				style: "MINI",
				waterLevel: variant === "lowTide" ? "down" : "up",
			}),
		).then(
			(loaded) => {
				if (isCancelled) return;
				cutterRef.current = createCutter(loaded);
				setRender(loaded);
			},
			() => {
				if (!isCancelled) setRender("failed");
			},
		);

		return () => {
			isCancelled = true;
		};
	}, [stageId, mode, variant]);

	// the cutout view is what the callouts are placed over
	const shownView = layer === "callouts" ? "cutout" : view;
	React.useEffect(() => {
		const canvas = canvasRef.current;
		const cutter = cutterRef.current;
		if (!canvas || !cutter || !render || render === "failed") return;

		const { segmentation, cutout } = cutter.cut(drawnSettings);
		draw(canvas, render, cutout, shownView);
		setStats({ box: cutout.box, gapsRemoved: segmentation.gapsRemoved });
	}, [render, drawnSettings, shownView]);

	const toggleRegionAt = (event: React.MouseEvent<HTMLCanvasElement>) => {
		const cutter = cutterRef.current;
		if (!cutter || layer !== "cutout" || view === "render") return;

		const bounds = event.currentTarget.getBoundingClientRect();
		const x = Math.floor(
			((event.clientX - bounds.left) / bounds.width) * MAP_SIZE.width,
		);
		const y = Math.floor(
			((event.clientY - bounds.top) / bounds.height) * MAP_SIZE.height,
		);
		const fixes = cutter.toggled(settings, x, y);
		if (fixes) setSettings({ ...settings, fixes });
	};

	const isUnsaved =
		JSON.stringify(MapCutout.storedOf(settings) ?? {}) !==
		JSON.stringify(storedSettings);
	const save = () =>
		submit("SAVE_CUTOUT", {
			keys: alsoOtherModes
				? modesShort.map((modeShort) =>
						PlanMap.keyOf({ stageId, mode: modeShort, variant }),
					)
				: [mapKey],
			settings,
		});

	return (
		<div className={styles.editor}>
			<div className={styles.rail}>
				{layer === "cutout" ? (
					<>
						{SLIDERS.map((slider) => (
							<label key={slider.setting} className={styles.control}>
								<span className={styles.controlLabel}>
									{slider.label}
									<output>{settings[slider.setting]}</output>
								</span>
								<input
									type="range"
									min={slider.min}
									max={slider.max}
									step={1}
									value={settings[slider.setting]}
									onChange={(event) =>
										setSettings({
											...settings,
											[slider.setting]: Number(event.target.value),
										})
									}
								/>
								{"hint" in slider ? (
									<span className={styles.hint}>{slider.hint}</span>
								) : null}
							</label>
						))}
						<label className={styles.check}>
							<input
								type="checkbox"
								checked={settings.removeGaps}
								onChange={(event) =>
									setSettings({ ...settings, removeGaps: event.target.checked })
								}
							/>
							Cut out see-through gaps
						</label>
						<div className={styles.control}>
							<span className={styles.controlLabel}>
								Region fixes
								<output>{settings.fixes.length}</output>
							</span>
							<span className={styles.hint}>
								Click a region of the map to cut it out or bring it back.
							</span>
							<div className={styles.row}>
								<SendouButton
									variant="outlined"
									size="small"
									isDisabled={settings.fixes.length === 0}
									onClick={() =>
										setSettings({
											...settings,
											fixes: settings.fixes.slice(0, -1),
										})
									}
								>
									Undo
								</SendouButton>
								<SendouButton
									variant="outlined"
									size="small"
									isDisabled={settings.fixes.length === 0}
									onClick={() => setSettings({ ...settings, fixes: [] })}
								>
									Clear
								</SendouButton>
								<SendouButton
									variant="minimal"
									size="small"
									onClick={() => setSettings(MapCutout.DEFAULT_SETTINGS)}
								>
									Defaults
								</SendouButton>
							</div>
						</div>
						<div className={styles.control}>
							<span className={styles.controlLabel}>View</span>
							<Segments values={VIEWS} value={view} onChange={setView} />
							<Segments
								values={BACKDROPS}
								value={backdrop}
								onChange={setBackdrop}
							/>
						</div>
					</>
				) : null}
				<div className={styles.control}>
					<span className={styles.controlLabel}>Zoom</span>
					<Segments
						values={ZOOMS}
						value={zoom}
						onChange={setZoom}
						labelOf={(value) => (value === "fit" ? "fit" : `${value}×`)}
					/>
				</div>
				{layer === "callouts" ? (
					<CalloutRail
						callouts={callouts}
						selected={selectedCallout}
						onChange={setCallouts}
						onSelect={setSelectedCallout}
						newCalloutAt={
							stats?.box
								? [
										Math.round(stats.box.x + stats.box.width / 2),
										Math.round(stats.box.y + stats.box.height / 2),
									]
								: [MAP_SIZE.width / 2, MAP_SIZE.height / 2]
						}
						onSave={() => submit("SAVE_CALLOUTS", { stageId, callouts })}
						isSaving={state !== "idle"}
						isUnsaved={
							JSON.stringify(callouts) !== JSON.stringify(storedCallouts)
						}
					/>
				) : null}
				{layer === "cutout" ? (
					<>
						<label className={styles.check}>
							<input
								type="checkbox"
								checked={alsoOtherModes}
								onChange={(event) => setAlsoOtherModes(event.target.checked)}
							/>
							Save for the stage's other modes too
						</label>
						<SendouButton
							onClick={save}
							isPending={state !== "idle"}
							isDisabled={render === null || render === "failed"}
							testId="map-tool-save-cutout"
						>
							{isUnsaved ? "Save cutout" : "Save cutout again"}
						</SendouButton>
						<span className={styles.hint}>
							{stats?.box
								? `${stats.box.width} × ${stats.box.height} at ${stats.box.x}, ${stats.box.y} · ${stats.gapsRemoved} gaps cut${isUnsaved ? " · unsaved changes" : ""}`
								: "Nothing left of the render"}
						</span>
						<span className={styles.hint}>
							Saving writes the settings, the cutout image, its box and the
							map's outline into the checkout.
						</span>
					</>
				) : null}
			</div>
			<div
				className={clsx(styles.viewer, BACKDROP_CLASSES[backdrop])}
				data-zoom={zoom}
			>
				{render === "failed" ? (
					<p className={styles.message}>The render didn't load.</p>
				) : null}
				<div
					className={styles.stage}
					style={zoom === "fit" ? undefined : { width: MAP_SIZE.width * zoom }}
				>
					<canvas
						ref={canvasRef}
						width={MAP_SIZE.width}
						height={MAP_SIZE.height}
						className={styles.canvas}
						onClick={toggleRegionAt}
						data-testid="map-tool-canvas"
					/>
					{layer === "callouts" ? (
						<CalloutOverlay
							callouts={callouts}
							selected={selectedCallout}
							onChange={setCallouts}
							onSelect={setSelectedCallout}
							mode={mode}
						/>
					) : null}
				</div>
			</div>
		</div>
	);
}

function Segments<T extends string | number>({
	values,
	value,
	onChange,
	labelOf = String,
}: {
	values: readonly T[];
	value: T;
	onChange: (value: T) => void;
	labelOf?: (value: T) => string;
}) {
	return (
		<div className={styles.segments}>
			{values.map((option) => (
				<button
					key={option}
					type="button"
					aria-pressed={option === value}
					onClick={() => onChange(option)}
				>
					{labelOf(option)}
				</button>
			))}
		</div>
	);
}

/** Cuts a render with changing settings, telling map from backdrop again only when the edges changed. */
function createCutter(render: Render) {
	let segmented: { key: string; segmentation: MapCutout.Segmentation } | null =
		null;
	const segment = (settings: MapCutout.Settings) => {
		const key = `${settings.edgeThreshold}|${settings.barrierRadius}|${settings.removeGaps}`;
		if (segmented?.key !== key) {
			segmented = {
				key,
				segmentation: MapCutout.segment(
					render.rgba,
					render.width,
					render.height,
					settings,
				),
			};
		}
		return segmented.segmentation;
	};
	const cut = (settings: MapCutout.Settings) => {
		const segmentation = segment(settings);
		return {
			segmentation,
			cutout: MapCutout.finish(
				render.rgba,
				render.width,
				render.height,
				segmentation,
				settings,
			),
		};
	};

	return {
		cut,
		/** The fixes after a click on a pixel flipped the region there, `null` on an edge with no region near. */
		toggled: (settings: MapCutout.Settings, x: number, y: number) => {
			const segmentation = segment(settings);
			const clicked = MapCutout.regionAt(
				segmentation,
				render.width,
				render.height,
				x,
				y,
			);
			if (!clicked) return null;

			const isMapNow = Boolean(cut(settings).cutout.mask[clicked.index]);
			// earlier fixes of the same region go, so flipping back leaves no fix behind
			const others = settings.fixes.filter(
				([fixX, fixY]) =>
					MapCutout.regionAt(
						segmentation,
						render.width,
						render.height,
						Math.round(fixX),
						Math.round(fixY),
					)?.region !== clicked.region,
			);
			const isMapWithoutFix = Boolean(
				MapCutout.finish(
					render.rgba,
					render.width,
					render.height,
					segmentation,
					{
						...settings,
						fixes: others,
					},
				).mask[clicked.index],
			);
			return isMapWithoutFix === !isMapNow
				? others
				: [...others, [x, y, isMapNow ? 0 : 1] satisfies MapCutout.Fix];
		},
	};
}

function loadRender(url: string) {
	return new Promise<Render>((resolve, reject) => {
		const image = new window.Image();
		image.crossOrigin = "anonymous";
		image.onload = () => {
			const canvas = document.createElement("canvas");
			canvas.width = image.naturalWidth;
			canvas.height = image.naturalHeight;
			const context = canvas.getContext("2d", { willReadFrequently: true });
			if (!context) return reject(new Error("No 2d context"));

			context.drawImage(image, 0, 0);
			resolve({
				rgba: context.getImageData(0, 0, canvas.width, canvas.height).data,
				width: canvas.width,
				height: canvas.height,
			});
		};
		image.onerror = () => reject(new Error("The render didn't load"));
		image.src = url;
	});
}

function draw(
	canvas: HTMLCanvasElement,
	render: Render,
	cutout: MapCutout.Cutout,
	view: View,
) {
	const context = canvas.getContext("2d");
	if (!context) return;

	let pixels = cutout.pixels;
	if (view === "render") {
		pixels = render.rgba;
	} else if (view === "overlay") {
		pixels = new Uint8ClampedArray(render.rgba);
		for (let o = 0; o < pixels.length; o += 4) {
			const tint = OVERLAY_TINT * (1 - cutout.pixels[o + 3] / 255);
			if (tint <= 0) continue;
			pixels[o] = pixels[o] * (1 - tint) + 255 * tint;
			pixels[o + 1] *= 1 - tint;
			pixels[o + 2] = pixels[o + 2] * (1 - tint) + 170 * tint;
		}
	}
	context.putImageData(
		new ImageData(pixels, render.width, render.height),
		0,
		0,
	);
}
