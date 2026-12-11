// twin-of: ScenePicker.tsx@e8518447774a
import type { JSX } from "@solidjs/web";
import { createEffect, For } from "solid-js";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { BROADCAST_SCENE_GROUPS } from "../broadcast-cast-constants";
import { SCENE_ICONS } from "../broadcast-cast-icons";
import type { CastScene } from "../broadcast-cast-types";
import styles from "./ScenePicker.module.css";

/** Number keys 1–9 and 0 pick these, in this order. */
const SCENES_BY_HOTKEY: CastScene[] = BROADCAST_SCENE_GROUPS.flatMap(
	(group) => group.scenes,
).slice(0, 10);

/**
 * Every scene as a tile with its icon and hotkey, in its group. `renderTile` makes the button picking the scene
 * out of the tile's props, e.g. one submitting it. Scenes `isDisabled` gives can't be picked.
 */
export function ScenePicker(props: {
	selected: CastScene;
	liveScene?: CastScene;
	isDisabled?: (scene: CastScene) => boolean;
	renderTile: (
		scene: CastScene,
		tile: { class: string; isDisabled: boolean; children: JSX.Element },
	) => JSX.Element;
}) {
	const { t } = useTranslation(["broadcast"]);

	return (
		<div class={styles.groups}>
			{BROADCAST_SCENE_GROUPS.map((group) => (
				<fieldset class={styles.group}>
					<legend class={styles.groupLabel}>
						{t(`broadcast:dashboard.sceneGroup.${group.key}`)}
					</legend>
					<For each={group.scenes}>
						{(scene) => {
							const Icon = SCENE_ICONS[scene];
							const hotkeyIdx = SCENES_BY_HOTKEY.indexOf(scene);

							return (
								<>
									{props.renderTile(scene, {
										get class() {
											return props.selected === scene
												? `${styles.tile} ${styles.tileSelected}`
												: styles.tile;
										},
										get isDisabled() {
											return props.isDisabled?.(scene) ?? false;
										},
										get children() {
											return (
												<>
													{props.liveScene === scene ? (
														<span class={styles.liveBadge}>
															{t("broadcast:dashboard.live")}
														</span>
													) : null}
													{hotkeyIdx === -1 ? null : (
														<>
															{/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a kbd is not focusable, the rule misreads Solid's attribute */}
															<kbd class={styles.keycap} aria-hidden="true">
																{(hotkeyIdx + 1) % 10}
															</kbd>
														</>
													)}
													<Icon class={styles.icon} />
													{t(`broadcast:scene.${scene}`)}
												</>
											);
										},
									})}
								</>
							);
						}}
					</For>
				</fieldset>
			))}
		</div>
	);
}

/**
 * The number keys pick the scene their {@link ScenePicker} tile shows, unless `isDisabled` gives it. `selected` is an
 * accessor.
 */
export function useSceneHotkeys(options: {
	selected: () => CastScene;
	isDisabled?: (scene: CastScene) => boolean;
	onSelect: (scene: CastScene) => void;
}) {
	createEffect(options.selected, (selected) => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (!isShortcut(event) || !/^\d$/.test(event.key)) return;

			// 1 is the first scene, 0 the tenth
			const scene = SCENES_BY_HOTKEY[(Number(event.key) + 9) % 10];
			if (!scene || scene === selected || options.isDisabled?.(scene)) {
				return;
			}

			options.onSelect(scene);
		};

		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	});
}

/** A key press without modifiers that isn't typing into a field or meant for an open popover or dialog. */
function isShortcut(event: KeyboardEvent) {
	if (
		event.repeat ||
		event.ctrlKey ||
		event.metaKey ||
		event.altKey ||
		event.shiftKey
	) {
		return false;
	}

	const target = event.target;
	if (!(target instanceof HTMLElement)) return true;

	const isTyping =
		target.isContentEditable ||
		target instanceof HTMLTextAreaElement ||
		target instanceof HTMLSelectElement ||
		(target instanceof HTMLInputElement &&
			!["radio", "checkbox", "button", "submit"].includes(target.type));

	return !isTyping && !target.closest("[popover], dialog");
}
