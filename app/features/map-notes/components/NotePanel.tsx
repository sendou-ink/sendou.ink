import { createEffect, createSignal, For } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import {
	type SelectKey,
	SendouSelect,
	SendouSelectItem,
} from "~/components/elements/Select";
import { toastQueue } from "~/components/elements/Toast";
import { ModeImage } from "~/components/Image";
import { X } from "~/components/icons/lucide";
import * as PlanChrome from "~/features/map-planner/core/PlanChrome";
import type { PlanEditor } from "~/features/map-planner/core/PlanEditor";
import { useDerived } from "~/features/map-planner/hooks/useDerived";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useExternalStore } from "~/hooks/useExternalStore";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import * as MapNote from "../core/MapNote";
import { MAP_NOTE } from "../map-notes-constants";
import { mapNotesActionSchema } from "../map-notes-schemas";
import { MAP_NOTES_URL } from "../map-notes-urls";
import styles from "./NotePanel.module.css";

const TOAST_TIMEOUT_MS = 5000;
const PRIVATE_KEY = "PRIVATE";
const PUBLIC_KEY = "PUBLIC";
const TEAM_KEY_PREFIX = "TEAM-";

/** The texts being written for a plan's tabs, by tab id. */
export type NoteTexts = Record<string, string>;

/** A team the note can be shared with. */
export interface NoteTeam {
	id: number;
	name: string;
}

/**
 * The map planner's note saving mode, a panel beside the map: a text field for every tab, the tab
 * of the field being typed in shown on the map, who sees the note and the button saving the plan as a map note.
 */
export function NotePanel(props: {
	editor: PlanEditor;
	texts: NoteTexts;
	onTextsChange: (texts: NoteTexts) => void;
	/** Teams the viewer is a member of. */
	teams: NoteTeam[];
	saving: MapNoteSaving;
	onClose: () => void;
	class?: string;
}) {
	const { t } = useTranslation(["common"]);
	const editor = props.editor;
	const [visibility, setVisibility] = createSignal<MapNote.Visibility>({
		type: "PRIVATE",
	});
	const tabs = useDerived(() => PlanChrome.tabs(editor));
	const activeTabId = useExternalStore(
		editor.subscribe,
		editor.getActiveTabId,
		editor.getActiveTabId,
	);

	return (
		<section
			class={[styles.panel, props.class]}
			aria-labelledby="map-notes-title"
			data-testid="map-note-panel"
		>
			<div class={styles.header}>
				<h2 id="map-notes-title" class={styles.title}>
					{t("common:mapNotes.title")}
				</h2>
				<SendouButton
					variant="minimal"
					shape="square"
					size="small"
					icon={<X />}
					aria-label={t("common:actions.close")}
					onClick={() => props.onClose()}
				/>
			</div>
			<p class={styles.description}>{t("common:mapNotes.description")}</p>
			<div class={styles.notes}>
				<For each={tabs()} keyed={(tab) => tab.id}>
					{(tab, index) => (
						<TabNote
							tab={tab()}
							number={index() + 1}
							isActive={tab().id === activeTabId()}
							text={props.texts[tab().id] ?? ""}
							onTextChange={(text) =>
								props.onTextsChange({ ...props.texts, [tab().id]: text })
							}
							onSelect={() => editor.setActiveTab(tab().id)}
						/>
					)}
				</For>
			</div>
			<VisibilitySelect
				visibility={visibility()}
				onVisibilityChange={setVisibility}
				teams={props.teams}
			/>
			<SendouButton
				onClick={() => props.saving.save(props.texts, visibility())}
				isPending={props.saving.isSaving()}
				testId="map-note-save-button"
			>
				{t("common:actions.save")}
			</SendouButton>
		</section>
	);
}

/** See {@link useMapNoteSaving}. */
export type MapNoteSaving = ReturnType<typeof useMapNoteSaving>;

/**
 * Saves the editor's plan as a note with the text written for each tab, telling how it went with a toast.
 * `isSaving` is an accessor.
 */
