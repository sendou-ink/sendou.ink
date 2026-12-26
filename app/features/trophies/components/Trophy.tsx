import type { JSX } from "@solidjs/web";
import {
	type ColorScheme,
	PicoCAD2Context,
	PicoCAD2Viewer,
	type RenderStats,
} from "picocad2-web";
import { isShallowEqual } from "remeda";
import {
	type Accessor,
	children,
	createContext,
	createEffect,
	createMemo,
	createSignal,
	Match,
	onSettled,
	Show,
	Switch,
	untrack,
	useContext,
} from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { Ban, Rotate3d, Trophy as TrophyIcon } from "~/components/icons/lucide";
import { TierPill } from "~/components/TierPill";
import { useTheme } from "~/features/theme/core/provider";
import { useExternalStore } from "~/hooks/useExternalStore";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { usePrefersReducedMotion } from "~/hooks/usePrefersReducedMotion";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { IS_E2E_TEST_RUN } from "~/utils/e2e";
import * as XpTrophy from "../core/XpTrophy";
import { decompressTrophyModel, useXpTrophyState } from "../trophies-utils";
import {
	storeTrophyPreview,
	trophyPreviewKey,
	useTrophyPreviewImage,
} from "../trophy-preview-cache";
import style from "./Trophy.module.css";

type TrophyCtxValue =
	| { context: PicoCAD2Context }
	| { context: undefined; isLoading: true }
	| { context: undefined; isUnsupported: true };

const TrophyCtx = createContext<Accessor<TrophyCtxValue> | null>(null);

/**
 * Shares one PicoCAD2 WebGL context across every `Trophy`. Browsers cap active WebGL contexts at 16,
 * so big grids or rapid remounts with a context per trophy break rendering, and a context created
 * per mount loses its compiled shaders with every navigation. One page-wide singleton is held for
 * the page lifetime, or until the browser takes it away (GPU reset, too many contexts), then every
 * trophy redraws on a new one. A Trophy outside a provider uses it directly, and inside one
 * descendants render a spacer while it is loading instead of a canvas.
 */

/** `null` once creating it failed (e.g. the browser has WebGL 2 turned off) or it was lost too often */
let sharedContext: PicoCAD2Context | null | undefined;

const MAX_CONTEXT_LOSSES = 3;
let contextLossCount = 0;
/** Bumped on every context loss, so canvases drawn on the lost context remount */
let contextLossGeneration = 0;
const contextLossListeners = new Set<() => void>();

// even a single frame blocks the main thread for seconds on software WebGL (e2e is always CPU),
// racing hydration and the test's own actions
const RENDERS_MODELS = !IS_E2E_TEST_RUN;

function getSharedTrophyContext() {
	if (typeof window === "undefined" || !RENDERS_MODELS) return undefined;
	// not every browser fires webglcontextlost on an OffscreenCanvas
	if (sharedContext?.gl.isContextLost()) discardLostContext(sharedContext);
	if (sharedContext === undefined) sharedContext = createContextOrNull();
	return sharedContext ?? undefined;
}

function createContextOrNull() {
	if (contextLossCount >= MAX_CONTEXT_LOSSES) return null;

	try {
		const context = new PicoCAD2Context();
		context.canvas.addEventListener(
			"webglcontextlost",
			() => discardLostContext(context),
			{ once: true },
		);
		return context;
	} catch {
		return null;
	}
}

function discardLostContext(context: PicoCAD2Context) {
	if (sharedContext !== context) return;

	sharedContext = undefined;
	contextLossCount++;
	contextLossGeneration++;
	try {
		context.dispose();
	} catch {}

	for (const listener of contextLossListeners) listener();
}

function subscribeToContextLoss(listener: () => void) {
	contextLossListeners.add(listener);
	return () => {
		contextLossListeners.delete(listener);
	};
}

function useContextGeneration() {
	return useExternalStore(
		subscribeToContextLoss,
		() => contextLossGeneration,
		() => 0,
	);
}

export function TrophyContextProvider(props: { children: JSX.Element }) {
	const [value, setValue] = createSignal<TrophyCtxValue>({
		context: undefined,
		isLoading: true,
	});

	onSettled(() => {
		const syncContext = () => {
			const context = getSharedTrophyContext();
			if (context) setValue({ context });
			else if (sharedContext === null) {
				setValue({ context: undefined, isUnsupported: true });
			}
		};

		syncContext();
		return subscribeToContextLoss(syncContext);
	});

	return <TrophyCtx value={value}>{props.children}</TrophyCtx>;
}

