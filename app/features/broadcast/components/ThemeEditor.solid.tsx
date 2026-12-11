// twin-of: ThemeEditor.tsx@9bbb4e679a96

import type { JSX } from "@solidjs/web";
import * as R from "remeda";
import {
	createSignal,
	createUniqueId,
	For,
	Match,
	type Setter,
	Show,
	Switch,
} from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { FormMessage } from "~/components/FormMessage";
import { RotateCcw } from "~/components/icons/lucide";
import { createSeededSignal } from "~/hooks/seeded-signal.solid";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	BROADCAST_CSS_MAX_LENGTH,
	BROADCAST_WEAPON_IMAGES,
} from "../broadcast-constants";
import { BROADCAST_SHARED_SETTINGS } from "../broadcast-theme-sources";
import type { BroadcastWeaponImages } from "../broadcast-types";
import * as ThemeCss from "../core/ThemeCss";
import * as ThemeSettings from "../core/ThemeSettings";
import { Choice } from "./Choice";
import styles from "./ThemeEditor.module.css";

/** A theme as the designer saves it: the settings set in its form and the custom CSS. */
export interface Theme {
	css: string;
	variables: ThemeSettings.ThemeVariables;
}

/** A ready-made theme the editor loads in place of what is being edited. */
export interface ThemePreset extends Theme {
	key: string;
	label: string;
}

/** Settings of an overlay stylesheet, shown as a group titled after it. */
export interface StylesheetSettings {
	stylesheet: string;
	settings: ThemeSettings.ThemeSetting[];
}

/** The picker's options that aren't presets: the default styles, and the theme when it is no preset as it is. */
const DEFAULT_PRESET_KEY = "default";
const OWN_PRESET_KEY = "own";

/** The shared settings' group open to begin with. */
const OPEN_SHARED_GROUP = "colors";

/** The theme being edited, its custom CSS as typed along with the last of it that parsed. */
export interface ThemeDraft {
	text: string;
	/** What the preview shows and is saved, the text as of the last time it parsed. */
	css: string;
	error: ThemeCss.CssError | null;
	variables: ThemeSettings.ThemeVariables;
}

/**
 * The editor's draft of the theme starting from the saved one, and whether it has changed or can't be saved. `saved`
 * is an accessor (the draft starts from its first value), so are `draft`, `isChanged` and `hasErrors`.
 */
export function useThemeDraft(saved: () => Theme) {
	const [draft, setDraft] = createSeededSignal<ThemeDraft>(() =>
		draftOf(saved()),
	);
	const isChanged = () =>
		draft().text !== saved().css ||
		!R.isDeepEqual(draft().variables, saved().variables);
	const hasErrors = () =>
		draft().error !== null ||
		Object.values(draft().variables).some(
			(value) => !ThemeSettings.isValidValue(value),
		);

	return { draft, setDraft, isChanged, hasErrors };
}

/**
 * Editor of a scene set's theme, top to bottom: a preset to start from, the settings (theme variables as form
 * inputs, the ones of every scene and the ones of the scene previewed) and under "Advanced" the custom CSS, with the
 * default CSS of the scene previewed to copy from. A preset picked replaces the settings and custom CSS with its own.
 */
