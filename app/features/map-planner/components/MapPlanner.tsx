import * as React from "react";
import { useTranslation } from "react-i18next";
import { toastQueue } from "~/components/elements/Toast";
import { useUser } from "~/features/auth/core/user";
import {
	NotePanel,
	type NoteTeam,
	type NoteTexts,
	useMapNoteSaving,
} from "~/features/map-notes/components/NotePanel";
import { useLatestRef } from "~/hooks/useLatestRef";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import * as Hotkeys from "../canvas/Hotkeys";
import * as PlanCanvas from "../canvas/PlanCanvas";
import * as PlanAutosave from "../core/PlanAutosave";
import * as PlanCallouts from "../core/PlanCallouts";
import * as PlanChrome from "../core/PlanChrome";
import * as PlanCommands from "../core/PlanCommands";
import * as PlanDocument from "../core/PlanDocument";
import * as PlanEditor from "../core/PlanEditor";
import * as PlanEncoding from "../core/PlanEncoding";
import * as PlanHotkeys from "../core/PlanHotkeys";
import * as PlanSelection from "../core/PlanSelection";
import * as PlanTabs from "../core/PlanTabs";
import * as PlanTools from "../core/PlanTools";
import { useDerived } from "../hooks/useDerived";
import { useFullScreen } from "../hooks/useFullScreen";
import { autosavedPlanPersisted } from "../plans-persisted";
import { plansSearchParams } from "../plans-search-params";
import { ActionBar, usePlanFileActions } from "./ActionBar";
import { HotkeySheet } from "./HotkeySheet";
import styles from "./MapPlanner.module.css";
import { PlanContextMenu, type PlanContextMenuTarget } from "./PlanContextMenu";
import { PlannerFrame } from "./PlannerFrame";
import { SlotBar } from "./SlotBar";
import { TabBar } from "./TabBar";
import { ToolSidebar } from "./ToolSidebar";

const INITIAL_MAP = { stageId: null, mode: "SZ" } as const;

const LINK_ERROR_KEYS = {
	invalid: "plans:link.invalid",
	tldraw: "plans:link.invalid",
	unsupportedVersion: "plans:newerVersion",
} as const;

