import clsx from "clsx";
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
} from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouMenu, SendouMenuItem } from "~/components/elements/Menu";
import { toastQueue } from "~/components/elements/Toast";
import { FormWithConfirm } from "~/components/FormWithConfirm";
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
export function ActionBar({
	editor,
	isMapShown,
	onMapPicked,
	isStagePickerOpen,
	onStagePickerOpenChange,
	onFitView,
	fullScreen,
	areCalloutsShown,
	onCalloutsShownChange,
	rainmakerCountTeam,
	onRainmakerCountTeamChange,
	areClamSpawnsShown,
	onClamSpawnsShownChange,
	noteMode,
	onShowHotkeys,
	fileActions,
	className,
}: {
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
	className?: string;
}) {
	const { t } = useTranslation(["plans", "common"]);
	const [isExpanded, setIsExpanded] = React.useState(false);
	const [isConfirmingClear, setIsConfirmingClear] = React.useState(false);
	const fullScreenLabel = fullScreen.isFullScreen
		? t("plans:exitFullScreen")
		: t("plans:fullScreen");
	const map = useDerived(() => PlanChrome.map(editor));
	const hasCallouts = PlanCallouts.hasCallouts(map.stageId);
	const calloutsLabel = hasCallouts
		? t("plans:callouts.toggle")
		: t("plans:callouts.none");
	const { mode } = map;
	const hasPhases = PlanMap.variantsOf(map.stageId, mode).length > 0;
	const rainmakerCountLabel =
		RAINMAKER_COUNT_LABELS[rainmakerCountTeam ?? "none"];

	return (
		<div
			className={clsx(styles.actionBar, className)}
			data-expanded={isExpanded}
		>
			<StagePicker
				editor={editor}
				map={map}
				isMapShown={isMapShown}
				onMapPicked={onMapPicked}
				isOpen={isStagePickerOpen}
				onOpenChange={onStagePickerOpenChange}
			/>
			<SendouButton
				variant="minimal"
				shape="square"
				icon={<EllipsisVertical />}
				aria-label={t("plans:moreActions")}
				title={t("plans:moreActions")}
				aria-expanded={isExpanded}
				className={styles.expandButton}
				onClick={() => setIsExpanded(!isExpanded)}
				testId="plan-more-actions-button"
			/>
			<div className={styles.collapsible}>
				<SendouButton
					variant="minimal"
					shape="square"
					icon={<Scan />}
					aria-label={t("plans:fitView")}
					title={t("plans:fitView")}
					className={styles.action}
					onClick={onFitView}
					testId="plan-fit-view-button"
				>
					<span className={styles.label}>{t("plans:actionLabel.fitView")}</span>
				</SendouButton>
				{fullScreen.isSupported ? (
					<SendouButton
						variant="minimal"
						shape="square"
						icon={fullScreen.isFullScreen ? <Minimize /> : <Fullscreen />}
						aria-label={fullScreenLabel}
						title={fullScreenLabel}
						className={styles.action}
						onClick={fullScreen.toggle}
						testId="plan-full-screen-button"
					>
						<span className={styles.label}>
							{t("plans:actionLabel.fullScreen")}
						</span>
					</SendouButton>
				) : null}
				<SendouButton
					variant="minimal"
					shape="square"
					icon={<Signpost />}
					aria-label={calloutsLabel}
					title={calloutsLabel}
					aria-pressed={areCalloutsShown && hasCallouts}
					className={clsx(styles.action, styles.toggle)}
					onClick={() => onCalloutsShownChange(!areCalloutsShown)}
					isDisabled={!isMapShown || !hasCallouts}
					testId="plan-callouts-button"
				>
					<span className={styles.label}>
						{t("plans:actionLabel.callouts")}
					</span>
				</SendouButton>
				{hasPhases ? (
					<SendouButton
						variant="minimal"
						shape="square"
						icon={<SkipForward />}
						aria-label={NEXT_PHASE_LABEL}
						title={NEXT_PHASE_LABEL}
						className={styles.action}
						onClick={() =>
							editor.apply(PlanCommands.switchPhase(editor.getDocument()))
						}
						isDisabled={!isMapShown}
						testId="plan-next-phase-button"
					>
						<span className={styles.label}>
							{t("plans:actionLabel.nextPhase")}
						</span>
					</SendouButton>
				) : null}
				{mode === "RM" ? (
					<SendouButton
						variant="minimal"
						shape="square"
						icon={<Gauge />}
						aria-label={rainmakerCountLabel}
						title={rainmakerCountLabel}
						aria-pressed={rainmakerCountTeam !== null}
						className={clsx(styles.action, styles.toggle)}
						onClick={() =>
							onRainmakerCountTeamChange(
								rainmakerCountTeam === null
									? 0
									: rainmakerCountTeam === 0
										? 1
										: null,
							)
						}
						isDisabled={!isMapShown}
						testId="plan-rainmaker-count-button"
					>
						<span className={styles.label}>
							{t("plans:actionLabel.rainmakerCount")}
						</span>
					</SendouButton>
				) : null}
				{mode === "CB" ? (
					<SendouButton
						variant="minimal"
						shape="square"
						icon={<Shell />}
						aria-label={CLAM_SPAWNS_LABEL}
						title={CLAM_SPAWNS_LABEL}
						aria-pressed={areClamSpawnsShown}
						className={clsx(styles.action, styles.toggle)}
						onClick={() => onClamSpawnsShownChange(!areClamSpawnsShown)}
						isDisabled={!isMapShown}
						testId="plan-clam-spawns-button"
					>
						<span className={styles.label}>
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
					className={styles.action}
					onClick={fileActions.copyLink}
					isDisabled={!isMapShown}
					testId="plan-copy-link-button"
				>
					<span className={styles.label}>{t("plans:actionLabel.link")}</span>
				</SendouButton>
				<PlanFileMenu isMapShown={isMapShown} fileActions={fileActions} />
				{noteMode ? (
					<SendouButton
						variant="minimal"
						shape="square"
						icon={<NotebookPen />}
						aria-label={t("common:mapNotes.title")}
						title={t("common:mapNotes.title")}
						aria-pressed={noteMode.isOn}
						className={clsx(styles.action, styles.toggle)}
						onClick={() => noteMode.onChange(!noteMode.isOn)}
						isDisabled={!isMapShown}
						testId="plan-notes-button"
					>
						<span className={styles.label}>{t("plans:actionLabel.notes")}</span>
					</SendouButton>
				) : null}
				<SendouButton
					variant="minimal"
					shape="square"
					icon={<Keyboard />}
					aria-label={t("plans:hotkeys.title")}
					title={t("plans:hotkeys.title")}
					className={styles.action}
					onClick={onShowHotkeys}
					testId="plan-hotkeys-button"
				>
					<span className={styles.label}>{t("plans:actionLabel.hotkeys")}</span>
				</SendouButton>
				<SendouButton
					variant="minimal"
					shape="square"
					icon={<BrushCleaning />}
					aria-label={t("plans:clear.title")}
					title={t("plans:clear.title")}
					className={styles.action}
					onClick={() => setIsConfirmingClear(true)}
					isDisabled={!isMapShown}
					testId="plan-clear-button"
				>
					<span className={styles.label}>{t("plans:actionLabel.clear")}</span>
				</SendouButton>
				<LinkButton
					to="/"
					variant="minimal"
					shape="square"
					icon={<LogOut />}
					aria-label={t("plans:leave")}
					className={styles.action}
				>
					<span className={styles.label}>{t("plans:actionLabel.leave")}</span>
				</LinkButton>
			</div>
			<FormWithConfirm
				isOpen={isConfirmingClear}
				onOpenChange={setIsConfirmingClear}
				dialogHeading={t("plans:clear.heading")}
				description={t("plans:clear.description")}
				submitButtonText={t("common:actions.clear")}
				onConfirm={() =>
					editor.apply(PlanCommands.clearBoard(editor.getDocument()))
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
export function usePlanFileActions({
	editor,
	exportImage,
	onPlanOpened,
}: {
	editor: PlanEditor;
	exportImage: () => Promise<Blob>;
	/** A plan file replaced the plan. */
	onPlanOpened: () => void;
}) {
	const { t } = useTranslation(["plans", "common"]);
	const fileInputRef = React.useRef<HTMLInputElement>(null);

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
				await exportImage(),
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

	const openFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0];
		// cleared so picking the same file again still fires a change
		event.target.value = "";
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
		onPlanOpened();
	};

	return {
		copyLink,
		downloadImage,
		downloadFile,
		/** Asks for a plan file to open. */
		openFile: () => fileInputRef.current?.click(),
		fileInput: (
			<input
				ref={fileInputRef}
				type="file"
				accept=".json,.tldr"
				onChange={openFile}
				hidden
				data-testid="plan-file-input"
			/>
		),
	};
}

function PlanFileMenu({
	isMapShown,
	fileActions,
}: {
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
						className={styles.action}
						testId="plan-file-menu-button"
					>
						<span className={styles.label}>{t("plans:actionLabel.file")}</span>
					</SendouButton>
				}
			>
				<SendouMenuItem
					icon={<ImageDown />}
					onAction={fileActions.downloadImage}
					isDisabled={!isMapShown}
					data-testid="plan-download-image"
				>
					{t("plans:file.downloadImage")}
				</SendouMenuItem>
				<SendouMenuItem
					icon={<FileDown />}
					onAction={fileActions.downloadFile}
					isDisabled={!isMapShown}
					data-testid="plan-download-file"
				>
					{t("plans:file.downloadFile")}
				</SendouMenuItem>
				<SendouMenuItem
					icon={<FolderOpen />}
					onAction={fileActions.openFile}
					data-testid="plan-open-file"
				>
					{t("plans:file.open")}
				</SendouMenuItem>
			</SendouMenu>
			{fileActions.fileInput}
		</>
	);
}