export function ThemeEditor(props: {
	presets: ThemePreset[];
	draft: ThemeDraft;
	setDraft: Setter<ThemeDraft>;
	weaponImages: BroadcastWeaponImages;
	setWeaponImages: (weaponImages: BroadcastWeaponImages) => void;
	/** Settings of parts showing over every scene besides the shared ones, e.g. the stinger's. */
	everywhereSettings: StylesheetSettings[];
	sceneLabel: string;
	/** Settings of the stylesheets of the scene previewed. */
	sceneSettings: StylesheetSettings[];
	/** The default styles of the scene previewed as theme CSS, read-only to copy from. */
	sceneDefaultCss: string;
	/** Font families the overlays have, suggested for the font settings. */
	fonts: readonly string[];
	isTooLong: boolean;
}) {
	const { t } = useTranslation(["broadcast", "common", "forms"]);
	/** The preset picked over a theme of one's own, loaded once confirmed. */
	const [presetToConfirm, setPresetToConfirm] =
		createSignal<ThemePreset | null>(null);
	const [isAdvancedOpen, setIsAdvancedOpen] = createSeededSignal(
		() => props.draft.text !== "",
	);
	const fontListId = createUniqueId();

	const presetOptions = (): ThemePreset[] => [
		{
			key: DEFAULT_PRESET_KEY,
			label: t("broadcast:design.preset.default"),
			css: "",
			variables: {},
		},
		...props.presets,
	];
	// custom CSS that doesn't parse is being worked on, whatever its last text that did is
	const loadedPreset = () =>
		props.draft.error || props.draft.text !== props.draft.css
			? undefined
			: presetOptions().find(
					(preset) =>
						preset.css === props.draft.css &&
						R.isDeepEqual(preset.variables, props.draft.variables),
				);

	const loadPreset = (preset: ThemePreset) => {
		props.setDraft(draftOf(preset));
		setPresetToConfirm(null);
	};

	const pickPreset = (key: string) => {
		const loaded = loadedPreset();
		const preset = presetOptions().find((candidate) => candidate.key === key);
		if (!preset || preset.key === loaded?.key) return;

		if (loaded) {
			loadPreset(preset);
		} else {
			setPresetToConfirm(preset);
		}
	};

	const setVariable = (name: string, value: string | null) =>
		props.setDraft((current) => ({
			...current,
			variables:
				value === null
					? R.omit(current.variables, [name])
					: { ...current.variables, [name]: value },
		}));

	const editCss = (text: string) =>
		props.setDraft((current) => {
			const error = ThemeCss.syntaxError(text);

			return { ...current, text, error, css: error ? current.css : text };
		});

	const fieldOf = (setting: ThemeSettings.ThemeSetting, label: string) => (
		<SettingField
			setting={setting}
			label={label}
			value={props.draft.variables[setting.name]}
			onChange={(value) => setVariable(setting.name, value)}
			fontListId={fontListId}
		/>
	);

	const savedCss = () =>
		[props.draft.css, ThemeSettings.block(props.draft.variables)]
			.filter(Boolean)
			.join("\n\n");

	return (
		<section class={["stack md-plus", styles.editor]}>
			<Choice
				label={t("broadcast:design.preset")}
				value={loadedPreset()?.key ?? OWN_PRESET_KEY}
				options={[
					...presetOptions().map((preset) => ({
						value: preset.key,
						label: preset.label,
					})),
					...(loadedPreset()
						? []
						: [
								{
									value: OWN_PRESET_KEY,
									label: t("broadcast:design.preset.own"),
								},
							]),
				]}
				onChange={pickPreset}
			/>
			<SendouDialog
				isOpen={presetToConfirm() !== null}
				heading={t("broadcast:design.presetConfirm.heading")}
				onClose={() => setPresetToConfirm(null)}
			>
				<div class="stack md">
					<p class="text-sm text-lighter">
						{t("broadcast:design.presetConfirm.description", {
							preset: presetToConfirm()?.label,
						})}
					</p>
					<div class="stack horizontal sm justify-end">
						<SendouButton
							variant="outlined"
							onClick={() => setPresetToConfirm(null)}
						>
							{t("common:actions.cancel")}
						</SendouButton>
						<SendouButton
							variant="destructive"
							onClick={() => {
								const preset = presetToConfirm();
								if (preset) loadPreset(preset);
							}}
							testId="broadcast-design-preset-confirm"
						>
							{t("broadcast:design.presetConfirm.submit")}
						</SendouButton>
					</div>
				</div>
			</SendouDialog>

			<datalist id={fontListId}>
				<For each={props.fonts}>{(font) => <option value={font} />}</For>
			</datalist>

			<section class="stack md">
				<h2 class={styles.heading}>
					{t("broadcast:design.settings.everywhere")}
				</h2>
				<Choice
					label={t("forms:labels.broadcastWeaponImages")}
					value={props.weaponImages}
					options={BROADCAST_WEAPON_IMAGES.map((option) => ({
						value: option,
						label: t(`forms:options.broadcastWeaponImages.${option}`),
					}))}
					onChange={(weaponImages) => props.setWeaponImages(weaponImages)}
				/>
				{BROADCAST_SHARED_SETTINGS.map(({ group, settings }) => (
					<SettingsGroup
						title={t(`broadcast:design.settings.group.${group}`)}
						defaultOpen={group === OPEN_SHARED_GROUP}
					>
						{settings.map((setting) =>
							fieldOf(setting, t(`broadcast:design.setting.${setting.key}`)),
						)}
					</SettingsGroup>
				))}
				<For
					each={props.everywhereSettings}
					keyed={(group) => group.stylesheet}
				>
					{(group) => (
						<SettingsGroup title={humanize(group().stylesheet)}>
							<For each={group().settings} keyed={(setting) => setting.name}>
								{(setting) => (
									<>
										{fieldOf(setting(), labelOf(setting(), group().settings))}
									</>
								)}
							</For>
						</SettingsGroup>
					)}
				</For>
			</section>

			<section class="stack md">
				<h2 class={styles.heading}>
					{t("broadcast:design.settings.scene", { scene: props.sceneLabel })}
				</h2>
				{props.sceneSettings.length === 0 ? (
					<p class="text-sm text-lighter">
						{t("broadcast:design.settings.sceneNone")}
					</p>
				) : null}
				<For each={props.sceneSettings} keyed={(group) => group.stylesheet}>
					{(group, i) => (
						<SettingsGroup
							title={humanize(group().stylesheet)}
							defaultOpen={i() === 0}
						>
							<For each={group().settings} keyed={(setting) => setting.name}>
								{(setting) => (
									<>
										{fieldOf(setting(), labelOf(setting(), group().settings))}
									</>
								)}
							</For>
						</SettingsGroup>
					)}
				</For>
			</section>

			<details
				class={styles.advanced}
				open={isAdvancedOpen()}
				onToggle={(event) => setIsAdvancedOpen(event.currentTarget.open)}
			>
				<summary class={styles.heading}>
					{t("broadcast:design.advanced")}
				</summary>
				<div class="stack md mt-3">
					<FormMessage type="info" spaced={false}>
						{t("broadcast:design.customHint")}
					</FormMessage>
					<div class="stack xs">
						<textarea
							class={styles.code}
							value={props.draft.text}
							onInput={(event) => editCss(event.currentTarget.value)}
							onKeyDown={insertTabOnTab}
							spellcheck="false"
							autocapitalize="off"
							autocomplete="off"
							aria-label={t("broadcast:design.custom")}
							data-testid="broadcast-design-editor"
						/>
						<Show when={props.draft.error}>
							{(error) => (
								<p class="text-xs text-error" role="alert">
									{t("broadcast:design.syntaxError", {
										line: error().line,
										reason: error().reason,
									})}
								</p>
							)}
						</Show>
					</div>
					<details class={styles.result}>
						<summary class="text-sm font-semi-bold">
							{t("broadcast:design.defaultCss", { scene: props.sceneLabel })}
						</summary>
						<textarea
							class={[styles.code, styles.readOnly]}
							value={props.sceneDefaultCss}
							readonly
							spellcheck="false"
							aria-label={t("broadcast:design.defaultCss", {
								scene: props.sceneLabel,
							})}
						/>
					</details>
					<details class={styles.result}>
						<summary class="text-sm font-semi-bold">
							{t("broadcast:design.result", {
								length: props.draft.css.length,
								max: BROADCAST_CSS_MAX_LENGTH,
							})}
						</summary>
						<pre class={styles.code}>
							{savedCss() || t("broadcast:design.noChanges")}
						</pre>
					</details>
				</div>
			</details>
			{props.isTooLong ? (
				<p class="text-xs text-error" role="alert">
					{t("broadcast:design.tooLong", { max: BROADCAST_CSS_MAX_LENGTH })}
				</p>
			) : null}
		</section>
	);
}