export function MapPlanner({
	noteTeams,
}: {
	/** Teams the viewer can share a map note with. */
	noteTeams: NoteTeam[];
}) {
	const { t } = useTranslation(["plans", "common"]);
	const user = useUser();
	const [linkParams, setLinkParams] = useSearchParamsTyped(plansSearchParams);
	const [opened] = React.useState(() => openPlan(linkParams));
	const editor = opened.editor;
	const [selection] = React.useState(() => PlanSelection.create());
	const [tools] = React.useState(() => PlanTools.create());
	const { stageId } = useDerived(() => PlanChrome.map(editor));
	const hasBlankTab = useDerived(() => PlanChrome.tabs(editor)).some(
		(tab) => tab.stageId === null,
	);
	const [renamingTabId, setRenamingTabId] = React.useState<string | null>(null);
	/** `false` while a fresh plan's stage picker hasn't been closed yet, by picking or dismissing it. */
	const [isStarted, setIsStarted] = React.useState(opened.isStarted);
	const [isStagePickerOpen, setIsStagePickerOpen] = React.useState(
		!opened.isStarted,
	);
	const changeStagePickerOpen = (isOpen: boolean) => {
		setIsStagePickerOpen(isOpen);
		if (!isOpen) setIsStarted(true);
	};
	const [isHotkeySheetOpen, setIsHotkeySheetOpen] = React.useState(false);
	const [areCalloutsShown, setAreCalloutsShown] = React.useState(false);
	const [rainmakerCountTeam, setRainmakerCountTeam] =
		React.useState<PlanDocument.TeamIndex | null>(null);
	const [areClamSpawnsShown, setAreClamSpawnsShown] = React.useState(false);
	const [isNoteMode, setIsNoteMode] = React.useState(false);
	const [noteTexts, setNoteTexts] = React.useState<NoteTexts>({});
	const noteSaving = useMapNoteSaving({
		editor,
		onSaved: () => {
			setIsNoteMode(false);
			setNoteTexts({});
		},
	});
	const fullScreen = useFullScreen();
	const [pickerSlot, setPickerSlot] =
		React.useState<PlanDocument.SlotIndex | null>(null);
	const [contextMenu, setContextMenu] = React.useState<{
		target: PlanContextMenuTarget;
		clientPoint: PlanDocument.Point;
	} | null>(null);
	const canvasRef = React.useRef<PlanCanvas.PlanCanvas | null>(null);
	const containerRef = React.useRef<HTMLDivElement>(null);
	const labelInputsRef = React.useRef(
		new Map<PlanDocument.SlotIndex, HTMLInputElement>(),
	);
	const fileActions = usePlanFileActions({
		editor,
		exportImage: () => {
			if (!canvasRef.current) {
				return Promise.reject(new Error("No canvas to export"));
			}
			return canvasRef.current.exportImage();
		},
		onPlanOpened: () => {
			selection.set(null);
			changeStagePickerOpen(false);
		},
	});

	/** What a click on a filled slot does: its token goes on the map, selected and centered on. */
	const selectPlayer = (slot: PlanDocument.SlotIndex) => {
		editor.apply(PlanCommands.placePlayer(editor.getDocument(), slot));
		selection.set({ type: "player", slot });
		const position = editor.getDocument().slots[slot]?.position;
		if (position) canvasRef.current?.centerOn(position);
	};

	const runHotkey = (command: PlanHotkeys.HotkeyCommand) => {
		if (PlanHotkeys.runOnPlan(command, { editor, selection, tools })) return;

		const canvas = canvasRef.current;
		const selected = selection.get();
		const selectedSlot = PlanSelection.selectedSlot(selected);
		switch (command.type) {
			case "escape":
				if (canvas?.cancelGesture()) return;
				if (selected) {
					selection.set(null);
				} else {
					tools.set({ tool: "select" });
				}
				return;
			case "cheatSheet":
				setIsHotkeySheetOpen(true);
				return;
			case "slot":
				if (editor.getDocument().slots[command.slot]) {
					selectPlayer(command.slot);
				} else {
					setPickerSlot(command.slot);
				}
				return;
			case "switchWeapon":
				if (selectedSlot !== null) setPickerSlot(selectedSlot);
				return;
			case "editLabel": {
				const input =
					selectedSlot === null
						? null
						: labelInputsRef.current.get(selectedSlot);
				input?.focus();
				input?.select();
				return;
			}
			case "editText": {
				const ids = PlanSelection.selectedDrawingIds(selected);
				const drawing = editor
					.getDocument()
					.drawings.find((candidate) => candidate.id === ids[0]);
				if (ids.length === 1 && drawing?.type === "text") {
					canvas?.editText(drawing.id);
				}
				return;
			}
			case "renameTab":
				setRenamingTabId(editor.getActiveTabId());
				return;
			case "stagePicker":
				changeStagePickerOpen(!isStagePickerOpen);
				return;
			case "fitView":
				canvas?.fitView();
				return;
			case "fullScreen":
				if (fullScreen.isSupported) fullScreen.toggle();
				return;
			case "callouts":
				setAreCalloutsShown(!areCalloutsShown);
				return;
			case "copyLink":
				fileActions.copyLink();
				return;
			case "downloadImage":
				fileActions.downloadImage();
				return;
			case "downloadFile":
				fileActions.downloadFile();
				return;
			case "openFile":
				fileActions.openFile();
				return;
		}
	};
	const runHotkeyRef = useLatestRef(runHotkey);

	React.useEffect(() => {
		if (!containerRef.current) return;

		const canvas = PlanCanvas.create({
			container: containerRef.current,
			editor,
			selection,
			tools,
			onContextMenu: (target, clientPoint) =>
				setContextMenu({ target, clientPoint }),
		});
		canvasRef.current = canvas;

		return () => {
			canvas.destroy();
			canvasRef.current = null;
		};
	}, [editor, selection, tools]);

	React.useEffect(() => {
		canvasRef.current?.setCalloutsShown(areCalloutsShown);
	}, [areCalloutsShown]);

	React.useEffect(() => {
		canvasRef.current?.setRainmakerCountTeam(rainmakerCountTeam);
	}, [rainmakerCountTeam]);

	React.useEffect(() => {
		canvasRef.current?.setClamSpawnsShown(areClamSpawnsShown);
	}, [areClamSpawnsShown]);

	React.useEffect(
		() =>
			Hotkeys.listen({
				selection,
				onCommand: (command) => runHotkeyRef.current(command),
			}),
		[selection, runHotkeyRef],
	);

	const linkHandledRef = React.useRef(false);
	React.useEffect(() => {
		if (linkHandledRef.current || !opened.isFromLink) return;
		linkHandledRef.current = true;

		setLinkParams({ plan: null, stage: null, mode: null });
		if (opened.linkError) {
			toastQueue.add({
				message: t(LINK_ERROR_KEYS[opened.linkError]),
				variant: "error",
			});
		}
	}, [opened, setLinkParams, t]);

	React.useEffect(() => {
		if (!isStarted) return;

		return startAutosave(editor);
	}, [editor, isStarted]);
	const isNoteShown = isNoteMode && !hasBlankTab;

	return (
		<PlannerFrame
			onDragStart={(event) => {
				if (!isTextField(event.target)) event.preventDefault();
			}}
		>
			<div className={styles.layout} data-note-mode={isNoteShown}>
				<SlotBar
					editor={editor}
					selection={selection}
					pickerSlot={pickerSlot}
					onPickerSlotChange={setPickerSlot}
					onPlayerContextMenu={(slot, clientPoint) => {
						if (tools.get().tool === "select") {
							selection.set({ type: "player", slot });
						}
						setContextMenu({ target: { type: "player", slot }, clientPoint });
					}}
					onPlayerClick={selectPlayer}
					onWeaponDragOut={(slot, weaponId, clientPoint) =>
						canvasRef.current?.dragNewPlayer({ slot, weaponId, clientPoint })
					}
					labelInputs={labelInputsRef}
					className={styles.slotBar}
				/>
				<ToolSidebar
					editor={editor}
					selection={selection}
					tools={tools}
					className={styles.toolSidebar}
				/>
				<div
					ref={containerRef}
					className={styles.canvas}
					data-testid="plan-canvas"
				/>
				{areCalloutsShown &&
				stageId !== null &&
				PlanCallouts.hasCallouts(stageId) ? (
					<p className={styles.calloutsCredit}>
						{t("plans:callouts.credit")}{" "}
						<a href={PlanCallouts.CREDIT.url} target="_blank" rel="noreferrer">
							{PlanCallouts.CREDIT.name}
						</a>
					</p>
				) : null}
				<ActionBar
					editor={editor}
					isStagePickerOpen={isStagePickerOpen}
					onStagePickerOpenChange={changeStagePickerOpen}
					onFitView={() => canvasRef.current?.fitView()}
					fullScreen={fullScreen}
					areCalloutsShown={areCalloutsShown}
					onCalloutsShownChange={setAreCalloutsShown}
					rainmakerCountTeam={rainmakerCountTeam}
					onRainmakerCountTeamChange={setRainmakerCountTeam}
					areClamSpawnsShown={areClamSpawnsShown}
					onClamSpawnsShownChange={setAreClamSpawnsShown}
					noteMode={
						user
							? {
									isOn: isNoteMode,
									onChange: setIsNoteMode,
									isBlocked: hasBlankTab,
								}
							: null
					}
					onShowHotkeys={() => setIsHotkeySheetOpen(true)}
					fileActions={fileActions}
					className={styles.actionBar}
				/>
				{isNoteShown ? (
					<NotePanel
						editor={editor}
						texts={noteTexts}
						onTextsChange={setNoteTexts}
						teams={noteTeams}
						saving={noteSaving}
						onClose={() => setIsNoteMode(false)}
						className={styles.notePanel}
					/>
				) : null}
				<TabBar
					editor={editor}
					renamingTabId={renamingTabId}
					onRenamingTabIdChange={setRenamingTabId}
					onTabContextMenu={(id, clientPoint) =>
						setContextMenu({ target: { type: "tab", id }, clientPoint })
					}
					className={styles.tabBar}
				/>
				{isHotkeySheetOpen ? (
					<HotkeySheet onClose={() => setIsHotkeySheetOpen(false)} />
				) : null}
			</div>
			{contextMenu ? (
				<PlanContextMenu
					editor={editor}
					target={contextMenu.target}
					clientPoint={contextMenu.clientPoint}
					onClose={() => setContextMenu(null)}
					onSwitchWeapon={setPickerSlot}
					onRenameTab={setRenamingTabId}
					towerPoint={() => canvasRef.current?.towerPoint() ?? null}
				/>
			) : null}
		</PlannerFrame>
	);
}