/** Whether the trophies under the nearest `TrophyContextProvider` can't be drawn in 3D, e.g. WebGL 2 is turned off */
export function useTrophiesUnsupported(): Accessor<boolean> {
	const ctxValue = useContext(TrophyCtx);
	return () => {
		const value = ctxValue?.();
		return value !== undefined && "isUnsupported" in value;
	};
}

export function TrophyGrid(props: { children: JSX.Element; columns?: number }) {
	return (
		<div
			class={style.grid}
			style={
				props.columns
					? { "--trophy-grid-columns": String(props.columns) }
					: undefined
			}
		>
			{props.children}
		</div>
	);
}

type TrophySource = { model: string; code: string | null | undefined };

interface ShownSource {
	active: TrophySource;
	finishedSwaps: number;
}

interface ViewerSetup {
	modelState: string | null;
	previewKey: string | null;
	context: PicoCAD2Context | undefined;
	preview: boolean;
	staticOnSoftwareRendering: boolean;
	colorScheme: ColorScheme;
	fps: number;
	showAnimationProgress: boolean;
	reportsRenderStats: boolean;
}

export function Trophy(props: {
	model: string;
	code?: string | null;
	preview?: boolean;
	/** Shows the static preview until hovered, or on touch screens until its rotate button is pressed. */
	liveOnInteract?: boolean;
	/** Freezes on the current frame. Unlike toggling `preview`, keeps the viewer so the canvas never blanks. */
	paused?: boolean;
	tier?: number | null;
	tentativeTier?: number | null;
	disableCameraControls?: boolean;
	staticOnSoftwareRendering?: boolean;
	pill?: JSX.Element;
	onRenderStats?: (stats: RenderStats) => void;
	colorScheme?: ColorScheme;
	fps?: number;
	deferred?: boolean;
	showAnimationProgress?: boolean;
	/** Spells out under the placeholder why the 3D model can't be shown, for views with room for it */
	showUnsupportedText?: boolean;
}) {
	const { t } = useTranslation(["common"]);
	const ctxValue = useContext(TrophyCtx);
	const ctx = () => ctxValue?.();
	const context = () => ctx()?.context;
	const isLoadingSharedContext = () => {
		const value = ctx();
		return value !== undefined && "isLoading" in value;
	};
	const [viewerFailed, setViewerFailed] = createSignal(false);
	const isUnsupported = () => {
		const value = ctx();
		return viewerFailed() || (value !== undefined && "isUnsupported" in value);
	};
	let viewer: PicoCAD2Viewer | null = null;
	const [liveViewer, setLiveViewer] = createSignal<PicoCAD2Viewer | null>(null);
	const [error, setError] = createSignal(false);
	const [drawn, setDrawn] = createSignal(false);
	const [everDrawn, setEverDrawn] = createSignal(false);
	const [hasAnimation, setHasAnimation] = createSignal(false);
	let animationProgressElement: HTMLDivElement | undefined;
	const reducedMotion = usePrefersReducedMotion();
	const contextGeneration = useContextGeneration();
	const pill = children(() => props.pill);

	createEffect(
		contextGeneration,
		() => {
			setDrawn(false);
		},
		{ defer: true },
	);

	// on touch screens the canvas would swallow the swipes that scroll the page, so rotating is opt-in
	const isCoarsePointer = useMediaQuery("(pointer: coarse)");
	const [touchRotateOn, setTouchRotateOn] = createSignal(false);
	const [isHovered, setIsHovered] = createSignal(false);
	const preview = () =>
		Boolean(
			props.preview ||
				(props.liveOnInteract && !isHovered() && !touchRotateOn()),
		);
	const hasCameraControls = () =>
		(!preview() || Boolean(props.liveOnInteract)) &&
		!props.disableCameraControls;
	const cameraControlsOn = createMemo(
		() =>
			hasCameraControls() &&
			!preview() &&
			(!isCoarsePointer() || touchRotateOn()),
	);

	createEffect(
		() => ({ viewer: liveViewer(), on: cameraControlsOn() }),
		(current, previous) => {
			if (!current.viewer || current.viewer !== viewer) return;

			if (current.on) enableCameraControls(current.viewer);
			else if (previous?.viewer === current.viewer) {
				current.viewer.disableCameraControls();
			}
		},
	);

	createEffect(
		() => ({ paused: Boolean(props.paused), drawn: drawn() }),
		(current) => {
			if (!viewer || !current.drawn) return;

			if (current.paused) viewer.stopRenderLoop();
			else viewer.startRenderLoop(false);
		},
	);

	const source = createMemo<TrophySource>(
		() => ({ model: props.model, code: props.code }),
		{ equals: isSameSource },
	);
	const [finishedSwaps, setFinishedSwaps] = createSignal(0);
	// the source the viewer shows, trails `source` while a drawn trophy fades out to swap to a new one
	const shown = createMemo<ShownSource>((previous) => {
		const next = { active: source(), finishedSwaps: finishedSwaps() };
		if (!previous || previous.finishedSwaps !== next.finishedSwaps) return next;

		const fadesOut = untrack(() => drawn() && !reducedMotion());
		return fadesOut ? previous : next;
	});
	const active = () => shown().active;

	createEffect(source, (_source, previousSource) => {
		if (!previousSource) return;

		setError(false);
		setDrawn(false);
	});

	const swapping = () => !isSameSource(active(), source());
	const siteColorScheme = useTrophyColorScheme();
	const colorScheme = () => props.colorScheme ?? siteColorScheme();
	const previewKey = createMemo(() =>
		RENDERS_MODELS
			? trophyPreviewKey({ ...active(), colorScheme: colorScheme() })
			: null,
	);
	const previewImage = useTrophyPreviewImage(previewKey);
	const isCheckingPreviewImage = () => previewImage() === undefined;
	const showsPreviewImageOnly = createMemo(() =>
		Boolean(
			previewImage() &&
				(preview() ||
					(props.staticOnSoftwareRendering && isSoftwareRendering())),
		),
	);
	const xpVariant = createMemo(
		() => (showsPreviewImageOnly() ? null : XpTrophy.parseCode(active().code)),
		{ equals: isSameXpVariant },
	);
	const xpState = useXpTrophyState(xpVariant);
	const isLoadingXpState = () => xpVariant() !== null && xpState() === null;
	const modelState = createMemo(() =>
		showsPreviewImageOnly()
			? null
			: xpVariant()
				? xpState()
				: decompressTrophyModel(active().model),
	);

	const viewerSetup = createMemo<ViewerSetup>(
		() => ({
			modelState: modelState(),
			previewKey: previewKey(),
			context: context(),
			preview: preview(),
			staticOnSoftwareRendering: Boolean(props.staticOnSoftwareRendering),
			colorScheme: colorScheme(),
			fps: props.fps ?? 60,
			showAnimationProgress: Boolean(props.showAnimationProgress),
			reportsRenderStats: Boolean(props.onRenderStats),
		}),
		{ equals: isShallowEqual },
	);

	const markDrawn = () => {
		setDrawn(true);
		setEverDrawn(true);
	};

	const buildViewer = (canvas: HTMLCanvasElement, setup: ViewerSetup) => {
		if (setup.modelState === null) return;

		const newViewer = createViewerOrNull({
			canvas,
			context: setup.context ?? getSharedTrophyContext(),
			colorScheme: setup.colorScheme,
		});
		if (!newViewer) {
			setViewerFailed(true);
			return;
		}
		viewer = newViewer;

		try {
			newViewer.setState(JSON.parse(setup.modelState));
		} catch {
			setError(true);
			return;
		}

		configureViewer(newViewer, setup.fps);

		const presentFrame = (onPresented: () => void) => {
			if (viewer !== newViewer) return;
			if (!newViewer.draw()) {
				requestAnimationFrame(() => presentFrame(onPresented));
				return;
			}
			onPresented();
		};

		// render loops starve the main thread on software WebGL, so surfaces
		// showing many trophies without GPU acceleration draw a single static frame
		if (
			setup.preview ||
			(setup.staticOnSoftwareRendering && isSoftwareRendering())
		) {
			newViewer.whenReady().then(() =>
				presentFrame(() => {
					storeTrophyPreview(setup.previewKey, canvas);
					newViewer.dispose();
					viewer = null;
					markDrawn();
				}),
			);
			return;
		}

		const animationDuration = newViewer.modelInfo?.animationDuration ?? 0;
		const tracksAnimationProgress = Boolean(
			setup.showAnimationProgress && animationDuration > 0,
		);
		setHasAnimation(tracksAnimationProgress);

		const statsContext = setup.context;
		if ((statsContext && setup.reportsRenderStats) || tracksAnimationProgress) {
			setFrameListener(newViewer, () => {
				if (statsContext) props.onRenderStats?.({ ...statsContext.stats });
				animationProgressElement?.style.setProperty(
					"--animation-progress",
					String(newViewer.animation.time / animationDuration),
				);
			});
		}

		newViewer.whenReady().then(() =>
			presentFrame(() => {
				storeTrophyPreview(setup.previewKey, canvas);
				if (!props.paused) newViewer.startRenderLoop(false);
				markDrawn();
			}),
		);

		setLiveViewer(newViewer);
	};

	// set up with the canvas, torn down with it or rebuilt when what it shows changes
	const viewerOnCanvas = () => {
		let canvas: HTMLCanvasElement | undefined;
		createEffect(viewerSetup, (setup) => {
			if (canvas) buildViewer(canvas, setup);

			return () => {
				viewer?.dispose();
				viewer = null;
			};
		});

		return (element: HTMLCanvasElement) => {
			canvas = element;
		};
	};

	const effectiveTier = () => props.tier ?? props.tentativeTier ?? null;
	const containerStyle = (): JSX.CSSProperties | undefined => {
		const tier = effectiveTier();
		return tier
			? {
					"--tier-bg": `var(--tier-bg-${tier})`,
					"--tier-text": `var(--tier-text-${tier})`,
				}
			: undefined;
	};

	const pills = () => (
		<>
			{props.tier ? (
				<div class={style.tierPill}>
					<TierPill tier={props.tier} />
				</div>
			) : props.tentativeTier ? (
				<div class={style.tierPill}>
					<TierPill tier={props.tentativeTier} isTentative />
				</div>
			) : null}
			{pill() ? (
				<div class={style.cornerPill} data-testid="trophy-corner-pill">
					{pill()}
				</div>
			) : null}
		</>
	);

	const finishSwap = () => {
		if (swapping()) setFinishedSwaps((count) => count + 1);
	};

	const showsCanvas = () =>
		!(
			props.deferred ||
			isLoadingSharedContext() ||
			isLoadingXpState() ||
			isCheckingPreviewImage() ||
			!RENDERS_MODELS
		);
	const onPointerEnter = (event: PointerEvent) => {
		if (props.liveOnInteract && event.pointerType === "mouse") {
			setIsHovered(true);
		}
	};
	const onPointerLeave = () => setIsHovered(false);
	const rotateToggle = () =>
		hasCameraControls() && isCoarsePointer() && everDrawn() ? (
			<SendouButton
				class={style.rotateToggle}
				variant={touchRotateOn() ? "primary" : "outlined"}
				size="small"
				shape="circle"
				icon={<Rotate3d />}
				aria-label={t("common:trophies.rotate")}
				aria-pressed={touchRotateOn() ? "true" : "false"}
				onClick={() => setTouchRotateOn(!touchRotateOn())}
			/>
		) : null;
	const showsPlaceholderImage = () =>
		Boolean(previewImage() && !drawn() && !swapping());

	return (
		<Switch
			fallback={
				<div
					class={style.container}
					style={containerStyle()}
					aria-busy={drawn() ? "false" : "true"}
					onPointerEnter={onPointerEnter}
					onPointerLeave={onPointerLeave}
				>
					<Show
						when={showsCanvas() ? contextGeneration() + 1 : null}
						keyed
						fallback={<div class={style.trophy} />}
					>
						{(_generation) => (
							<canvas
								ref={viewerOnCanvas()}
								class={[
									style.trophy,
									{
										[style.visible]: drawn(),
										[style.instant]: Boolean(previewImage() && !swapping()),
										[style.interactive]: cameraControlsOn(),
									},
								]}
								onTransitionEnd={finishSwap}
							/>
						)}
					</Show>
					{previewImage() && showsPlaceholderImage() ? (
						<img
							src={previewImage() ?? undefined}
							alt=""
							draggable="false"
							class={style.placeholderImage}
						/>
					) : null}
					{hasAnimation() ? (
						<div
							ref={(element) => {
								animationProgressElement = element;
							}}
							class={style.animationProgress}
							data-testid="trophy-animation-progress"
						/>
					) : null}
					{everDrawn() || swapping() || showsPlaceholderImage() ? null : (
						<div class={style.loading}>
							<div class={style.spinner} />
						</div>
					)}
					{rotateToggle()}
					{pills()}
				</div>
			}
		>
			<Match when={previewImage() && showsPreviewImageOnly()}>
				<div
					class={style.container}
					style={containerStyle()}
					aria-busy={drawn() ? "false" : "true"}
					onPointerEnter={onPointerEnter}
					onPointerLeave={onPointerLeave}
				>
					<Show when={contextGeneration() + 1} keyed>
						{(_generation) => (
							<img
								src={previewImage() ?? undefined}
								alt=""
								draggable="false"
								class={[style.trophy, { [style.visible]: drawn() }]}
								onLoad={markDrawn}
								onTransitionEnd={finishSwap}
							/>
						)}
					</Show>
					{rotateToggle()}
					{pills()}
				</div>
			</Match>
			<Match when={isUnsupported()}>
				<div class={style.container} style={containerStyle()}>
					<div
						class={[
							style.trophy,
							style.error,
							style.unsupported,
							style.visible,
						]}
						role="img"
						aria-label={t("common:trophies.unsupported")}
						title={
							props.showUnsupportedText
								? undefined
								: t("common:trophies.unsupported")
						}
					>
						<TrophyIcon size={48} />
						{props.showUnsupportedText ? (
							<p class={style.unsupportedText}>
								{t("common:trophies.unsupported")}
							</p>
						) : null}
					</div>
					{pills()}
				</div>
			</Match>
			<Match when={error() || (modelState() === null && !isLoadingXpState())}>
				<div class={style.container} style={containerStyle()}>
					<div class={[style.trophy, style.error]}>
						<Ban size={48} />
					</div>
					{pills()}
				</div>
			</Match>
		</Switch>
	);
}

