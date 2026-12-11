// twin-of: MatchActionPickBanTab.tsx@f609641cfada
import type { JSX } from "@solidjs/web";
import { children, createSignal, For, Match, Switch } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { Check, X } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { shortStageName } from "~/modules/in-game-lists/stage-ids";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import { stageImageUrl } from "~/utils/urls";
import { Divider } from "../Divider";
import { SendouTabPanel } from "../elements/Tabs";
import { ModeImage } from "../Image";
import styles from "./MatchActionPickBanTab.module.css";
import { TAB_KEYS } from "./MatchTabs";

export interface PickBanMapOption {
	stageId?: StageId;
	mode?: ModeShort;
	picker?: "US" | "THEM" | "BOTH";
	/** Position in the map list, also tells apart copies of a map listed more than once. */
	nth?: number;
}

interface PickBanSubmission {
	type: "PICK" | "BAN";
	map: PickBanMapOption;
}

interface MatchActionPickBanTabProps {
	options: PickBanMapOption[];
	type: "PICK" | "BAN";
	onSubmit?: (data: PickBanSubmission) => void;
	isSubmitting?: boolean;
	actionButtons?: JSX.Element;
	secondaryAction?: JSX.Element;
	waitingFor?: string;
}

interface GridProps {
	options: PickBanMapOption[];
	type: "PICK" | "BAN";
	selected?: PickBanMapOption;
	onSelect: (option: PickBanMapOption) => void;
	disabled?: boolean;
}

export function MatchActionPickBanTab(props: MatchActionPickBanTabProps) {
	const { t } = useTranslation(["q", "common", "game-misc"]);
	const [selected, setSelected] = createSignal<PickBanMapOption>();
	const isWaiting = () => props.waitingFor !== undefined;
	const actionButtons = children(() => props.actionButtons);

	const layout = (): "STAGE_BY_MODE" | "STAGE_ONLY" | "MODE_ONLY" => {
		const hasStage = props.options.every(
			(option) => option.stageId !== undefined,
		);
		const hasMode = props.options.every((option) => option.mode !== undefined);

		return hasStage && hasMode
			? "STAGE_BY_MODE"
			: hasStage
				? "STAGE_ONLY"
				: "MODE_ONLY";
	};

	const titleKey = () =>
		layout() === "MODE_ONLY"
			? props.type === "PICK"
				? "q:match.action.pickMode"
				: "q:match.action.banMode"
			: props.type === "PICK"
				? "q:match.action.pickStage"
				: "q:match.action.banStage";

	const selectedLabel = () => {
		const current = selected();
		if (!current) return null;
		const stageName =
			current.stageId !== undefined
				? t(`game-misc:STAGE_${current.stageId}`)
				: null;
		const modeName =
			current.mode !== undefined
				? t(
						current.stageId !== undefined
							? `common:modes.short.${current.mode}`
							: `game-misc:MODE_LONG_${current.mode}`,
					)
				: null;
		if (stageName && modeName) return `${stageName} (${modeName})`;
		return stageName ?? modeName;
	};

	const gridProps: GridProps = {
		get options() {
			return props.options;
		},
		get type() {
			return props.type;
		},
		get selected() {
			return selected();
		},
		onSelect: (option) => setSelected(option),
		get disabled() {
			return isWaiting();
		},
	};

	return (
		<SendouTabPanel id={TAB_KEYS.ACTION}>
			<div class={styles.root}>
				<div class={styles.title}>{t(titleKey())}</div>
				{actionButtons() ? (
					<div class={styles.actionButtons}>{actionButtons()}</div>
				) : null}

				<div class={styles.options}>
					<Switch fallback={<ModeOnlyGrid {...gridProps} />}>
						<Match when={layout() === "STAGE_BY_MODE"}>
							<StageByModeGrid {...gridProps} />
						</Match>
						<Match when={layout() === "STAGE_ONLY"}>
							<StageOnlyGrid {...gridProps} />
						</Match>
					</Switch>
				</div>

				{isWaiting() ? (
					<p class={styles.waiting}>
						{t("q:match.action.pickBanWaiting", {
							teamName: props.waitingFor,
						})}
					</p>
				) : (
					<>
						<p class={styles.prompt}>
							{selectedLabel() ? (
								<>
									<span
										class={
											props.type === "PICK" ? styles.verbPick : styles.verbBan
										}
									>
										{props.type === "PICK"
											? t("q:match.action.picking")
											: t("q:match.action.banning")}
									</span>{" "}
									{selectedLabel()}
								</>
							) : (
								t("q:match.action.pickBanPrompt")
							)}
						</p>

						<SendouButton
							variant="primary"
							class={styles.submit}
							isDisabled={!selected() || props.isSubmitting}
							onClick={() => {
								const current = selected();
								if (!current) return;
								props.onSubmit?.({ type: props.type, map: current });
							}}
							testId="pick-ban-submit-button"
						>
							{t("common:actions.submit")}
						</SendouButton>
					</>
				)}
			</div>
			{props.secondaryAction}
		</SendouTabPanel>
	);
}