/**
 * The editor of the plan the planner opens with: the autosaved one, replaced by the plan of the
 * link that opened the planner, if any, as an undoable step. A fresh plan starts on a blank map
 * with the stage picker open (`isStarted: false`).
 */
function openPlan(link: SearchParamsValues<typeof plansSearchParams.shape>) {
	const autosaved = PersistedState.read(autosavedPlanPersisted);
	const restored = autosaved ? PlanEncoding.decode(autosaved) : null;
	const editor = PlanEditor.create(
		restored?.ok ? restored.plan : PlanDocument.empty(INITIAL_MAP),
	);

	const linked = planOfLink(link, editor.getDocument());
	if (linked?.ok) {
		editor.applyToPlan(PlanTabs.replacePlan(editor.getPlan(), linked.plan));
	}

	return {
		editor,
		isStarted:
			Boolean(restored?.ok) ||
			(Boolean(linked?.ok) && (link.plan !== null || link.stage !== null)),
		isFromLink: linked !== null,
		linkError: linked && !linked.ok ? linked.error : null,
	};
}

/** The plan of a link: a whole plan, or one empty tab of its stage and mode. */
function planOfLink(
	{ plan, stage, mode }: SearchParamsValues<typeof plansSearchParams.shape>,
	current: PlanDocument.PlanDocument,
): PlanEncoding.DecodeResult | null {
	if (plan !== null) return PlanEncoding.fromUrlParam(plan);
	if (stage === null && mode === null) return null;

	return {
		ok: true,
		plan: PlanTabs.single(
			PlanDocument.empty({
				stageId: stage ?? current.stageId,
				mode: mode ?? current.objective.mode,
			}),
		),
	};
}

/** Saves the plan in the browser after every change, and right away when the page is left. */
function startAutosave(editor: PlanEditor.PlanEditor) {
	const save = (plan: PlanDocument.Plan) =>
		PersistedState.write(autosavedPlanPersisted, PlanEncoding.encode(plan));
	save(editor.getPlan());

	const autosave = PlanAutosave.start({ editor, save });
	const onVisibilityChange = () => {
		if (window.document.visibilityState === "hidden") autosave.flush();
	};
	window.addEventListener("pagehide", autosave.flush);
	window.document.addEventListener("visibilitychange", onVisibilityChange);

	return () => {
		window.removeEventListener("pagehide", autosave.flush);
		window.document.removeEventListener("visibilitychange", onVisibilityChange);
		autosave.stop();
	};
}

function isTextField(target: EventTarget) {
	return (
		target instanceof Element && target.closest("input, textarea") !== null
	);
}
