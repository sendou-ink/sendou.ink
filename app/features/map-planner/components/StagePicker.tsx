import { SendouPopover } from "~/components/elements/Popover";
import { Image, ModeImage, StageImage } from "~/components/Image";
import { Map as MapIcon, SquareDashed } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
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
export function StagePicker(props: {
	editor: PlanEditor;
	/** The map of the tab shown. */
	map: PlanChrome.MapShown;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
}) {
	const { t } = useTranslation(["plans", "common", "game-misc"]);
	const mode = () => props.map.mode;

	const pickStage = (stageId: StageId | null) => {
		props.editor.apply(
			PlanCommands.switchMap(props.editor.getDocument(), { stageId }),
		);
		props.onOpenChange(false);
	};

	return (
		<SendouPopover
			isOpen={props.isOpen}
			onOpenChange={props.onOpenChange}
			placement="bottom end"
			popoverClassName={styles.popover}
			trigger={
				<button
					type="button"
					class={styles.trigger}
					aria-label={t("plans:changeMap")}
					data-testid="plan-stage-picker-button"
				>
					{props.map.stageId !== null ? (
						<StageImage stageId={props.map.stageId} width={64} />
					) : (
						<span class={styles.triggerPlaceholder}>
							<MapIcon />
						</span>
					)}
					<ModeImage mode={mode()} size={20} class={styles.triggerMode} />
				</button>
			}
		>
			<div class={styles.picker}>
				<div class={styles.header}>
					<div class={styles.segments}>
						{modesShort.map((optionMode) => (
							<button
								type="button"
								class={styles.segment}
								title={t(`game-misc:MODE_LONG_${optionMode}`)}
								aria-pressed={optionMode === mode() ? "true" : "false"}
								onClick={() =>
									props.editor.apply(
										PlanCommands.switchMode(
											props.editor.getDocument(),
											optionMode,
										),
									)
								}
								data-testid={`plan-mode-${optionMode}`}
							>
								<Image
									path={modeImageUrl(optionMode)}
									alt=""
									size={20}
									class={styles.segmentIcon}
								/>
								<span class={styles.modeName}>
									{t(`game-misc:MODE_LONG_${optionMode}`)}
								</span>
							</button>
						))}
					</div>
					<button
						type="button"
						class={styles.blank}
						title={t("plans:blankMap")}
						aria-pressed={props.map.stageId === null ? "true" : "false"}
						onClick={() => pickStage(null)}
						data-testid="plan-stage-blank"
					>
						<SquareDashed />
						<span class={styles.blankLabel}>{t("plans:blankMap")}</span>
					</button>
				</div>
				<div class={styles.stages}>
					{stageIds.map((stageId) => (
						<button
							type="button"
							class={styles.stage}
							aria-pressed={stageId === props.map.stageId ? "true" : "false"}
							onClick={() => pickStage(stageId)}
							data-testid={`plan-stage-${stageId}`}
						>
							<StageImage
								stageId={stageId}
								width={144}
								class={styles.stageImage}
								containerClassName={styles.stageImageContainer}
							/>
							<span class={styles.stageName}>
								{t(`game-misc:STAGE_${stageId}`)}
							</span>
						</button>
					))}
				</div>
			</div>
		</SendouPopover>
	);
}