function StageByModeGrid(props: GridProps) {
	const { t } = useTranslation(["game-misc"]);

	const groups = () => {
		const modesInOrder: ModeShort[] = [];
		const byMode = new Map<ModeShort, PickBanMapOption[]>();
		for (const option of props.options) {
			const mode = option.mode!;
			if (!byMode.has(mode)) {
				byMode.set(mode, []);
				modesInOrder.push(mode);
			}
			byMode.get(mode)!.push(option);
		}

		return modesInOrder.map((mode) => ({ mode, options: byMode.get(mode)! }));
	};

	return (
		<For each={groups()} keyed={(group) => group.mode}>
			{(group) => (
				// biome-ignore lint/a11y/useSemanticElements: a fieldset would restyle the group and carry form semantics this grid does not have
				<div
					class={styles.modeGroup}
					role="group"
					aria-label={t(`game-misc:MODE_LONG_${group().mode}`)}
					data-testid="pick-ban-mode-group"
				>
					<Divider class={styles.divider}>
						<ModeImage mode={group().mode} size={32} />
					</Divider>
					<div class={styles.stageGrid}>
						<For
							each={group().options}
							keyed={(option) =>
								`${option.stageId}-${option.mode}-${option.nth}`
							}
						>
							{(option) => (
								<StageTile
									option={option()}
									type={props.type}
									isSelected={isSameOption(option(), props.selected)}
									onSelect={() => props.onSelect(option())}
									disabled={props.disabled}
								/>
							)}
						</For>
					</div>
				</div>
			)}
		</For>
	);
}

function StageOnlyGrid(props: GridProps) {
	return (
		<div class={styles.stageGrid}>
			<For each={props.options} keyed={(option) => option.stageId}>
				{(option) => (
					<StageTile
						option={option()}
						type={props.type}
						isSelected={isSameOption(option(), props.selected)}
						onSelect={() => props.onSelect(option())}
						disabled={props.disabled}
					/>
				)}
			</For>
		</div>
	);
}

function ModeOnlyGrid(props: GridProps) {
	return (
		<div class={styles.modeGrid}>
			<For each={props.options} keyed={(option) => option.mode}>
				{(option) => (
					<ModeTile
						option={option()}
						type={props.type}
						isSelected={isSameOption(option(), props.selected)}
						onSelect={() => props.onSelect(option())}
						disabled={props.disabled}
					/>
				)}
			</For>
		</div>
	);
}

interface TileProps {
	option: PickBanMapOption;
	type: "PICK" | "BAN";
	isSelected: boolean;
	onSelect: () => void;
	disabled?: boolean;
}

function StageTile(props: TileProps) {
	const { t } = useTranslation(["q", "game-misc"]);

	const stageName = () =>
		shortStageName(t(`game-misc:STAGE_${props.option.stageId!}`));
	const accessibleName = () =>
		[
			`${props.type === "PICK" ? "Pick" : "Ban"} ${stageName()}`,
			props.option.mode
				? `(${t(`game-misc:MODE_LONG_${props.option.mode}`)})`
				: null,
			props.option.nth ? `#${props.option.nth}` : null,
		]
			.filter(Boolean)
			.join(" ");

	return (
		<div class={styles.tileContainer}>
			<div class={styles.tileWrapper}>
				<button
					type="button"
					class={[
						styles.tile,
						styles.stageTile,
						{ [styles.tileSelected]: props.isSelected },
					]}
					style={{
						"--map-image-url": `url("${stageImageUrl(props.option.stageId!)}.avif")`,
					}}
					onClick={() => props.onSelect()}
					disabled={props.disabled}
					data-testid="pick-ban-button"
					aria-pressed={props.isSelected ? "true" : "false"}
					aria-label={accessibleName()}
				/>
				<SelectedIcon isSelected={props.isSelected} type={props.type} />
				{props.option.nth ? (
					<span class={styles.tileNumber}>{props.option.nth}</span>
				) : null}
			</div>
			<div class={styles.tileLabel}>{stageName()}</div>
			{props.option.picker ? (
				<span
					class={[
						styles.tileFrom,
						{
							"text-theme": props.option.picker === "BOTH",
							"text-success": props.option.picker === "US",
							"text-error": props.option.picker === "THEM",
						},
					]}
				>
					{props.option.picker === "US"
						? t("q:match.action.pickerUs")
						: props.option.picker === "THEM"
							? t("q:match.action.pickerThem")
							: t("q:match.action.pickerBoth")}
				</span>
			) : null}
		</div>
	);
}

function ModeTile(props: TileProps) {
	const { t } = useTranslation(["game-misc"]);

	return (
		<div class={styles.tileContainer}>
			<div class={styles.tileWrapper}>
				<button
					type="button"
					class={[
						styles.tile,
						styles.modeTile,
						{ [styles.tileSelected]: props.isSelected },
					]}
					onClick={() => props.onSelect()}
					disabled={props.disabled}
					data-testid="pick-ban-button"
					aria-pressed={props.isSelected ? "true" : "false"}
				>
					<ModeImage mode={props.option.mode!} size={48} />
				</button>
				<SelectedIcon isSelected={props.isSelected} type={props.type} />
			</div>
			<div class={styles.tileLabel}>
				{t(`game-misc:MODE_LONG_${props.option.mode!}`)}
			</div>
		</div>
	);
}

function SelectedIcon(props: { isSelected: boolean; type: "PICK" | "BAN" }) {
	return (
		<>
			{props.isSelected ? (
				props.type === "PICK" ? (
					<Check class={`${styles.tileIcon} ${styles.tileIconPick}`} />
				) : (
					<X class={`${styles.tileIcon} ${styles.tileIconBan}`} />
				)
			) : null}
		</>
	);
}

function isSameOption(a: PickBanMapOption, b: PickBanMapOption | undefined) {
	if (!b) return false;
	return a.stageId === b.stageId && a.mode === b.mode && a.nth === b.nth;
}
