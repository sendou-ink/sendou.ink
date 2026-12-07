import { Map as MapIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SendouPopover } from "~/components/elements/Popover";
import { Image, ModeImage, StageImage } from "~/components/Image";
import { modesShort } from "~/modules/in-game-lists/modes";
import { stageIds } from "~/modules/in-game-lists/stage-ids";
import { modeImageUrl } from "~/utils/urls";
import type * as PlanChrome from "../core/PlanChrome";
import * as PlanCommands from "../core/PlanCommands";
import type { MapVariant } from "../core/PlanDocument";
import type { PlanEditor } from "../core/PlanEditor";
import * as PlanMap from "../core/PlanMap";
import styles from "./StagePicker.module.css";

const WATER_LEVELS = [
	{ variant: undefined, labelKey: "plans:waterLevel.up" },
	{ variant: "lowTide", labelKey: "plans:waterLevel.down" },
] as const satisfies Array<{
	variant: MapVariant | undefined;
	labelKey: string;
}>;

/**
 * Picks the map: a row of modes, the water level where a stage has one and a grid of stages.
 * Picking a stage closes it, picking only a mode leaves it open.
 */
export function StagePicker({
	editor,
	map,
	isMapShown,
	onMapPicked,
	isOpen,
	onOpenChange,
}: {
	editor: PlanEditor;
	/** The map of the tab shown. */
	map: PlanChrome.MapShown;
	/** `false` while no map has been picked yet. */
	isMapShown: boolean;
	onMapPicked: () => void;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
}) {
	const { t } = useTranslation(["plans", "common", "game-misc"]);
	const { mode } = map;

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
					{isMapShown ? (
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
				{PlanMap.variantsOf(map.stageId, mode).includes("lowTide") ? (
					<div className={styles.segments}>
						{WATER_LEVELS.map(({ variant, labelKey }) => (
							<button
								key={labelKey}
								type="button"
								className={styles.segment}
								aria-pressed={map.variant === variant}
								onClick={() =>
									editor.apply(
										PlanCommands.switchMap(editor.getDocument(), {
											stageId: map.stageId,
											variant,
										}),
									)
								}
							>
								{t(labelKey)}
							</button>
						))}
					</div>
				) : null}
				<div className={styles.stages}>
					{stageIds.map((stageId) => (
						<button
							key={stageId}
							type="button"
							className={styles.stage}
							aria-pressed={isMapShown && stageId === map.stageId}
							onClick={() => {
								editor.apply(
									PlanCommands.switchMap(editor.getDocument(), { stageId }),
								);
								onMapPicked();
								onOpenChange(false);
							}}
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
