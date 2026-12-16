import clsx from "clsx";
import { X } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { SendouButton } from "~/components/elements/Button";
import {
	type SelectKey,
	SendouSelect,
	SendouSelectItem,
} from "~/components/elements/Select";
import { toastQueue } from "~/components/elements/Toast";
import { ModeImage } from "~/components/Image";
import * as PlanChrome from "~/features/map-planner/core/PlanChrome";
import type { PlanEditor } from "~/features/map-planner/core/PlanEditor";
import { useDerived } from "~/features/map-planner/hooks/useDerived";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useLatestRef } from "~/hooks/useLatestRef";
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
export function NotePanel({
	editor,
	texts,
	onTextsChange,
	teams,
	saving,
	onClose,
	className,
}: {
	editor: PlanEditor;
	texts: NoteTexts;
	onTextsChange: (texts: NoteTexts) => void;
	/** Teams the viewer is a member of. */
	teams: NoteTeam[];
	saving: MapNoteSaving;
	onClose: () => void;
	className?: string;
}) {
	const { t } = useTranslation(["common"]);
	const [visibility, setVisibility] = React.useState<MapNote.Visibility>({
		type: "PRIVATE",
	});
	const tabs = useDerived(() => PlanChrome.tabs(editor));
	const activeTabId = React.useSyncExternalStore(
		editor.subscribe,
		editor.getActiveTabId,
	);

	return (
		<section
			className={clsx(styles.panel, className)}
			aria-labelledby="map-notes-title"
			data-testid="map-note-panel"
		>
			<div className={styles.header}>
				<h2 id="map-notes-title" className={styles.title}>
					{t("common:mapNotes.title")}
				</h2>
				<SendouButton
					variant="minimal"
					shape="square"
					size="small"
					icon={<X />}
					aria-label={t("common:actions.close")}
					onClick={onClose}
				/>
			</div>
			<p className={styles.description}>{t("common:mapNotes.description")}</p>
			<div className={styles.notes}>
				{tabs.map((tab, index) => (
					<TabNote
						key={tab.id}
						tab={tab}
						number={index + 1}
						isActive={tab.id === activeTabId}
						text={texts[tab.id] ?? ""}
						onTextChange={(text) => onTextsChange({ ...texts, [tab.id]: text })}
						onSelect={() => editor.setActiveTab(tab.id)}
					/>
				))}
			</div>
			<VisibilitySelect
				visibility={visibility}
				onVisibilityChange={setVisibility}
				teams={teams}
			/>
			<SendouButton
				onClick={() => saving.save(texts, visibility)}
				isPending={saving.isSaving}
				testId="map-note-save-button"
			>
				{t("common:actions.save")}
			</SendouButton>
		</section>
	);
}

/** See {@link useMapNoteSaving}. */
export type MapNoteSaving = ReturnType<typeof useMapNoteSaving>;

/** Saves the editor's plan as a note with the text written for each tab, telling how it went with a toast. */
export function useMapNoteSaving({
	editor,
	onSaved,
}: {
	editor: PlanEditor;
	onSaved: () => void;
}) {
	const { submit, fetcher, state } = useActionSubmit(mapNotesActionSchema, {
		action: MAP_NOTES_URL,
		encType: "application/json",
	});
	const onSavedRef = useLatestRef(onSaved);
	const handledDataRef = React.useRef<unknown>(undefined);

	React.useEffect(() => {
		if (!fetcher.data || fetcher.data === handledDataRef.current) return;

		handledDataRef.current = fetcher.data;
		toastQueue.add(
			{ message: "Note saved", variant: "success" },
			{ timeout: TOAST_TIMEOUT_MS },
		);
		onSavedRef.current();
	}, [fetcher.data, onSavedRef]);

	return {
		isSaving: state !== "idle",
		save: (texts: NoteTexts, visibility: MapNote.Visibility) => {
			const drafts = MapNote.draftsOf(editor.getPlan(), texts);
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

function VisibilitySelect({
	visibility,
	onVisibilityChange,
	teams,
}: {
	visibility: MapNote.Visibility;
	onVisibilityChange: (visibility: MapNote.Visibility) => void;
	teams: NoteTeam[];
}) {
	const { t } = useTranslation(["common", "forms"]);
	const canMakePublic = useHasRole("PUBLIC_MAP_NOTE_ADDER");
	const options = [
		{
			id: PRIVATE_KEY,
			label: t("common:mapNotes.visibility.private"),
		},
		...teams.map((team) => ({
			id: teamKey(team.id),
			label: t("common:mapNotes.visibility.team", { name: team.name }),
		})),
		{
			id: PUBLIC_KEY,
			label: canMakePublic
				? t("common:mapNotes.visibility.public")
				: t("common:mapNotes.visibility.publicSupportersOnly"),
		},
	];

	return (
		<div>
			<SendouSelect
				label={t("forms:labels.visibility")}
				items={options}
				selectedKey={keyOf(visibility)}
				onSelectionChange={(key) => {
					if (key !== null) onVisibilityChange(visibilityOf(key));
				}}
				disabledKeys={canMakePublic ? [] : [PUBLIC_KEY]}
				data-testid="map-note-visibility-select"
			>
				{(option) => (
					<SendouSelectItem key={option.id} id={option.id}>
						{option.label}
					</SendouSelectItem>
				)}
			</SendouSelect>
			{visibility.type === "PUBLIC" ? (
				<p className={styles.description}>
					{t("common:mapNotes.visibility.publicHint")}
				</p>
			) : null}
		</div>
	);
}

function TabNote({
	tab,
	number,
	isActive,
	text,
	onTextChange,
	onSelect,
}: {
	tab: PlanChrome.TabShown;
	/** Its place in the tab bar from 1. */
	number: number;
	isActive: boolean;
	text: string;
	onTextChange: (text: string) => void;
	onSelect: () => void;
}) {
	const { t } = useTranslation(["common", "game-misc", "plans"]);
	const tabLabel = tab.name
		? t("common:tabNamed", { number, name: tab.name })
		: t("common:tabNumbered", { number });

	return (
		<div className={styles.note} data-active={isActive}>
			<button
				type="button"
				className={styles.noteTab}
				aria-pressed={isActive}
				onClick={onSelect}
			>
				<span className={styles.noteTabName}>{tabLabel}</span>
				<span className={styles.noteMap}>
					<ModeImage mode={tab.mode} size={16} />
					{tab.stageId === null
						? t("plans:blankMap")
						: t(`game-misc:STAGE_${tab.stageId}`)}
				</span>
			</button>
			<textarea
				className={styles.text}
				value={text}
				maxLength={MAP_NOTE.TEXT_MAX_LENGTH}
				placeholder={t("common:mapNotes.placeholder")}
				aria-label={`${tabLabel}: ${t("common:mapNotes.placeholder")}`}
				onChange={(event) => onTextChange(event.target.value)}
				onFocus={onSelect}
				data-testid={`map-note-text-${number}`}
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