export function useMapNoteSaving(options: {
	editor: PlanEditor;
	onSaved: () => void;
}) {
	const { submit, fetcher, state } = useActionSubmit(mapNotesActionSchema, {
		action: MAP_NOTES_URL,
		encType: "application/json",
	});
	let handledData: unknown;

	createEffect(
		() => fetcher.data(),
		(data) => {
			if (!data || data === handledData) return;

			handledData = data;
			toastQueue.add(
				{ message: "Note saved", variant: "success" },
				{ timeout: TOAST_TIMEOUT_MS },
			);
			options.onSaved();
		},
	);

	return {
		isSaving: () => state() !== "idle",
		save: (texts: NoteTexts, visibility: MapNote.Visibility) => {
			const drafts = MapNote.draftsOf(options.editor.getPlan(), texts);
			const tooBigIndex = drafts.findIndex((draft) => !MapNote.fits(draft));
			if (tooBigIndex !== -1) {
				toastQueue.add({
					message: `Tab ${tooBigIndex + 1} has too much on it to be saved as a note`,
					variant: "error",
				});
				return;
			}

			submit("SAVE_NOTE", { tabs: drafts, visibility });
		},
	};
}

function VisibilitySelect(props: {
	visibility: MapNote.Visibility;
	onVisibilityChange: (visibility: MapNote.Visibility) => void;
	teams: NoteTeam[];
}) {
	const { t } = useTranslation(["common", "forms"]);
	const canMakePublic = useHasRole("PUBLIC_MAP_NOTE_ADDER");
	const options = () => [
		{
			id: PRIVATE_KEY,
			label: t("common:mapNotes.visibility.private"),
		},
		...props.teams.map((team) => ({
			id: teamKey(team.id),
			label: t("common:mapNotes.visibility.team", { name: team.name }),
		})),
		{
			id: PUBLIC_KEY,
			label: canMakePublic()
				? t("common:mapNotes.visibility.public")
				: t("common:mapNotes.visibility.publicSupportersOnly"),
		},
	];

	return (
		<div>
			<SendouSelect
				label={t("forms:labels.visibility")}
				items={options()}
				selectedKey={keyOf(props.visibility)}
				onSelectionChange={(key) => {
					if (key !== null) props.onVisibilityChange(visibilityOf(key));
				}}
				disabledKeys={canMakePublic() ? [] : [PUBLIC_KEY]}
				data-testid="map-note-visibility-select"
			>
				{(option) => (
					<SendouSelectItem id={option.id}>{option.label}</SendouSelectItem>
				)}
			</SendouSelect>
			{props.visibility.type === "PUBLIC" ? (
				<p class={styles.description}>
					{t("common:mapNotes.visibility.publicHint")}
				</p>
			) : null}
		</div>
	);
}

function TabNote(props: {
	tab: PlanChrome.TabShown;
	/** Its place in the tab bar from 1. */
	number: number;
	isActive: boolean;
	text: string;
	onTextChange: (text: string) => void;
	onSelect: () => void;
}) {
	const { t } = useTranslation(["common", "game-misc", "plans"]);
	const tabLabel = () =>
		props.tab.name
			? t("common:tabNamed", { number: props.number, name: props.tab.name })
			: t("common:tabNumbered", { number: props.number });

	return (
		<div class={styles.note} data-active={String(props.isActive)}>
			<button
				type="button"
				class={styles.noteTab}
				aria-pressed={props.isActive ? "true" : "false"}
				onClick={() => props.onSelect()}
			>
				<span class={styles.noteTabName}>{tabLabel()}</span>
				<span class={styles.noteMap}>
					<ModeImage mode={props.tab.mode} size={16} />
					{props.tab.stageId === null
						? t("plans:blankMap")
						: t(`game-misc:STAGE_${props.tab.stageId}`)}
				</span>
			</button>
			<textarea
				class={styles.text}
				value={props.text}
				defaultValue={props.text}
				maxlength={MAP_NOTE.TEXT_MAX_LENGTH}
				placeholder={t("common:mapNotes.placeholder")}
				aria-label={`${tabLabel()}: ${t("common:mapNotes.placeholder")}`}
				onInput={(event) => props.onTextChange(event.currentTarget.value)}
				onFocus={() => props.onSelect()}
				data-testid={`map-note-text-${props.number}`}
			/>
		</div>
	);
}

function keyOf(visibility: MapNote.Visibility): SelectKey {
	return visibility.type === "TEAM"
		? teamKey(visibility.teamId)
		: visibility.type;
}

function teamKey(teamId: number) {
	return `${TEAM_KEY_PREFIX}${teamId}`;
}

function visibilityOf(key: SelectKey): MapNote.Visibility {
	if (key === PUBLIC_KEY) return { type: "PUBLIC" };
	if (typeof key === "string" && key.startsWith(TEAM_KEY_PREFIX)) {
		return { type: "TEAM", teamId: Number(key.slice(TEAM_KEY_PREFIX.length)) };
	}

	return { type: "PRIVATE" };
}
