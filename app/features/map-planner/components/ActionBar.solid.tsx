// twin-of: ActionBar.tsx@63d8597dca97
import { createSignal } from "solid-js";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouMenu, SendouMenuItem } from "~/components/elements/Menu";
import { toastQueue } from "~/components/elements/Toast";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import {
	BrushCleaning,
	Download,
	EllipsisVertical,
	FileDown,
	FolderOpen,
	Fullscreen,
	Gauge,
	ImageDown,
	Keyboard,
	Link2,
	LogOut,
	Minimize,
	NotebookPen,
	Scan,
	Shell,
	Signpost,
	SkipForward,
} from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { downloadBlob } from "~/utils/download";
import { logger } from "~/utils/logger";
import * as PlanCallouts from "../core/PlanCallouts";
import * as PlanChrome from "../core/PlanChrome";
import * as PlanCommands from "../core/PlanCommands";
import type { TeamIndex } from "../core/PlanDocument";
import type { PlanEditor } from "../core/PlanEditor";
import * as PlanEncoding from "../core/PlanEncoding";
import * as PlanMap from "../core/PlanMap";
import * as PlanTabs from "../core/PlanTabs";
import { useDerived } from "../hooks/useDerived";
import type { useFullScreen } from "../hooks/useFullScreen";
import { planLinkPath } from "../plans-urls";
import { planFileName } from "../plans-utils";
import styles from "./ActionBar.module.css";
import { StagePicker } from "./StagePicker";

/** Far above any plan the format allows, so a wrong pick of a huge file isn't read whole. */
const MAX_PLAN_FILE_BYTES = 10_000_000;
const TOAST_TIMEOUT_MS = 5000;

/** Why a plan file couldn't be opened, as the translation key telling the user. */
const PLAN_OPEN_ERROR_KEYS = {
	invalid: "plans:file.notAPlan",
	tldraw: "plans:file.tldraw",
	unsupportedVersion: "plans:newerVersion",
} as const;

const NEXT_PHASE_LABEL = "Next phase of the stage";
const CLAM_SPAWNS_LABEL = "Show where clams appear";
/** By the team whose count is shown: a press goes from none to team A to team B and back. */
const RAINMAKER_COUNT_LABELS = {
	none: "Show Rainmaker count",
	0: "Rainmaker count of team A, press for team B",
	1: "Rainmaker count of team B, press to hide",
} as const;

