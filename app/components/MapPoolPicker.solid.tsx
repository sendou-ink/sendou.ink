// twin-of: MapPoolPicker.tsx@a14a9a090200
import {
	type Accessor,
	createMemo,
	createSignal,
	createUniqueId,
	For,
} from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { SendouSwitch } from "~/components/elements/Switch";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { FormMessage } from "~/components/FormMessage";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Image } from "~/components/Image";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import { SENDOUQ_MAP_POOL } from "~/features/match-profile/banned-maps";
import { initialCheckedAttribute } from "~/glue/form-controls";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { modesShort } from "~/modules/in-game-lists/modes";
import { stageIds } from "~/modules/in-game-lists/stage-ids";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import { modeImageUrl, stageBannerImageUrl } from "~/utils/urls";
import styles from "./MapPoolPicker.module.css";

/** A preset offered in the picker's quick fill row. */
export type MapPoolQuickFill = { label: string; mapPool: MapPool };

/** Picks stages of a map pool, one tab per mode. */
export function MapPoolPicker(props: {
	mapPool: MapPool;
	onChange: (mapPool: MapPool) => void;
	/** Shows a quick fill row with these presets plus clearing and pasting a map pool link. Presets apply only to an empty pool. */
	quickFill?: MapPoolQuickFill[];
	/** Limits the pool to these modes, default every mode. */
	modes?: readonly ModeShort[];
	/** Shows a toggle below the picker that limits the listed stages to the ones legal in SendouQ. */
	sendouQFilter?: boolean;
	disabled?: boolean;
	"aria-label"?: string;
}) {
	const { t } = useTranslation(["game-misc", "forms", "common"]);
	const id = createUniqueId();
	const [isSendouQLegalOnly, setIsSendouQLegalOnly] = createSignal(false);
	const [
		isSendouQIllegalRemovalConfirmOpen,
		setIsSendouQIllegalRemovalConfirmOpen,
	] = createSignal(false);

	const modes = () => props.modes ?? modesShort;

	const [selectedMode, setSelectedMode] = createSignal<ModeShort | null>(null);
	// the tab first shown follows the pool it was mounted with, later pool changes don't move it
	let initiallySelectedMode: ModeShort | undefined;
	const shownMode = createMemo(() => {
		if (!initiallySelectedMode) {
			initiallySelectedMode = initialMode(props.mapPool, modes());
		}
		const selected = selectedMode() ?? initiallySelectedMode;
		return modes().includes(selected) ? selected : modes()[0];
	});

	const handleChange = (newMapPool: MapPool) => {
		const allowedModes = modes();
		props.onChange(
			new MapPool(
				newMapPool.stageModePairs.filter((pair) =>
					allowedModes.includes(pair.mode),
				),
			),
		);
	};

	const toggleStage = (mode: ModeShort, stageId: StageId) => {
		const parsed = props.mapPool.parsed;
		const stages = parsed[mode];

		handleChange(
			new MapPool({
				...parsed,
				[mode]: stages.includes(stageId)
					? stages.filter((poolStageId) => poolStageId !== stageId)
					: [...stages, stageId],
			}),
		);
	};

	const sendouQIllegalPairs = () =>
		props.mapPool.stageModePairs.filter((pair) => !SENDOUQ_MAP_POOL.has(pair));

	const enableSendouQLegalOnly = () => {
		setIsSendouQLegalOnly(true);
		handleChange(
			new MapPool(
				props.mapPool.stageModePairs.filter((pair) =>
					SENDOUQ_MAP_POOL.has(pair),
				),
			),
		);
	};

	const handleSendouQLegalOnlyChange = (isLegalOnly: boolean) => {
		if (!isLegalOnly) {
			setIsSendouQLegalOnly(false);
		} else if (sendouQIllegalPairs().length > 0) {
			setIsSendouQIllegalRemovalConfirmOpen(true);
		} else {
			enableSendouQLegalOnly();
		}
	};

	const tabKey = (mode: ModeShort) => `${id}-${mode}`;

	return (
		<div class={styles.root}>
			{props.quickFill ? (
				<QuickFillRow
					presets={props.quickFill}
					disabled={props.disabled}
					isPoolEmpty={props.mapPool.isEmpty()}
					onFill={handleChange}
				/>
			) : null}
			<SendouTabs
				class={styles.tabs}
				selectedKey={tabKey(shownMode())}
				onSelectionChange={(key) =>
					setSelectedMode(
						modes().find((mode) => tabKey(mode) === key) ?? shownMode(),
					)
				}
			>
				<SendouTabList aria-label={props["aria-label"]}>
					<For each={modes()}>
						{(mode) => (
							<SendouTab
								id={tabKey(mode)}
								icon={
									<Image
										path={modeImageUrl(mode)}
										alt=""
										width={18}
										height={18}
									/>
								}
							>
								{t(`game-misc:MODE_LONG_${mode}`)}
								<span class={styles.count}>
									{props.mapPool.countMapsByMode(mode)}
								</span>
							</SendouTab>
						)}
					</For>
				</SendouTabList>
				<For each={modes()}>
					{(mode) => (
						<SendouTabPanel id={tabKey(mode)}>
							<StageGrid
								mode={mode}
								mapPool={props.mapPool}
								isSendouQLegalOnly={isSendouQLegalOnly()}
								disabled={props.disabled}
								onToggle={(stageId) => toggleStage(mode, stageId)}
							/>
						</SendouTabPanel>
					)}
				</For>
			</SendouTabs>
			{props.sendouQFilter ? (
				<>
					<SendouSwitch
						size="small"
						isSelected={isSendouQLegalOnly()}
						onChange={handleSendouQLegalOnlyChange}
						isDisabled={props.disabled}
					>
						{t("forms:mapPool.sendouQLegalOnly")}
					</SendouSwitch>
					<FormWithConfirm
						isOpen={isSendouQIllegalRemovalConfirmOpen()}
						onOpenChange={setIsSendouQIllegalRemovalConfirmOpen}
						dialogHeading={t("forms:mapPool.sendouQLegalOnlyConfirm")}
						description={sendouQIllegalPairs()
							.map(
								(pair) =>
									`${t(`common:modes.short.${pair.mode}`)} ${t(`game-misc:STAGE_${pair.stageId}`)}`,
							)
							.join(", ")}
						submitButtonText={t("common:actions.remove")}
						onConfirm={enableSendouQLegalOnly}
					/>
				</>
			) : null}
		</div>
	);
}