function SettingsGroup(props: {
	title: string;
	defaultOpen?: boolean;
	children: JSX.Element;
}) {
	const [isOpen, setIsOpen] = createSeededSignal(
		() => props.defaultOpen ?? false,
	);

	return (
		<details
			class={styles.group}
			open={isOpen()}
			onToggle={(event) => setIsOpen(event.currentTarget.open)}
		>
			<summary class="text-sm font-semi-bold">{props.title}</summary>
			<div class={styles.fields}>{props.children}</div>
		</details>
	);
}

/**
 * A setting's input, empty while it isn't set (showing its default) and with a button resetting it. A value the
 * input can't show as its kind (a color picker can't show a gradient, say) is shown as text.
 */
function SettingField(props: {
	setting: ThemeSettings.ThemeSetting;
	label: string;
	value: string | undefined;
	onChange: (value: string | null) => void;
	fontListId: string;
}) {
	const { t } = useTranslation(["broadcast"]);
	const id = createUniqueId();
	const isInvalid = () =>
		props.value !== undefined && !ThemeSettings.isValidValue(props.value);
	const shown = () => props.value ?? props.setting.defaultValue;
	const number = () =>
		props.value === undefined
			? null
			: ThemeSettings.numberOf(props.value, props.setting.unit);
	const imageUrl = () =>
		props.value === undefined ? "" : ThemeSettings.imageUrlOf(props.value);
	/** The input the setting shows its value in: text when its kind's can't show it. */
	const inputKind = () => {
		switch (props.setting.kind) {
			case "color":
				return "color";
			case "number":
				return props.value !== undefined && number() === null
					? "text"
					: "number";
			case "image":
				return imageUrl() === null ? "text" : "image";
			default:
				return "text";
		}
	};

	const onText = (text: string) => props.onChange(text.trim() ? text : null);

	const textInput = () => (
		<input
			id={id}
			class="in-container"
			value={props.value ?? ""}
			placeholder={props.setting.defaultValue}
			onInput={(event) => onText(event.currentTarget.value)}
			list={props.setting.kind === "font" ? props.fontListId : undefined}
			spellcheck="false"
			aria-invalid={isInvalid() ? "true" : undefined}
		/>
	);

	return (
		<div
			class={styles.field}
			data-testid={`broadcast-setting-${props.setting.name}`}
		>
			<label for={id} class={styles.label} title={props.setting.name}>
				{props.label}
				{props.setting.hint ? (
					<span class="text-xxs text-lighter">{props.setting.hint}</span>
				) : null}
			</label>
			<div class={styles.control}>
				<div
					class={[
						"input-container",
						styles.input,
						{ [styles.invalid]: isInvalid() },
					]}
				>
					<Switch fallback={textInput()}>
						<Match when={inputKind() === "color"}>
							<span
								class={styles.swatch}
								style={isInvalid() ? undefined : { background: shown() }}
							>
								<input
									type="color"
									value={hexOf(shown()) ?? "#000000"}
									onInput={(event) => props.onChange(event.currentTarget.value)}
									aria-label={t("broadcast:design.settings.pickColor", {
										name: props.label,
									})}
									tabindex={-1}
								/>
							</span>
							{textInput()}
						</Match>
						<Match when={inputKind() === "number"}>
							<input
								id={id}
								class="in-container"
								type="number"
								value={number() ?? ""}
								placeholder={String(
									ThemeSettings.numberOf(
										props.setting.defaultValue,
										props.setting.unit,
									) ?? props.setting.defaultValue,
								)}
								step={stepOf(props.setting)}
								onInput={(event) => {
									const typed = event.currentTarget.value;
									props.onChange(
										typed === ""
											? null
											: ThemeSettings.numberValue(
													Number(typed),
													props.setting.unit,
												),
									);
								}}
							/>
							{props.setting.unit ? (
								<span class={styles.unit}>{props.setting.unit}</span>
							) : null}
						</Match>
						<Match when={inputKind() === "image"}>
							<input
								id={id}
								class="in-container"
								type="url"
								value={imageUrl() ?? ""}
								placeholder={t("broadcast:design.settings.imageUrl")}
								onInput={(event) => {
									const typed = event.currentTarget.value.trim();
									props.onChange(
										typed ? ThemeSettings.imageValue(typed) : null,
									);
								}}
							/>
						</Match>
					</Switch>
				</div>
				<SendouButton
					size="small"
					variant="minimal"
					shape="square"
					icon={<RotateCcw />}
					class={props.value === undefined ? styles.unset : undefined}
					onClick={() => props.onChange(null)}
					aria-label={t("broadcast:design.settings.reset", {
						name: props.label,
						value: props.setting.defaultValue,
					})}
					title={t("broadcast:design.settings.reset", {
						name: props.label,
						value: props.setting.defaultValue,
					})}
				/>
			</div>
		</div>
	);
}

