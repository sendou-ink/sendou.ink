// twin-of: StagePicker.tsx@3b47b61bdcb6
import { SendouPopover } from "~/components/elements/Popover";
import { Image, ModeImage, StageImage } from "~/components/Image";
import { Map as MapIcon } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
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
export function StagePicker(props: {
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
	const mode = () => props.map.mode;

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
					{props.isMapShown ? (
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
				{PlanMap.variantsOf(props.map.stageId, mode()).includes("lowTide") ? (
					<div class={styles.segments}>
						{WATER_LEVELS.map((level) => (
							<button
								type="button"
								class={styles.segment}
								aria-pressed={
									props.map.variant === level.variant ? "true" : "false"
								}
								onClick={() =>
									props.editor.apply(
										PlanCommands.switchMap(props.editor.getDocument(), {
											stageId: props.map.stageId,
											variant: level.variant,
										}),
									)
								}
							>
								{t(level.labelKey)}
							</button>
						))}
					</div>
				) : null}
				<div class={styles.stages}>
					{stageIds.map((stageId) => (
						<button
							type="button"
							class={styles.stage}
							aria-pressed={
								props.isMapShown && stageId === props.map.stageId
									? "true"
									: "false"
							}
							onClick={() => {
								props.editor.apply(
									PlanCommands.switchMap(props.editor.getDocument(), {
										stageId,
									}),
								);
								props.onMapPicked();
								props.onOpenChange(false);
							}}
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
