// twin-of: ModeMapPoolPicker.tsx@ba9c21ca14dc

import * as R from "remeda";
import { createSignal, For } from "solid-js";
import { Divider } from "~/components/Divider";
import { ModeImage } from "~/components/Image";
import { Check } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { shortStageName, stageIds } from "~/modules/in-game-lists/stage-ids";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import { stageImageUrl } from "~/utils/urls";
import styles from "./ModeMapPoolPicker.module.css";

export function ModeMapPoolPicker(props: {
	mode: ModeShort;
	amountToPick: number;
	pool: StageId[];
	/** Stages that can be picked, the rest are not shown. */
	allowedStages: readonly StageId[];
	onChange: (stages: StageId[]) => void;
	disabled?: boolean;
}) {
	const { t } = useTranslation(["game-misc"]);
	const [wigglingStageId, setWigglingStageId] = createSignal<StageId | null>(
		null,
	);

	const stages = (): (StageId | null)[] => [
		...props.pool,
		...R.times(props.amountToPick - props.pool.length, () => null),
	];

	const handlePickedStageClick = (stageId: StageId) => {
		props.onChange(props.pool.filter((s) => s !== stageId));
	};

	const handleUnpickedStageClick = (stageId: StageId) => {
		if (stages()[props.amountToPick - 1] !== null) {
			setWigglingStageId(stageId);
			return;
		}

		if (props.pool.includes(stageId)) {
			return;
		}

		props.onChange([...props.pool, stageId].sort((a, b) => a - b));
	};

	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset would restyle the picker and need the mode image divider as its legend
		<div
			class={[styles.container, "stack sm"]}
			role="group"
			aria-label={t(`game-misc:MODE_LONG_${props.mode}`)}
		>
			<div class="stack sm horizontal justify-center">
				<For each={R.times(props.amountToPick, (index) => index)}>
					{(index) => (
						<MapSlot number={index + 1} picked={stages()[index] !== null} />
					)}
				</For>
			</div>
			<Divider class={styles.divider}>
				<ModeImage mode={props.mode} size={32} />
			</Divider>
			<div class="stack sm horizontal flex-wrap justify-center mt-1">
				<For
					each={stageIds.filter((stageId) =>
						props.allowedStages.includes(stageId),
					)}
				>
					{(stageId) => {
						const selected = () => stages().includes(stageId);

						const onClick = () => {
							if (props.disabled) return;
							if (selected()) return handlePickedStageClick(stageId);

							handleUnpickedStageClick(stageId);
						};

						return (
							<MapButton
								stageId={stageId}
								mode={props.mode}
								onClick={onClick}
								selected={selected()}
								wiggle={wigglingStageId() === stageId}
								onWiggleEnd={() => setWigglingStageId(null)}
								disabled={props.disabled}
								testId={`map-pool-${props.mode}-${stageId}`}
							/>
						);
					}}
				</For>
			</div>
		</div>
	);
}

function MapSlot(props: { number: number; picked: boolean }) {
	return (
		<div class={[styles.slot, { [styles.slotPicked]: props.picked }]}>
			{props.picked ? <Check class={styles.slotIcon} /> : props.number}
		</div>
	);
}

function MapButton(props: {
	stageId: StageId;
	mode: ModeShort;
	onClick: () => void;
	selected?: boolean;
	wiggle?: boolean;
	onWiggleEnd?: () => void;
	disabled?: boolean;
	testId: string;
}) {
	const { t } = useTranslation(["game-misc"]);

	return (
		<div class={["stack items-center relative", styles.mapButtonContainer]}>
			<button
				class={[
					styles.mapButton,
					{
						[styles.mapButtonWiggle]: props.wiggle,
						[styles.mapButtonGreyedOut]: props.selected,
					},
				]}
				style={{
					"--map-image-url": `url("${stageImageUrl(props.stageId)}.avif")`,
				}}
				onClick={() => props.onClick()}
				onAnimationEnd={() => {
					if (props.wiggle) props.onWiggleEnd?.();
				}}
				disabled={props.disabled}
				type="button"
				aria-pressed={props.selected ? "true" : "false"}
				aria-label={`${t(`game-misc:STAGE_${props.stageId}`)} (${t(`game-misc:MODE_LONG_${props.mode}`)})`}
				data-testid={props.testId}
			/>
			{props.selected ? (
				<Check
					class={styles.mapButtonIcon}
					onClick={() => props.onClick()}
					data-testid={`${props.testId}-picked`}
				/>
			) : null}
			<div class={styles.mapButtonLabel}>
				{shortStageName(t(`game-misc:STAGE_${props.stageId}`))}
			</div>
		</div>
	);
}