/** Tab indents instead of moving focus, `insertText` keeping it undoable. */
function insertTabOnTab(event: KeyboardEvent) {
	if (
		event.key !== "Tab" ||
		event.shiftKey ||
		event.ctrlKey ||
		event.metaKey ||
		event.altKey
	) {
		return;
	}

	event.preventDefault();
	document.execCommand("insertText", false, "\t");
}

function draftOf(theme: Theme): ThemeDraft {
	const error = ThemeCss.syntaxError(theme.css);

	return {
		text: theme.css,
		css: error ? "" : theme.css,
		error,
		variables: theme.variables,
	};
}

/** A stylesheet's setting labeled by its name, the part all of the stylesheet's share (`--game-`) left out. */
function labelOf(
	setting: ThemeSettings.ThemeSetting,
	settings: ThemeSettings.ThemeSetting[],
) {
	const prefix =
		settings.length > 1
			? commonPrefix(settings.map((candidate) => candidate.name))
			: setting.name.slice(0, setting.name.lastIndexOf("-") + 1);
	const name = setting.name.slice(prefix.lastIndexOf("-") + 1);

	return humanize(name || setting.name.replace(/^--/, ""));
}

function commonPrefix(names: string[]) {
	return names.reduce((prefix, name) => {
		let i = 0;
		while (i < prefix.length && prefix[i] === name[i]) i++;

		return prefix.slice(0, i);
	});
}

/** `GameScene` or `bar-height` as words: "Game scene", "Bar height". */
function humanize(name: string) {
	const words = name
		.replace(/([a-z])([A-Z])/g, "$1 $2")
		.replaceAll("-", " ")
		.toLowerCase();

	return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The color as `#rrggbb` for the color picker, `null` when it isn't a hex color. */
function hexOf(color: string) {
	const hex = /^#([\da-f]{3,8})$/i.exec(color.trim())?.[1];
	if (!hex) return null;
	if (hex.length === 3 || hex.length === 4) {
		return `#${Array.from(hex.slice(0, 3), (digit) => digit + digit).join("")}`;
	}
	if (hex.length === 6 || hex.length === 8) return `#${hex.slice(0, 6)}`;

	return null;
}

function stepOf(setting: ThemeSettings.ThemeSetting) {
	switch (setting.unit) {
		case "ms":
			return 10;
		case "s":
			return 0.1;
		case "px":
			return 1;
		default:
			return Number(setting.defaultValue) % 100 === 0 ? 100 : "any";
	}
}
