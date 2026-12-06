import clsx from "clsx";
import { X } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { SendouButton } from "~/components/elements/Button";
import { toastQueue } from "~/components/elements/Toast";
import { ModeImage } from "~/components/Image";
import * as PlanChrome from "~/features/map-planner/core/PlanChrome";
import type { PlanEditor } from "~/features/map-planner/core/PlanEditor";
import { useDerived } from "~/features/map-planner/hooks/useDerived";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useLatestRef } from "~/hooks/useLatestRef";
import * as MapNote from "../core/MapNote";
import { MAP_NOTE } from "../map-notes-constants";
import { mapNotesActionSchema } from "../map-notes-schemas";
import { MAP_NOTES_URL } from "../map-notes-urls";
import styles from "./NotePanel.module.css";

const TOAST_TIMEOUT_MS = 5000;

/** The texts being written for a plan's tabs, by tab id. */
export type NoteTexts = Record<string, string>;

/**
 * The map planner's note saving mode, a panel beside the map: a text field for every tab, the tab
 * of the field being typed in shown on the map, and the button saving the plan as a map note.
 */
export function NotePanel({
	editor,
	texts,
	onTextsChange,
	saving,
	onClose,
	className,
}: {
	editor: PlanEditor;
	texts: NoteTexts;
	onTextsChange: (texts: NoteTexts) => void;
	saving: MapNoteSaving;
	onClose: () => void;
	className?: string;
}) {
	const { t } = useTranslation(["common"]);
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
			<SendouButton
				onClick={() => saving.save(texts)}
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
		save: (texts: NoteTexts) => {
			const drafts = MapNote.draftsOf(editor.getPlan(), texts);
			const tooBigIndex = drafts.findIndex((draft) => !MapNote.fits(draft));
			if (tooBigIndex !== -1) {
				toastQueue.add({
					message: `Tab ${tooBigIndex + 1} has too much on it to be saved as a note`,
					variant: "error",
				});
				return;
			}

			submit("SAVE_NOTE", { tabs: drafts });
		},
	};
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
	const { t } = useTranslation(["common", "game-misc"]);
	const tabLabel = tab.name
		? t("common:plans.tabs.named", { number, name: tab.name })
		: t("common:plans.tabs.numbered", { number });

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
					{t(`game-misc:STAGE_${tab.stageId}`)}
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