/** Map choice, view controls, sharing and files, on the right of the map. */
export function ActionBar(props: {
	editor: PlanEditor;
	/** `false` while no map has been picked yet: the map is blank and the stage picker starts open. */
	isMapShown: boolean;
	onMapPicked: () => void;
	isStagePickerOpen: boolean;
	onStagePickerOpenChange: (isOpen: boolean) => void;
	onFitView: () => void;
	fullScreen: ReturnType<typeof useFullScreen>;
	areCalloutsShown: boolean;
	onCalloutsShownChange: (shown: boolean) => void;
	/** The team whose Rainmaker count is shown all over the map, `null` for none. */
	rainmakerCountTeam: TeamIndex | null;
	onRainmakerCountTeamChange: (team: TeamIndex | null) => void;
	areClamSpawnsShown: boolean;
	onClamSpawnsShownChange: (shown: boolean) => void;
	/** The mode saving the tabs as notes, `null` for a user who can't save any (not logged in). */
	noteMode: { isOn: boolean; onChange: (isOn: boolean) => void } | null;
	/** Opens the cheat sheet of the keyboard shortcuts. */
	onShowHotkeys: () => void;
	fileActions: PlanFileActions;
	class?: string;
}) {
	const { t } = useTranslation(["plans", "common"]);
	const [isExpanded, setIsExpanded] = createSignal(false);
	const [isConfirmingClear, setIsConfirmingClear] = createSignal(false);
	const fullScreenLabel = () =>
		props.fullScreen.isFullScreen()
			? t("plans:exitFullScreen")
			: t("plans:fullScreen");
	const map = useDerived(() => PlanChrome.map(props.editor));
	const hasCallouts = () => PlanCallouts.hasCallouts(map().stageId);
	const calloutsLabel = () =>
		hasCallouts() ? t("plans:callouts.toggle") : t("plans:callouts.none");
	const mode = () => map().mode;
	const hasPhases = () => PlanMap.variantsOf(map().stageId, mode()).length > 0;
	const rainmakerCountLabel = () =>
		RAINMAKER_COUNT_LABELS[props.rainmakerCountTeam ?? "none"];

	return (
		<div
			class={[styles.actionBar, props.class]}
			data-expanded={String(isExpanded())}
		>
			<StagePicker
				editor={props.editor}
				map={map()}
				isMapShown={props.isMapShown}
				onMapPicked={props.onMapPicked}
				isOpen={props.isStagePickerOpen}
				onOpenChange={props.onStagePickerOpenChange}
			/>
			<SendouButton
				variant="minimal"
				shape="square"
				icon={<EllipsisVertical />}
				aria-label={t("plans:moreActions")}
				title={t("plans:moreActions")}
				aria-expanded={isExpanded() ? "true" : "false"}
				class={styles.expandButton}
				onClick={() => setIsExpanded(!isExpanded())}
				testId="plan-more-actions-button"
			/>
			<div class={styles.collapsible}>
				<SendouButton
					variant="minimal"
					shape="square"
					icon={<Scan />}
					aria-label={t("plans:fitView")}
					title={t("plans:fitView")}
					class={styles.action}
					onClick={() => props.onFitView()}
					testId="plan-fit-view-button"
				>
					<span class={styles.label}>{t("plans:actionLabel.fitView")}</span>
				</SendouButton>
				{props.fullScreen.isSupported ? (
					<SendouButton
						variant="minimal"
						shape="square"
						icon={
							props.fullScreen.isFullScreen() ? <Minimize /> : <Fullscreen />
						}
						aria-label={fullScreenLabel()}
						title={fullScreenLabel()}
						class={styles.action}
						onClick={() => props.fullScreen.toggle()}
						testId="plan-full-screen-button"
					>
						<span class={styles.label}>
							{t("plans:actionLabel.fullScreen")}
						</span>
					</SendouButton>
				) : null}
				<SendouButton
					variant="minimal"
					shape="square"
					icon={<Signpost />}
					aria-label={calloutsLabel()}
					title={calloutsLabel()}
					aria-pressed={
						props.areCalloutsShown && hasCallouts() ? "true" : "false"
					}
					class={`${styles.action} ${styles.toggle}`}
					onClick={() => props.onCalloutsShownChange(!props.areCalloutsShown)}
					isDisabled={!props.isMapShown || !hasCallouts()}
					testId="plan-callouts-button"
				>
					<span class={styles.label}>{t("plans:actionLabel.callouts")}</span>
				</SendouButton>
				{hasPhases() ? (
					<SendouButton
						variant="minimal"
						shape="square"
						icon={<SkipForward />}
						aria-label={NEXT_PHASE_LABEL}
						title={NEXT_PHASE_LABEL}
						class={styles.action}
						onClick={() =>
							props.editor.apply(
								PlanCommands.switchPhase(props.editor.getDocument()),
							)
						}
						isDisabled={!props.isMapShown}
						testId="plan-next-phase-button"
					>
						<span class={styles.label}>{t("plans:actionLabel.nextPhase")}</span>
					</SendouButton>
				) : null}
				{mode() === "RM" ? (
					<SendouButton
						variant="minimal"
						shape="square"
						icon={<Gauge />}
						aria-label={rainmakerCountLabel()}
						title={rainmakerCountLabel()}
						aria-pressed={props.rainmakerCountTeam !== null ? "true" : "false"}
						class={`${styles.action} ${styles.toggle}`}
						onClick={() =>
							props.onRainmakerCountTeamChange(
								props.rainmakerCountTeam === null
									? 0
									: props.rainmakerCountTeam === 0
										? 1
										: null,
							)
						}
						isDisabled={!props.isMapShown}
						testId="plan-rainmaker-count-button"
					>
						<span class={styles.label}>
							{t("plans:actionLabel.rainmakerCount")}
						</span>
					</SendouButton>
				) : null}
				{mode() === "CB" ? (
					<SendouButton
						variant="minimal"
						shape="square"
						icon={<Shell />}
						aria-label={CLAM_SPAWNS_LABEL}
						title={CLAM_SPAWNS_LABEL}
						aria-pressed={props.areClamSpawnsShown ? "true" : "false"}
						class={`${styles.action} ${styles.toggle}`}
						onClick={() =>
							props.onClamSpawnsShownChange(!props.areClamSpawnsShown)
						}
						isDisabled={!props.isMapShown}
						testId="plan-clam-spawns-button"
					>
						<span class={styles.label}>
							{t("plans:actionLabel.clamSpawns")}
						</span>
					</SendouButton>
				) : null}
				<SendouButton
					variant="minimal"
					shape="square"
					icon={<Link2 />}
					aria-label={t("plans:link.copy")}
					title={t("plans:link.copy")}
					class={styles.action}
					onClick={() => props.fileActions.copyLink()}
					isDisabled={!props.isMapShown}
					testId="plan-copy-link-button"
				>
					<span class={styles.label}>{t("plans:actionLabel.link")}</span>
				</SendouButton>
				<PlanFileMenu
					isMapShown={props.isMapShown}
					fileActions={props.fileActions}
				/>
				{props.noteMode ? (
					<SendouButton
						variant="minimal"
						shape="square"
						icon={<NotebookPen />}
						aria-label={t("common:mapNotes.title")}
						title={t("common:mapNotes.title")}
						aria-pressed={props.noteMode?.isOn ? "true" : "false"}
						class={`${styles.action} ${styles.toggle}`}
						onClick={() => props.noteMode?.onChange(!props.noteMode.isOn)}
						isDisabled={!props.isMapShown}
						testId="plan-notes-button"
					>
						<span class={styles.label}>{t("plans:actionLabel.notes")}</span>
					</SendouButton>
				) : null}
				<SendouButton
					variant="minimal"
					shape="square"
					icon={<Keyboard />}
					aria-label={t("plans:hotkeys.title")}
					title={t("plans:hotkeys.title")}
					class={styles.action}
					onClick={() => props.onShowHotkeys()}
					testId="plan-hotkeys-button"
				>
					<span class={styles.label}>{t("plans:actionLabel.hotkeys")}</span>
				</SendouButton>
				<SendouButton
					variant="minimal"
					shape="square"
					icon={<BrushCleaning />}
					aria-label={t("plans:clear.title")}
					title={t("plans:clear.title")}
					class={styles.action}
					onClick={() => setIsConfirmingClear(true)}
					isDisabled={!props.isMapShown}
					testId="plan-clear-button"
				>
					<span class={styles.label}>{t("plans:actionLabel.clear")}</span>
				</SendouButton>
				<LinkButton
					to="/"
					variant="minimal"
					shape="square"
					icon={<LogOut />}
					aria-label={t("plans:leave")}
					class={styles.action}
				>
					<span class={styles.label}>{t("plans:actionLabel.leave")}</span>
				</LinkButton>
			</div>
			<FormWithConfirm
				isOpen={isConfirmingClear()}
				onOpenChange={setIsConfirmingClear}
				dialogHeading={t("plans:clear.heading")}
				description={t("plans:clear.description")}
				submitButtonText={t("common:actions.clear")}
				onConfirm={() =>
					props.editor.apply(
						PlanCommands.clearBoard(props.editor.getDocument()),
					)
				}
			/>
		</div>
	);
}