function isSameSource(a: TrophySource, b: TrophySource) {
	return a.model === b.model && a.code === b.code;
}

function isSameXpVariant(
	a: XpTrophy.Variant | null,
	b: XpTrophy.Variant | null,
) {
	if (a === null || b === null) return a === b;

	return XpTrophy.code(a) === XpTrophy.code(b);
}

function createViewerOrNull({
	canvas,
	context,
	colorScheme,
}: {
	canvas: HTMLCanvasElement;
	context: PicoCAD2Context | undefined;
	colorScheme: ColorScheme;
}) {
	// without a shared context the viewer would try to create its own, which already failed
	if (!context) return null;

	try {
		return new PicoCAD2Viewer({
			canvas,
			context,
			resolution: { width: 128, height: 128, scale: 4 },
			clampCameraDistance: {
				enabled: true,
				minimumDistance: 3,
			},
			colorScheme,
		});
	} catch {
		return null;
	}
}

function enableCameraControls(viewer: PicoCAD2Viewer) {
	viewer.enableCameraControls({
		spinInertiaFactor: 0.95,
		pan: false,
		rotate: true,
		zoom: true,
		useFixedOnInteract: {
			enabled: true,
			delayBeforeRestore: 1000,
			restoreTime: 1000,
		},
	});
}

