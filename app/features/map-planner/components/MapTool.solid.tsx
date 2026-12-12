// twin-of: MapTool.tsx@96b73a0808a3
import { createEffect, createSignal, For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { ChevronLeft, ChevronRight } from "~/components/icons/lucide";
import { useLoaderData } from "~/glue/matches";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useTranslation } from "~/modules/i18n/useTranslation";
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
	const [params, setParams] = useSearchParamsTyped(mapToolSearchParams);
	const mapKey = () => params().map;
	const parsed = () => PlanMap.parseKey(mapKey())!;
	const keys = PlanMap.allKeys();
	const step = (by: number) =>
		setParams({
			map: keys[(keys.indexOf(mapKey()) + by + keys.length) % keys.length],
		});
	const pick = (
		next: Partial<NonNullable<ReturnType<typeof PlanMap.parseKey>>>,
	) => {
		const picked = { ...parsed(), ...next };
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
		<div class={styles.tool}>
			<div class={styles.bar}>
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
					onChange={(event) =>
						pick({
							stageId: Number(
								event.currentTarget.value,
							) as (typeof stageIds)[number],
						})
					}
				>
					{stageIds.map((id) => (
						<option value={id} selected={id === parsed().stageId}>
							{id} · {t(`game-misc:STAGE_${id}`)}
						</option>
					))}
				</select>
				<SendouChipRadioGroup aria-label="Mode">
					{modesShort.map((modeShort) => (
						<SendouChipRadio
							name="map-tool-mode"
							value={modeShort}
							checked={modeShort === parsed().mode}
							onChange={() => pick({ mode: modeShort })}
						>
							{modeShort}
						</SendouChipRadio>
					))}
				</SendouChipRadioGroup>
				{PlanMap.variantsOf(parsed().stageId, parsed().mode).length > 0 ? (
					<select
						aria-label="Layout"
						onChange={(event) =>
							pick({
								variant: (event.currentTarget.value || undefined) as ReturnType<
									typeof parsed
								>["variant"],
							})
						}
					>
						<option value="" selected={!parsed().variant}>
							Standard
						</option>
						<For each={PlanMap.variantsOf(parsed().stageId, parsed().mode)}>
							{(mapVariant) => (
								<option
									value={mapVariant}
									selected={mapVariant === parsed().variant}
								>
									{mapVariant}
								</option>
							)}
						</For>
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
				<div class={styles.segments}>
					{(["cutout", "callouts"] as const).map((value) => (
						<button
							type="button"
							aria-pressed={params().layer === value ? "true" : "false"}
							onClick={() => setParams({ layer: value })}
						>
							{value === "cutout" ? "Cutout" : "Callouts"}
						</button>
					))}
				</div>
			</div>
			{/* keyed: another stage gets a fresh editor */}
			<Show when={String(parsed().stageId)} keyed>
				{(stageKey) => (
					<StageEditor
						mapKey={mapKey()}
						layer={params().layer}
						storedSettings={data.cutoutSettings[mapKey()]}
						storedCallouts={data.callouts[Number(stageKey)] ?? []}
					/>
				)}
			</Show>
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
	const [callouts, setCallouts] = createSeededSignal<PlanCallouts.Callout[]>(
		() => props.storedCallouts,
	);
	const [selectedCallout, setSelectedCallout] = createSignal<number | null>(
		null,
	);
	const [zoom, setZoom] = createSignal<Zoom>("fit");

	return (
		<Show when={props.mapKey} keyed>
			{(mapKey) => (
				<MapEditor
					mapKey={mapKey}
					layer={props.layer}
					storedSettings={props.storedSettings}
					storedCallouts={props.storedCallouts}
					callouts={callouts()}
					setCallouts={setCallouts}
					selectedCallout={selectedCallout()}
					setSelectedCallout={setSelectedCallout}
					zoom={zoom()}
					setZoom={setZoom}
				/>
			)}
		</Show>
	);
}

/** One map's cutout being edited, with its stage's callouts. Remounted for another map. */
function MapEditor(
	props: EditorProps & {
		callouts: PlanCallouts.Callout[];
		setCallouts: (callouts: PlanCallouts.Callout[]) => void;
		selectedCallout: number | null;
		setSelectedCallout: (index: number | null) => void;
		zoom: Zoom;
		setZoom: (zoom: Zoom) => void;
	},
) {
	const parsed = () => PlanMap.parseKey(props.mapKey)!;
	const [settings, setSettings] = createSeededSignal<MapCutout.Settings>(() =>
		MapCutout.settingsOf(props.storedSettings),
	);
	const [view, setView] = createSignal<View>("cutout");
	const [backdrop, setBackdrop] = createSignal<Backdrop>("dark");
	const [alsoOtherModes, setAlsoOtherModes] = createSignal(false);
	const [render, setRender] = createSignal<Render | "failed" | null>(null);
	const [stats, setStats] = createSignal<{
		box: MapCutout.Cutout["box"];
		gapsRemoved: number;
	} | null>(null);
	let canvas: HTMLCanvasElement | undefined;
	let cutter: ReturnType<typeof createCutter> | null = null;
	const { submit, state } = useActionSubmit(mapToolActionSchema, {
		encType: "application/json",
	});

	createEffect(
		() => {
			const { stageId, mode, variant } = parsed();
			return stageMinimapImageUrlWithEnding({
				stageId,
				mode,
				style: "MINI",
				waterLevel: variant === "lowTide" ? "down" : "up",
			});
		},
		(url) => {
			let isCancelled = false;
			loadRender(url).then(
				(loaded) => {
					if (isCancelled) return;
					cutter = createCutter(loaded);
					setRender(loaded);
				},
				() => {
					if (!isCancelled) setRender("failed");
				},
			);

			return () => {
				isCancelled = true;
			};
		},
	);

	// the cutout view is what the callouts are placed over
	const shownView = () => (props.layer === "callouts" ? "cutout" : view());
	createEffect(
		() => ({ loaded: render(), drawn: settings(), shown: shownView() }),
		({ loaded, drawn, shown }) => {
			const target = canvas;
			const currentCutter = cutter;
			if (!target || !currentCutter || !loaded || loaded === "failed") return;

			// deferred like React's `useDeferredValue`: the slider updates first and a fast drag cuts only its latest settings
			const timeout = setTimeout(() => {
				const { segmentation, cutout } = currentCutter.cut(drawn);
				draw(target, loaded, cutout, shown);
				setStats({ box: cutout.box, gapsRemoved: segmentation.gapsRemoved });
			});

			return () => clearTimeout(timeout);
		},
	);

	const toggleRegionAt = (
		event: MouseEvent & { currentTarget: HTMLCanvasElement },
	) => {
		if (!cutter || props.layer !== "cutout" || view() === "render") return;

		const bounds = event.currentTarget.getBoundingClientRect();
		const x = Math.floor(
			((event.clientX - bounds.left) / bounds.width) * MAP_SIZE.width,
		);
		const y = Math.floor(
			((event.clientY - bounds.top) / bounds.height) * MAP_SIZE.height,
		);
		const fixes = cutter.toggled(settings(), x, y);
		if (fixes) setSettings({ ...settings(), fixes });
	};

	const isUnsaved = () =>
		JSON.stringify(MapCutout.storedOf(settings()) ?? {}) !==
		JSON.stringify(props.storedSettings);
	const save = () => {
		const { stageId, variant } = parsed();
		submit("SAVE_CUTOUT", {
			keys: alsoOtherModes()
				? modesShort.map((modeShort) =>
						PlanMap.keyOf({ stageId, mode: modeShort, variant }),
					)
				: [props.mapKey],
			settings: settings(),
		});
	};

	return (
		<div class={styles.editor}>
			<div class={styles.rail}>
				{props.layer === "cutout" ? (
					<>
						{SLIDERS.map((slider) => (
							<label class={styles.control}>
								<span class={styles.controlLabel}>
									{slider.label}
									<output>{settings()[slider.setting]}</output>
								</span>
								<input
									type="range"
									min={slider.min}
									max={slider.max}
									step={1}
									value={settings()[slider.setting]}
									onInput={(event) =>
										setSettings({
											...settings(),
											[slider.setting]: Number(event.currentTarget.value),
										})
									}
								/>
								{"hint" in slider ? (
									<span class={styles.hint}>{slider.hint}</span>
								) : null}
							</label>
						))}
						<label class={styles.check}>
							<input
								type="checkbox"
								checked={settings().removeGaps}
								onChange={(event) =>
									setSettings({
										...settings(),
										removeGaps: event.currentTarget.checked,
									})
								}
							/>
							Cut out see-through gaps
						</label>
						<div class={styles.control}>
							<span class={styles.controlLabel}>
								Region fixes
								<output>{settings().fixes.length}</output>
							</span>
							<span class={styles.hint}>
								Click a region of the map to cut it out or bring it back.
							</span>
							<div class={styles.row}>
								<SendouButton
									variant="outlined"
									size="small"
									isDisabled={settings().fixes.length === 0}
									onClick={() =>
										setSettings({
											...settings(),
											fixes: settings().fixes.slice(0, -1),
										})
									}
								>
									Undo
								</SendouButton>
								<SendouButton
									variant="outlined"
									size="small"
									isDisabled={settings().fixes.length === 0}
									onClick={() => setSettings({ ...settings(), fixes: [] })}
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
						<div class={styles.control}>
							<span class={styles.controlLabel}>View</span>
							<Segments values={VIEWS} value={view()} onChange={setView} />
							<Segments
								values={BACKDROPS}
								value={backdrop()}
								onChange={setBackdrop}
							/>
						</div>
					</>
				) : null}
				<div class={styles.control}>
					<span class={styles.controlLabel}>Zoom</span>
					<Segments
						values={ZOOMS}
						value={props.zoom}
						onChange={props.setZoom}
						labelOf={(value) => (value === "fit" ? "fit" : `${value}×`)}
					/>
				</div>
				{props.layer === "callouts" ? (
					<CalloutRail
						callouts={props.callouts}
						selected={props.selectedCallout}
						onChange={props.setCallouts}
						onSelect={props.setSelectedCallout}
						newCalloutAt={
							stats()?.box
								? [
										Math.round(stats()!.box!.x + stats()!.box!.width / 2),
										Math.round(stats()!.box!.y + stats()!.box!.height / 2),
									]
								: [MAP_SIZE.width / 2, MAP_SIZE.height / 2]
						}
						onSave={() =>
							submit("SAVE_CALLOUTS", {
								stageId: parsed().stageId,
								callouts: props.callouts,
							})
						}
						isSaving={state() !== "idle"}
						isUnsaved={
							JSON.stringify(props.callouts) !==
							JSON.stringify(props.storedCallouts)
						}
					/>
				) : null}
				{props.layer === "cutout" ? (
					<>
						<label class={styles.check}>
							<input
								type="checkbox"
								checked={alsoOtherModes()}
								onChange={(event) =>
									setAlsoOtherModes(event.currentTarget.checked)
								}
							/>
							Save for the stage's other modes too
						</label>
						<SendouButton
							onClick={save}
							isPending={state() !== "idle"}
							isDisabled={render() === null || render() === "failed"}
							testId="map-tool-save-cutout"
						>
							{isUnsaved() ? "Save cutout" : "Save cutout again"}
						</SendouButton>
						<span class={styles.hint}>
							{stats()?.box
								? `${stats()!.box!.width} × ${stats()!.box!.height} at ${stats()!.box!.x}, ${stats()!.box!.y} · ${stats()!.gapsRemoved} gaps cut${isUnsaved() ? " · unsaved changes" : ""}`
								: "Nothing left of the render"}
						</span>
						<span class={styles.hint}>
							Saving writes the settings, the cutout image, its box and the
							map's outline into the checkout.
						</span>
					</>
				) : null}
			</div>
			<div
				class={[styles.viewer, BACKDROP_CLASSES[backdrop()]]}
				data-zoom={String(props.zoom)}
			>
				{render() === "failed" ? (
					<p class={styles.message}>The render didn't load.</p>
				) : null}
				<div
					class={styles.stage}
					style={
						props.zoom === "fit"
							? undefined
							: { width: `${MAP_SIZE.width * props.zoom}px` }
					}
				>
					<canvas
						ref={(element) => {
							canvas = element;
						}}
						width={MAP_SIZE.width}
						height={MAP_SIZE.height}
						class={styles.canvas}
						onClick={toggleRegionAt}
						data-testid="map-tool-canvas"
					/>
					{props.layer === "callouts" ? (
						<CalloutOverlay
							callouts={props.callouts}
							selected={props.selectedCallout}
							onChange={props.setCallouts}
							onSelect={props.setSelectedCallout}
							mode={parsed().mode}
						/>
					) : null}
				</div>
			</div>
		</div>
	);
}

function Segments<T extends string | number>(props: {
	values: readonly T[];
	value: T;
	onChange: (value: T) => void;
	labelOf?: (value: T) => string;
}) {
	return (
		<div class={styles.segments}>
			{props.values.map((option) => (
				<button
					type="button"
					aria-pressed={option === props.value ? "true" : "false"}
					onClick={() => props.onChange(option)}
				>
					{(props.labelOf ?? String)(option)}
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
