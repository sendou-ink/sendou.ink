import { dynamic } from "@solidjs/web";
import { type Component, createMemo, createSignal, For, Show } from "solid-js";
import { useHydrated } from "~/hooks/useHydrated";
import {
	type BroadcastThemeClasses,
	resolveThemeClasses,
} from "../broadcast-theme";
import type {
	BroadcastState,
	BroadcastStingerVariant,
	BroadcastTransition,
	BroadcastView,
} from "../broadcast-types";
import { combineStyles, splitLeadingImports } from "../broadcast-utils";
import * as ThemeSettings from "../core/ThemeSettings";
import layout from "./BroadcastOverlay.layout.module.css";
import look from "./BroadcastOverlay.module.css";

const styles = combineStyles(look, layout);

/** What a scene set registers into the overlay: how it draws its scenes and the stinger over them, and its theme stylesheets. */
export interface BroadcastSceneSet<State extends BroadcastState> {
	/** Draws the scene of the view, `state[view].scene`. */
	Scene: Component<{ state: State; view: BroadcastView }>;
	/**
	 * Covers the screen as a stinger Take plays, the scene underneath changing once it calls `onCovered`. Calls
	 * `onDone` once it has revealed the new scene. Picks what it shows by `fromScene`, the scene it covers, unless
	 * given its `variant`.
	 */
	Stinger: Component<{
		state: State;
		view: BroadcastView;
		fromScene: State[BroadcastView]["scene"];
		variant?: BroadcastStingerVariant;
		onCovered: () => void;
		onDone: () => void;
	}>;
	/**
	 * Stays mounted under the scene layers whatever is on air, e.g. so a connection lives on from scene to scene.
	 * `layers` are the scene layers on screen, the one coming in first.
	 */
	Underlay?: Component<{
		state: State;
		view: BroadcastView;
		layers: BroadcastSceneLayer<State>[];
	}>;
	/** Classes of its stylesheets, which the custom CSS refers to as `.{stylesheet}-{class}`. */
	themeClasses: BroadcastThemeClasses;
}

/** A scene layer on screen: the state it shows and how it is fading, if it is. */
export interface BroadcastSceneLayer<State extends BroadcastState> {
	state: State;
	transition?: "in" | "out";
}

interface Stage<State extends BroadcastState> {
	/** What changing makes the overlay transition: the Take on live, the staged scene on next. */
	cue: string;
	rehearsals: number;
	/** Last state rendered, what the outgoing scene keeps showing while it transitions out. */
	seen: State;
	/** Id of the scene layer on screen, a new one mounts the scene again playing its entrance. */
	layerId: number;
	/** How the scene layer on screen came in, its entrance waits for a stinger to reveal it. */
	entrance: BroadcastTransition | null;
	/** Shown by the scene layer instead of the latest state until the stinger covers the screen. */
	frozen: State | null;
	/** Scene layer fading out over the new one, still mounted as it was so its animations don't play again. */
	leaving: {
		layerId: number;
		state: State;
		entrance: BroadcastTransition | null;
	} | null;
	/** Id the scene layer takes once the playing stinger covers the screen. */
	stingerId: number | null;
	/** The scene the playing stinger covers: what was on air, or on next what is on air as the staged state goes on air after it. */
	stingerFromScene: State[BroadcastView]["scene"];
}

/**
 * The scene of the broadcast on the 1920×1080 canvas of an OBS browser source, drawn by the scene set, the custom CSS
 * applied on top. A Take plays the transition it was made with: a cut, a crossfade or the scene set's stinger that
 * covers the screen and changes the scene underneath while covered.
 */