function configureViewer(viewer: PicoCAD2Viewer, fps: number) {
	viewer.setResolution(128, 128, 4);
	viewer.leftTag = null;
	viewer.rightTag = null;
	viewer.animation.loop = true;
	viewer.animation.speed = 1;
	viewer.clampCameraDistance = { enabled: true, minimumDistance: 3 };
	viewer.maxFps = fps;
	viewer.cameraMode = "spin";
	viewer.cameraModeSpeed = 5;
	viewer.animation.setTime(0);
}

function setFrameListener(viewer: PicoCAD2Viewer, onFrame: () => void) {
	viewer.onFrame = onFrame;
}

function useTrophyColorScheme(): Accessor<ColorScheme> {
	const { userTheme, htmlThemeClass } = useTheme();

	return () => {
		if (userTheme() === "auto") return "auto";

		return htmlThemeClass() || "auto";
	};
}

let softwareRenderingDetected: boolean | undefined;

function isSoftwareRendering() {
	if (softwareRenderingDetected !== undefined) return softwareRenderingDetected;
	if (typeof document === "undefined") return false;

	const gl = document
		.createElement("canvas")
		.getContext("webgl2", { failIfMajorPerformanceCaveat: true });
	softwareRenderingDetected = !gl;
	gl?.getExtension("WEBGL_lose_context")?.loseContext();

	return softwareRenderingDetected;
}