/** See {@link usePlanFileActions}. */
export type PlanFileActions = ReturnType<typeof usePlanFileActions>;

/**
 * Sharing and files, for the action bar's buttons and the hotkeys alike: copy the link of the
 * plan, download it as a file (both with every tab) or the tab shown as an image, open a file
 * (`fileInput` has to be rendered for that).
 */
export function usePlanFileActions(options: {
	editor: PlanEditor;
	exportImage: () => Promise<Blob>;
	/** A plan file replaced the plan. */
	onPlanOpened: () => void;
}) {
	const { t } = useTranslation(["plans", "common"]);
	const editor = options.editor;

	const copyLink = () => {
		const path = planLinkPath(editor.getPlan());
		if (!path) {
			toastQueue.add({
				message: t("plans:link.tooBig"),
				variant: "error",
			});
			return;
		}

		navigator.clipboard
			.writeText(new URL(path, window.location.origin).href)
			.then(
				() =>
					toastQueue.add(
						{ message: t("plans:link.copied"), variant: "success" },
						{ timeout: TOAST_TIMEOUT_MS },
					),
				(error) => {
					logger.error("Failed to copy the plan's link", error);
					toastQueue.add({
						message: "Couldn't copy the link",
						variant: "error",
					});
				},
			);
	};

	const downloadImage = async () => {
		try {
			downloadBlob(
				`${planFileName(editor.getDocument(), new Date())}.png`,
				await options.exportImage(),
			);
		} catch (error) {
			logger.error("Failed to export plan as image", error);
			toastQueue.add({
				message: t("plans:file.imageError"),
				variant: "error",
			});
		}
	};

	const downloadFile = () =>
		downloadBlob(
			`${planFileName(editor.getDocument(), new Date())}.json`,
			new Blob([PlanEncoding.encode(editor.getPlan())], {
				type: "application/json",
			}),
		);

	const openFile = async (
		event: Event & { currentTarget: HTMLInputElement },
	) => {
		const input = event.currentTarget;
		const file = input.files?.[0];
		// cleared so picking the same file again still fires a change
		input.value = "";
		if (!file) return;

		const result: PlanEncoding.DecodeResult =
			file.size > MAX_PLAN_FILE_BYTES
				? { ok: false, error: "invalid" }
				: await file.text().then(PlanEncoding.decode, () => ({
						ok: false as const,
						error: "invalid" as const,
					}));
		if (!result.ok) {
			toastQueue.add({
				message: t(PLAN_OPEN_ERROR_KEYS[result.error]),
				variant: "error",
			});
			return;
		}

		editor.applyToPlan(PlanTabs.replacePlan(editor.getPlan(), result.plan));
		options.onPlanOpened();
	};

	let fileInput: HTMLInputElement | undefined;

	return {
		copyLink,
		downloadImage,
		downloadFile,
		/** Asks for a plan file to open. */
		openFile: () => fileInput?.click(),
		fileInput: (
			<input
				ref={(element) => {
					fileInput = element;
				}}
				type="file"
				accept=".json,.tldr"
				onChange={openFile}
				hidden
				data-testid="plan-file-input"
			/>
		),
	};
}