/** The quick fill presets offered everywhere a map pool is picked: SendouQ's pool and every stage in the ranked modes. */
export function useMapPoolQuickFill(): Accessor<MapPoolQuickFill[]> {
	const { t } = useTranslation(["forms"]);

	return createMemo(() => [
		{
			label: t("forms:mapPool.quickFill.sendouQ"),
			mapPool: new MapPool(
				SENDOUQ_MAP_POOL.stageModePairs.filter((pair) => pair.mode !== "TW"),
			),
		},
		{
			label: t("forms:mapPool.quickFill.rankedModes"),
			mapPool: MapPool.ANARCHY,
		},
	]);
}

function StageGrid(props: {
	mode: ModeShort;
	mapPool: MapPool;
	isSendouQLegalOnly: boolean;
	disabled?: boolean;
	onToggle: (stageId: StageId) => void;
}) {
	const { t } = useTranslation(["game-misc"]);

	const shownStageIds = createMemo(() =>
		props.isSendouQLegalOnly
			? stageIds.filter((stageId) =>
					SENDOUQ_MAP_POOL.has({ stageId, mode: props.mode }),
				)
			: stageIds,
	);

	return (
		<div class={styles.stages}>
			<For each={shownStageIds()}>
				{(stageId) => {
					const isPicked = createMemo(() =>
						props.mapPool.has({ stageId, mode: props.mode }),
					);

					return (
						<label
							class={styles.stage}
							style={{
								"--stage-banner": `url(${stageBannerImageUrl(stageId)})`,
							}}
						>
							<input
								type="checkbox"
								checked={isPicked()}
								ref={initialCheckedAttribute(isPicked)}
								onChange={() => props.onToggle(stageId)}
								disabled={props.disabled}
							/>
							{t(`game-misc:STAGE_${stageId}`)}
						</label>
					);
				}}
			</For>
		</div>
	);
}

