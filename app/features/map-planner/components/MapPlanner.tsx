import { createEffect, createSignal, onSettled, Show } from "solid-js";
import { toastQueue } from "~/components/elements/Toast";
import { useUser } from "~/features/auth/core/user";
import {
	NotePanel,
	type NoteTeam,
	type NoteTexts,
	useMapNoteSaving,
} from "~/features/map-notes/components/NotePanel";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { StageId } from "~/modules/in-game-lists/types";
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

export function MapPlanner(props: {
	/** Teams the viewer can share a map note with. */
	noteTeams: NoteTeam[];
}) {
	const { t } = useTranslation(["plans", "common"]);
	const user = useUser();
	const [, setLinkParams] = useSearchParamsTyped(plansSearchParams);
	// the link is read once, as the planner opens, and then removed from the URL
	const opened = openPlan(
		plansSearchParams.parse(new URLSearchParams(window.location.search)),
	);
	const editor = opened.editor;
	const selection = PlanSelection.create();
	const tools = PlanTools.create();
	const map = useDerived(() => PlanChrome.map(editor));
	const tabs = useDerived(() => PlanChrome.tabs(editor));
	const hasBlankTab = () => tabs().some((tab) => tab.stageId === null);
	const [renamingTabId, setRenamingTabId] = createSignal<string | null>(null);
	/** `false` while a fresh plan's stage picker hasn't been closed yet, by picking or dismissing it. */
	const [isStarted, setIsStarted] = createSignal(opened.isStarted);
	const [isStagePickerOpen, setIsStagePickerOpen] = createSignal(
		!opened.isStarted,
	);
	const changeStagePickerOpen = (isOpen: boolean) => {
		setIsStagePickerOpen(isOpen);
		if (!isOpen) setIsStarted(true);
	};
	const [isHotkeySheetOpen, setIsHotkeySheetOpen] = createSignal(false);
	const [areCalloutsShown, setAreCalloutsShown] = createSignal(false);
	const [rainmakerCountTeam, setRainmakerCountTeam] =
		createSignal<PlanDocument.TeamIndex | null>(null);
	const [areClamSpawnsShown, setAreClamSpawnsShown] = createSignal(false);
	const [isNoteMode, setIsNoteMode] = createSignal(false);
	const [noteTexts, setNoteTexts] = createSignal<NoteTexts>({});
	const noteSaving = useMapNoteSaving({
		editor,
		onSaved: () => {
			setIsNoteMode(false);
			setNoteTexts({});
		},
	});
	const fullScreen = useFullScreen();
	const [pickerSlot, setPickerSlot] =
		createSignal<PlanDocument.SlotIndex | null>(null);
	const [contextMenu, setContextMenu] = createSignal<{
		target: PlanContextMenuTarget;
		clientPoint: PlanDocument.Point;
	} | null>(null);
	const [canvas, setCanvas] = createSignal<PlanCanvas.PlanCanvas | null>(null);
	let container!: HTMLDivElement;
	const labelInputs = new Map<PlanDocument.SlotIndex, HTMLInputElement>();
	const fileActions = usePlanFileActions({
		editor,
		exportImage: () => {
			const shown = canvas();
			if (!shown) {
				return Promise.reject(new Error("No canvas to export"));
			}
			return shown.exportImage();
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
		if (position) canvas()?.centerOn(position);
	};

	const runHotkey = (command: PlanHotkeys.HotkeyCommand) => {
		if (PlanHotkeys.runOnPlan(command, { editor, selection, tools })) return;

		const shownCanvas = canvas();
		const selected = selection.get();
		const selectedSlot = PlanSelection.selectedSlot(selected);
		switch (command.type) {
			case "escape":
				if (shownCanvas?.cancelGesture()) return;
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
					selectedSlot === null ? null : labelInputs.get(selectedSlot);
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
					shownCanvas?.editText(drawing.id);
				}
				return;
			}
			case "renameTab":
				setRenamingTabId(editor.getActiveTabId());
				return;
			case "stagePicker":
				changeStagePickerOpen(!isStagePickerOpen());
				return;
			case "fitView":
				shownCanvas?.fitView();
				return;
			case "fullScreen":
				if (fullScreen.isSupported) fullScreen.toggle();
				return;
			case "callouts":
				setAreCalloutsShown(!areCalloutsShown());
				return;
			case "copyLink":
				fileActions.copyLink();
				return;
			case "downloadImage":
				void fileActions.downloadImage();
				return;
			case "downloadFile":
				fileActions.downloadFile();
				return;
			case "openFile":
				fileActions.openFile();
				return;
		}
	};

	onSettled(() => {
		const created = PlanCanvas.create({
			container,
			editor,
			selection,
			tools,
			onContextMenu: (target, clientPoint) =>
				setContextMenu({ target, clientPoint }),
		});
		setCanvas(() => created);

		return () => created.destroy();
	});

	createEffect(
		() => [canvas(), areCalloutsShown()] as const,
		([shownCanvas, shown]) => shownCanvas?.setCalloutsShown(shown),
	);

	createEffect(
		() => [canvas(), rainmakerCountTeam()] as const,
		([shownCanvas, team]) => shownCanvas?.setRainmakerCountTeam(team),
	);

	createEffect(
		() => [canvas(), areClamSpawnsShown()] as const,
		([shownCanvas, shown]) => shownCanvas?.setClamSpawnsShown(shown),
	);

	onSettled(() =>
		Hotkeys.listen({
			selection,
			onCommand: (command) => runHotkey(command),
		}),
	);

	onSettled(() => {
		if (!opened.isFromLink) return;

		setLinkParams({ plan: null, stage: null, mode: null });
		if (opened.linkError) {
			toastQueue.add({
				message: t(LINK_ERROR_KEYS[opened.linkError]),
				variant: "error",
			});
		}
	});

	createEffect(isStarted, (started) => {
		if (!started) return;

		return startAutosave(editor);
	});

	const isNoteShown = () => isNoteMode() && !hasBlankTab();

	return (
		<PlannerFrame
			onDragStart={(event) => {
				if (event.target && !isTextField(event.target)) event.preventDefault();
			}}
		>
			<div class={styles.layout} data-note-mode={String(isNoteShown())}>
				<SlotBar
					editor={editor}
					selection={selection}
					pickerSlot={pickerSlot()}
					onPickerSlotChange={setPickerSlot}
					onPlayerContextMenu={(slot, clientPoint) => {
						if (tools.get().tool === "select") {
							selection.set({ type: "player", slot });
						}
						setContextMenu({ target: { type: "player", slot }, clientPoint });
					}}
					onPlayerClick={selectPlayer}
					onWeaponDragOut={(slot, weaponId, clientPoint) =>
						canvas()?.dragNewPlayer({ slot, weaponId, clientPoint })
					}
					labelInputs={labelInputs}
					class={styles.slotBar}
				/>
				<ToolSidebar
					editor={editor}
					selection={selection}
					tools={tools}
					class={styles.toolSidebar}
				/>
				<div ref={container} class={styles.canvas} data-testid="plan-canvas" />
				{areCalloutsShown() && hasCalloutsShown(map().stageId) ? (
					<p class={styles.calloutsCredit}>
						{t("plans:callouts.credit")}{" "}
						<a href={PlanCallouts.CREDIT.url} target="_blank" rel="noreferrer">
							{PlanCallouts.CREDIT.name}
						</a>
					</p>
				) : null}
				<ActionBar
					editor={editor}
					isStagePickerOpen={isStagePickerOpen()}
					onStagePickerOpenChange={changeStagePickerOpen}
					onFitView={() => canvas()?.fitView()}
					fullScreen={fullScreen}
					areCalloutsShown={areCalloutsShown()}
					onCalloutsShownChange={setAreCalloutsShown}
					rainmakerCountTeam={rainmakerCountTeam()}
					onRainmakerCountTeamChange={setRainmakerCountTeam}
					areClamSpawnsShown={areClamSpawnsShown()}
					onClamSpawnsShownChange={setAreClamSpawnsShown}
					noteMode={
						user()
							? {
									isOn: isNoteMode(),
									onChange: setIsNoteMode,
									isBlocked: hasBlankTab(),
								}
							: null
					}
					onShowHotkeys={() => setIsHotkeySheetOpen(true)}
					fileActions={fileActions}
					class={styles.actionBar}
				/>
				{isNoteShown() ? (
					<NotePanel
						editor={editor}
						texts={noteTexts()}
						onTextsChange={setNoteTexts}
						teams={props.noteTeams}
						saving={noteSaving}
						onClose={() => setIsNoteMode(false)}
						class={styles.notePanel}
					/>
				) : null}
				<TabBar
					editor={editor}
					renamingTabId={renamingTabId()}
					onRenamingTabIdChange={setRenamingTabId}
					onTabContextMenu={(id, clientPoint) =>
						setContextMenu({ target: { type: "tab", id }, clientPoint })
					}
					class={styles.tabBar}
				/>
				{isHotkeySheetOpen() ? (
					<HotkeySheet onClose={() => setIsHotkeySheetOpen(false)} />
				) : null}
			</div>
			<Show when={contextMenu()}>
				{(menu) => (
					<PlanContextMenu
						editor={editor}
						target={menu().target}
						clientPoint={menu().clientPoint}
						onClose={() => setContextMenu(null)}
						onSwitchWeapon={setPickerSlot}
						onRenameTab={setRenamingTabId}
						towerPoint={() => canvas()?.towerPoint() ?? null}
					/>
				)}
			</Show>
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

function hasCalloutsShown(stageId: StageId | null) {
	return stageId !== null && PlanCallouts.hasCallouts(stageId);
}

function isTextField(target: EventTarget) {
	return (
		target instanceof Element && target.closest("input, textarea") !== null
	);
}