function PlanFileMenu(props: {
	isMapShown: boolean;
	fileActions: PlanFileActions;
}) {
	const { t } = useTranslation(["plans", "common"]);

	return (
		<>
			<SendouMenu
				placement="bottom end"
				trigger={
					<SendouButton
						icon={<Download />}
						variant="minimal"
						shape="square"
						aria-label={t("plans:file.menu")}
						title={t("plans:file.menu")}
						class={styles.action}
						testId="plan-file-menu-button"
					>
						<span class={styles.label}>{t("plans:actionLabel.file")}</span>
					</SendouButton>
				}
			>
				<SendouMenuItem
					icon={<ImageDown />}
					onAction={() => void props.fileActions.downloadImage()}
					isDisabled={!props.isMapShown}
					data-testid="plan-download-image"
				>
					{t("plans:file.downloadImage")}
				</SendouMenuItem>
				<SendouMenuItem
					icon={<FileDown />}
					onAction={() => props.fileActions.downloadFile()}
					isDisabled={!props.isMapShown}
					data-testid="plan-download-file"
				>
					{t("plans:file.downloadFile")}
				</SendouMenuItem>
				<SendouMenuItem
					icon={<FolderOpen />}
					onAction={() => props.fileActions.openFile()}
					data-testid="plan-open-file"
				>
					{t("plans:file.open")}
				</SendouMenuItem>
			</SendouMenu>
			{props.fileActions.fileInput}
		</>
	);
}