export function BroadcastOverlay<State extends BroadcastState>(props: {
	sceneSet: BroadcastSceneSet<State>;
	state: State;
	/** What is on air or what is staged for the next Take. */
	view: BroadcastView;
	/** Bumping it plays the staged transition again without a Take, to preview it. */
	rehearsals?: number;
	/** The stinger to play whatever the scenes, otherwise the scene set's Stinger picks it. */
	stinger?: BroadcastStingerVariant;
}) {
	const [stage, setStage] = createSignal<Stage<State>>(
		(previous: Stage<State> | undefined) => {
			const state = props.state;
			const view = props.view;
			const rehearsals = props.rehearsals ?? 0;
			const producer = state[view];
			const cue = view === "live" ? String(state.takeId) : producer.scene;

			if (!previous) {
				return {
					cue,
					rehearsals,
					seen: state,
					layerId: 0,
					entrance: null,
					frozen: null,
					leaving: null,
					stingerId: null,
					stingerFromScene: producer.scene,
				};
			}

			if (previous.cue !== cue || previous.rehearsals !== rehearsals) {
				// on next only a rehearsal plays the staged transition, a scene picked is just crossfaded to
				const transition =
					view === "live" || previous.rehearsals !== rehearsals
						? producer.transition
						: "fade";
				return nextStage({
					stage: previous,
					state,
					view,
					cue,
					rehearsals,
					transition,
				});
			}
			if (previous.seen !== state) return { ...previous, seen: state };

			return previous;
		},
	);

	const Underlay = dynamic(() => props.sceneSet.Underlay);
	const Stinger = dynamic(() => props.sceneSet.Stinger);
	const shown = () => stage().frozen ?? props.state;
	const layers = (): BroadcastSceneLayer<State>[] => [
		{ state: shown(), transition: stage().leaving ? "in" : undefined },
		...(stage().leaving
			? [{ state: stage().leaving!.state, transition: "out" as const }]
			: []),
	];
	// the scene layer on screen fading out stays the same element, so its animations don't play again
	const sceneLayers = () => {
		const current = stage();
		const leaving = current.leaving;

		return [
			...(leaving
				? [
						{
							layerId: leaving.layerId,
							state: leaving.state,
							transition: "out" as const,
							entrance: leaving.entrance,
						},
					]
				: []),
			{
				layerId: current.layerId,
				state: shown(),
				transition: leaving ? ("in" as const) : undefined,
				entrance: current.entrance,
			},
		];
	};
	const stingerKey = () => {
		const stingerId = stage().stingerId;

		return stingerId !== null ? String(stingerId) : undefined;
	};

	return (
		<>
			<div
				class={styles.canvas}
				// sendou.ink's own components in the scenes follow its dark theme, as the overlay's tokens do
				data-theme="dark"
				data-broadcast="true"
			>
				{props.sceneSet.Underlay ? (
					<Underlay state={props.state} view={props.view} layers={layers()} />
				) : null}
				<For each={sceneLayers()} keyed={(layer) => layer.layerId}>
					{(layer) => (
						<SceneLayer
							Scene={props.sceneSet.Scene}
							state={layer().state}
							view={props.view}
							transition={layer().transition}
							entrance={layer().entrance}
							onTransitionDone={() => {
								if (layer().transition !== "out") return;

								setStage((current) => ({ ...current, leaving: null }));
							}}
						/>
					)}
				</For>
				<Show when={stingerKey()} keyed>
					{(key) => {
						const stingerId = Number(key);

						return (
							<Stinger
								state={props.state}
								view={props.view}
								fromScene={stage().stingerFromScene}
								variant={props.stinger}
								onCovered={() =>
									setStage((current) =>
										current.stingerId === stingerId &&
										current.layerId !== stingerId
											? {
													...current,
													frozen: null,
													leaving: null,
													layerId: stingerId,
													entrance: "stinger",
												}
											: current,
									)
								}
								onDone={() =>
									setStage((current) =>
										current.stingerId === stingerId
											? { ...current, stingerId: null }
											: current,
									)
								}
							/>
						);
					}}
				</Show>
			</div>
			<ThemeStyles
				css={props.state.settings.css}
				variables={props.state.settings.variables}
				classes={props.sceneSet.themeClasses}
			/>
		</>
	);
}

/**
 * The custom CSS, unlayered, so it beats the overlays' own (layered) styles without specificity fights, followed by
 * the theme settings so a value set in the designer's form wins over the custom CSS. The `@import`s (web fonts) load
 * once hydrated: as the page loads, a slow font host would hold up the scripts.
 */
function ThemeStyles(props: {
	css: string;
	variables: ThemeSettings.ThemeVariables;
	classes: BroadcastThemeClasses;
}) {
	const isHydrated = useHydrated();
	// a `<style>` is written again whenever what it reads runs: these change with the theme only, not with every state
	const css = createMemo(() => props.css);
	const split = createMemo(() => splitLeadingImports(css()));
	const settings = createMemo(() => ThemeSettings.block(props.variables));

	return (
		<>
			{split().imports && isHydrated() ? (
				<style innerHTML={escapeStyleText(split().imports)} />
			) : null}
			{split().rest ? (
				<style
					innerHTML={escapeStyleText(
						resolveThemeClasses(split().rest, props.classes),
					)}
				/>
			) : null}
			{settings() ? <style innerHTML={escapeStyleText(settings())} /> : null}
		</>
	);
}

function nextStage<State extends BroadcastState>({
	stage,
	state,
	view,
	cue,
	rehearsals,
	transition,
}: {
	stage: Stage<State>;
	state: State;
	view: BroadcastView;
	cue: string;
	rehearsals: number;
	transition: BroadcastTransition;
}): Stage<State> {
	const base = { ...stage, cue, rehearsals, seen: state };
	const outgoing = stage.frozen ?? stage.seen;
	const nextId = Math.max(stage.layerId, stage.stingerId ?? 0) + 1;

	switch (transition) {
		case "stinger":
			// a stinger started before the last one covered the screen keeps the scene that was on air frozen
			return {
				...base,
				frozen: outgoing,
				stingerId: nextId,
				stingerFromScene:
					view === "live" ? outgoing.live.scene : state.live.scene,
			};
		case "fade":
			return {
				...base,
				frozen: null,
				leaving: {
					layerId: stage.layerId,
					state: outgoing,
					entrance: stage.entrance,
				},
				layerId: nextId,
				entrance: "fade",
				stingerId: null,
			};
		default: {
			const isSceneChanged = outgoing[view].scene !== state[view].scene;

			return {
				...base,
				frozen: null,
				leaving: null,
				// the scene staying on a cut stays mounted, only its values change
				layerId: isSceneChanged ? nextId : stage.layerId,
				entrance: isSceneChanged ? "cut" : stage.entrance,
				stingerId: null,
			};
		}
	}
}

function SceneLayer<State extends BroadcastState>(props: {
	Scene: BroadcastSceneSet<State>["Scene"];
	state: State;
	view: BroadcastView;
	transition?: "in" | "out";
	entrance?: BroadcastTransition | null;
	onTransitionDone?: () => void;
}) {
	const Scene = dynamic(() => props.Scene);

	return (
		<div
			class={styles.scene}
			data-scene={props.state[props.view].scene}
			data-transition={props.transition}
			data-entrance={props.entrance ?? undefined}
			onAnimationEnd={(event) => {
				if (event.target === event.currentTarget) props.onTransitionDone?.();
			}}
		>
			<Scene state={props.state} view={props.view} />
		</div>
	);
}

/** Keeps the text from closing the `<style>` element, `\3c` being `<` escaped in CSS. */
function escapeStyleText(css: string) {
	return css.replaceAll("<", "\\3c ");
}
