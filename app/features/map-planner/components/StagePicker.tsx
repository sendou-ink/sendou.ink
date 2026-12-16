import { Map as MapIcon, SquareDashed } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SendouPopover } from "~/components/elements/Popover";
import { Image, ModeImage, StageImage } from "~/components/Image";
import { modesShort } from "~/modules/in-game-lists/modes";
import { stageIds } from "~/modules/in-game-lists/stage-ids";
import type { StageId } from "~/modules/in-game-lists/types";
import { modeImageUrl } from "~/utils/urls";
import type * as PlanChrome from "../core/PlanChrome";
import * as PlanCommands from "../core/PlanCommands";
import type { PlanEditor } from "../core/PlanEditor";
import styles from "./StagePicker.module.css";

/**
 * Picks the map: a row of modes with a blank map beside it and a grid of stages. Picking a stage
 * closes it, picking only a mode leaves it open. The layouts of a stage that changes during a game
 * (e.g. Mahi-Mahi Resort's water level) are gone through with the action bar's next phase button.
 */
export function StagePicker({
	editor,
	map,
	isOpen,
	onOpenChange,
}: {
	editor: PlanEditor;
	/** The map of the tab shown. */
	map: PlanChrome.MapShown;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
}) {
	const { t } = useTranslation(["plans", "common", "game-misc"]);
	const { mode } = map;

	const pickStage = (stageId: StageId | null) => {
		editor.apply(PlanCommands.switchMap(editor.getDocument(), { stageId }));
		onOpenChange(false);
	};

	return (
		<SendouPopover
			isOpen={isOpen}
			onOpenChange={onOpenChange}
			placement="bottom end"
			popoverClassName={styles.popover}
			trigger={
				<button
					type="button"
					className={styles.trigger}
					aria-label={t("plans:changeMap")}
					data-testid="plan-stage-picker-button"
				>
					{map.stageId !== null ? (
						<StageImage stageId={map.stageId} width={64} />
					) : (
						<span className={styles.triggerPlaceholder}>
							<MapIcon />
						</span>
					)}
					<ModeImage mode={mode} size={20} className={styles.triggerMode} />
				</button>
			}
		>
			<div className={styles.picker}>
				<div className={styles.header}>
					<div className={styles.segments}>
						{modesShort.map((optionMode) => (
							<button
								key={optionMode}
								type="button"
								className={styles.segment}
								title={t(`game-misc:MODE_LONG_${optionMode}`)}
								aria-pressed={optionMode === mode}
								onClick={() =>
									editor.apply(
										PlanCommands.switchMode(editor.getDocument(), optionMode),
									)
								}
								data-testid={`plan-mode-${optionMode}`}
							>
								<Image
									path={modeImageUrl(optionMode)}
									alt=""
									size={20}
									className={styles.segmentIcon}
								/>
								<span className={styles.modeName}>
									{t(`game-misc:MODE_LONG_${optionMode}`)}
								</span>
							</button>
						))}
					</div>
					<button
						type="button"
						className={styles.blank}
						title={t("plans:blankMap")}
						aria-pressed={map.stageId === null}
						onClick={() => pickStage(null)}
						data-testid="plan-stage-blank"
					>
						<SquareDashed />
						<span className={styles.blankLabel}>{t("plans:blankMap")}</span>
					</button>
				</div>
				<div className={styles.stages}>
					{stageIds.map((stageId) => (
						<button
							key={stageId}
							type="button"
							className={styles.stage}
							aria-pressed={stageId === map.stageId}
							onClick={() => pickStage(stageId)}
							data-testid={`plan-stage-${stageId}`}
						>
							<StageImage
								stageId={stageId}
								width={144}
								className={styles.stageImage}
								containerClassName={styles.stageImageContainer}
							/>
							<span className={styles.stageName}>
								{t(`game-misc:STAGE_${stageId}`)}
							</span>
						</button>
					))}
				</div>
			</div>
		</SendouPopover>
	);
}