function QuickFillRow(props: {
	presets: MapPoolQuickFill[];
	disabled?: boolean;
	isPoolEmpty: boolean;
	onFill: (mapPool: MapPool) => void;
}) {
	const { t } = useTranslation(["forms", "common"]);
	const [isPasteOpen, setIsPasteOpen] = createSignal(false);

	return (
		<div class={styles.quickFill}>
			<span class={styles.quickFillLabel}>{t("forms:mapPool.quickFill")}</span>
			<For each={props.presets} keyed={false}>
				{(preset) => (
					<SendouButton
						variant="outlined"
						size="small"
						class={styles.quickFillButton}
						isDisabled={props.disabled || !props.isPoolEmpty}
						onClick={() => props.onFill(preset().mapPool)}
					>
						{preset().label}
					</SendouButton>
				)}
			</For>
			<FormWithConfirm
				dialogHeading={t("forms:mapPool.clearConfirm")}
				submitButtonText={t("common:actions.clear")}
				onConfirm={() => props.onFill(MapPool.EMPTY)}
			>
				<SendouButton
					variant="outlined-destructive"
					size="small"
					class={styles.quickFillButton}
					isDisabled={props.disabled || props.isPoolEmpty}
				>
					{t("common:actions.clear")}
				</SendouButton>
			</FormWithConfirm>
			<SendouPopover
				isOpen={isPasteOpen()}
				onOpenChange={setIsPasteOpen}
				popoverClassName={styles.pastePopover}
				trigger={
					<SendouButton
						variant="outlined"
						size="small"
						class={styles.quickFillButton}
						isDisabled={props.disabled || !props.isPoolEmpty}
					>
						{t("forms:mapPool.pasteLink")}
					</SendouButton>
				}
			>
				<PasteMapPoolLink
					onPaste={(mapPool) => {
						props.onFill(mapPool);
						setIsPasteOpen(false);
					}}
				/>
			</SendouPopover>
		</div>
	);
}

function PasteMapPoolLink(props: { onPaste: (mapPool: MapPool) => void }) {
	const { t } = useTranslation(["forms"]);
	const id = createUniqueId();
	const [link, setLink] = createSignal("");

	const isInvalid = () =>
		link().trim() !== "" && !MapPool.fromUserInput(link());

	const handleChange = (newLink: string) => {
		setLink(newLink);

		const mapPool = MapPool.fromUserInput(newLink);
		if (mapPool) props.onPaste(mapPool);
	};

	return (
		<div class={styles.paste}>
			<label for={id}>{t("forms:mapPool.pasteLinkLabel")}</label>
			<input
				id={id}
				value={link()}
				data-autofocus="true"
				placeholder={t("forms:placeholders.scrimMapPool")}
				onInput={(event) => handleChange(event.currentTarget.value)}
				// the popover may sit inside a form, enter would submit it
				onKeyDown={(event) => {
					if (event.key === "Enter") event.preventDefault();
				}}
			/>
			{isInvalid() ? (
				<FormMessage type="error">
					{t("forms:errors.invalidMapPool")}
				</FormMessage>
			) : null}
		</div>
	);
}

function initialMode(mapPool: MapPool, modes: readonly ModeShort[]) {
	return (
		modes.find((mode) => mapPool.hasMode(mode)) ??
		modes.find((mode) => mode !== "TW") ??
		modes[0]
	);
}
