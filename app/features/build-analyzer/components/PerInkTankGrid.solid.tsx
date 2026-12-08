// twin-of: PerInkTankGrid.tsx@c776cf40cda4
import { createMemo, createSignal, For } from "solid-js";
import { Ability } from "~/components/Ability";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { SendouButton } from "../../../components/elements/Button";
import { SendouPopover } from "../../../components/elements/Popover";
import { MAX_AP } from "../analyzer-constants";
import type { FullInkTankOption, SpecialWeaponParams } from "../analyzer-types";
import { fullInkTankOptions } from "../core/stats";
import { mainWeaponParams, weaponParams } from "../core/utils";
import styles from "./PerInkTankGrid.module.css";

interface PerInkTankGridProps {
	weaponSplId: MainWeaponId;
}

export function PerInkTankGrid(props: PerInkTankGridProps) {
	const { t } = useTranslation(["analyzer"]);

	return (
		<SendouPopover
			popoverClassName={styles.inkGridContainer}
			trigger={
				<SendouButton variant="minimal" size="small">
					{t("analyzer:button.showConsumptionGrid")}
				</SendouButton>
			}
		>
			<Grid weaponSplId={props.weaponSplId} />
		</SendouPopover>
	);
}

// if adding to this, also update the column counts in PerInkTankGrid.module.css
const AP_VALUES_TO_SHOW = [
	0, 3, 6, 9, 10, 12, 13, 15, 16, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28,
	29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 41, 42, 44, 45, 47, 48, 51, 54,
	57,
];

function Grid(props: PerInkTankGridProps) {
	const { t } = useTranslation(["weapons", "analyzer"]);
	const [subsUsed, setSubsUsed] = createSignal(1);
	const [ismHovered, setIsmHovered] = createSignal<number>();
	const [issHovered, setIssHovered] = createSignal<number>();

	const values = createMemo(() =>
		calculateGrid({ weaponSplId: props.weaponSplId, subsUsed: subsUsed() }),
	);

	const handleHover = ({ ismAP, issAP }: { ismAP: number; issAP: number }) => {
		setIsmHovered(ismAP);
		setIssHovered(issAP);
	};

	const handleMouseLeaveGrid = () => {
		setIsmHovered(undefined);
		setIssHovered(undefined);
	};

	return (
		<div>
			<h2 class="text-lg text-center">
				{t("analyzer:perInkTankGrid.header", {
					weapon: t(`weapons:MAIN_${props.weaponSplId}`),
					count: subsUsed(),
				})}
			</h2>
			<div class="stack horizontal md justify-center my-2">
				{[0, 1, 2].map((subsUsedOption) => {
					const id = String(subsUsedOption);
					return (
						<div class="stack horizontal xs items-center">
							<input
								type="radio"
								id={id}
								name="subsUsed"
								value={subsUsedOption}
								checked={subsUsedOption === subsUsed()}
								onChange={(e) => setSubsUsed(Number(e.currentTarget.value))}
							/>
							<label for={id} class="mb-0">
								{subsUsedOption}
							</label>
						</div>
					);
				})}
			</div>
			{/** biome-ignore lint/a11y/noStaticElementInteractions: Biome v2 migration */}
			<div class="stack horizontal sm" onMouseLeave={handleMouseLeaveGrid}>
				<div class={styles.inkGridHorizontalAbility}>
					<Ability ability="ISS" size="SUBTINY" />
				</div>
				<div class={styles.inkGrid}>
					<div class={styles.inkGridHorizontalAbility}>
						<Ability ability="ISM" size="SUBTINY" />
					</div>
					<div />
					{AP_VALUES_TO_SHOW.map((ap) => (
						<div
							class={[
								styles.inkGridAp,
								{ [styles.inkGridApFocused]: ismHovered() === ap },
							]}
						>
							{ap}
						</div>
					))}
					<InkGridRows
						values={values()}
						issHovered={issHovered()}
						onHover={handleHover}
					/>
				</div>
			</div>
		</div>
	);
}

/** Rows are updated in place when `values` changes (another subs used count), not recreated. */
function InkGridRows(props: {
	values: ReturnType<typeof calculateGrid>;
	issHovered: number | undefined;
	onHover: (aps: { ismAP: number; issAP: number }) => void;
}) {
	return (
		<For each={props.values} keyed={false}>
			{(row, i) => (
				<>
					<div
						class={[
							styles.inkGridAp,
							{
								[styles.inkGridApFocused]:
									props.issHovered === AP_VALUES_TO_SHOW[i],
							},
						]}
					>
						{AP_VALUES_TO_SHOW[i]}
					</div>
					<For each={row()} keyed={false}>
						{(cell) => <InkGridCell cell={cell()} onHover={props.onHover} />}
					</For>
				</>
			)}
		</For>
	);
}

function InkGridCell(props: {
	cell: "N/A" | ShotCellWithColor;
	onHover: (aps: { ismAP: number; issAP: number }) => void;
}) {
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: Biome v2 migration
		<div
			class={styles.inkGridCell}
			style={
				props.cell === "N/A"
					? undefined
					: {
							"--cell-color":
								typeof props.cell.shots === "number"
									? props.cell.hex
									: "var(--color-bg-high)",
						}
			}
			title={
				props.cell === "N/A"
					? undefined
					: `${props.cell.shots ?? "-"} (ISM: ${props.cell.ismAP}, ISS: ${
							props.cell.issAP
						})`
			}
			onMouseEnter={() => {
				const cell = props.cell;
				if (cell !== "N/A") {
					props.onHover({ ismAP: cell.ismAP, issAP: cell.issAP });
				}
			}}
		>
			{props.cell === "N/A" ? null : (props.cell.shots ?? "-")}
		</div>
	);
}

type ShotCellData = { shots: number | null; ismAP: number; issAP: number };
type ShotCellWithColor = ShotCellData & { hex: string | undefined };

// LDE boosts both ISM and ISS by max 18 AP each, but you need 10 AP to wear it.
const MAX_LDE_AP = 18 * 2;
const AP_NEEDED_TO_WEAR_LDE = 10;
const apsArePossible = (issAP: number, ismAP: number) =>
	issAP + ismAP - MAX_LDE_AP + AP_NEEDED_TO_WEAR_LDE <= MAX_AP;
function calculateGrid({
	weaponSplId,
	subsUsed,
}: {
	weaponSplId: MainWeaponId;
	subsUsed: number;
}) {
	const result: ("N/A" | ShotCellData)[][] = [];
	for (const issAP of AP_VALUES_TO_SHOW) {
		const row: ("N/A" | ShotCellData)[] = [];
		for (const ismAP of AP_VALUES_TO_SHOW) {
			if (!apsArePossible(issAP, ismAP)) {
				row.push("N/A" as const);
				continue;
			}

			const option = inkTankOptionsWhenNSubsUsed({
				ismAP,
				issAP,
				subsUsed,
				weaponSplId,
			});

			row.push({
				shots: option?.value ? Math.floor(option.value) : null,
				issAP,
				ismAP,
			});
		}

		result.push(row);
	}

	const withColors = addGridColors(result);

	return withColors;
}

// cheaper than calling "buildStats", which would do a lot of unnecessary work
function inkTankOptionsWhenNSubsUsed({
	issAP,
	ismAP,
	subsUsed,
	weaponSplId,
}: {
	issAP: number;
	ismAP: number;
	subsUsed: number;
	weaponSplId: MainWeaponId;
}) {
	const mainParams = mainWeaponParams(weaponSplId);

	const subWeaponParams = weaponParams().subWeapons[mainParams.subWeaponId];

	const specialWeaponParams = weaponParams().specialWeapons[
		mainParams.specialWeaponId
	] as SpecialWeaponParams;

	const options = fullInkTankOptions({
		abilityPoints: new Map([
			["ISS", issAP],
			["ISM", ismAP],
		]),
		weaponSplId,
		hasTacticooler: false,
		mainOnlyAbilities: [],
		mainWeaponParams: mainParams,
		specialWeaponParams,
		subWeaponParams,
	});

	return optionsToPreferred(options).find((o) => o.subsUsed === subsUsed);
}

const PREFERRED_KEYS: FullInkTankOption["type"][] = ["FULL_CHARGE"];
function optionsToPreferred(options: ReturnType<typeof fullInkTankOptions>) {
	if (!options.some((option) => PREFERRED_KEYS.includes(option.type))) {
		return options;
	}

	return options.filter((option) => PREFERRED_KEYS.includes(option.type));
}

function addGridColors(
	grid: ("N/A" | ShotCellData)[][],
): ("N/A" | ShotCellWithColor)[][] {
	const maxValue = grid
		.flat()
		.filter(
			(v): v is { shots: number; ismAP: number; issAP: number } =>
				v !== "N/A" && v.shots !== null,
		)
		.reduce((max, v) => Math.max(max, v.shots), 0);

	const minValue = grid
		.flat()
		.filter(
			(v): v is { shots: number; ismAP: number; issAP: number } =>
				v !== "N/A" && v.shots !== null,
		)
		.reduce((min, v) => Math.min(min, v.shots), Number.POSITIVE_INFINITY);

	const result = grid.map((row) =>
		row.map((cell) => {
			if (cell === "N/A") return cell;
			if (cell.shots === null) return { ...cell, hex: undefined };

			const { shots } = cell;
			const hex = generateHexCode({
				minValue,
				maxValue,
				value: shots,
			});

			return {
				...cell,
				hex,
			};
		}),
	);

	return result;
}

function generateHexCode({
	minValue,
	maxValue,
	value,
}: {
	minValue: number;
	maxValue: number;
	value: number;
}) {
	const clampedValue = Math.max(minValue, Math.min(value, maxValue));
	const normalizedPosition = (clampedValue - minValue) / (maxValue - minValue);

	const saturationFactor = 0.5;
	const brightnessFactor = 0.8;

	const red =
		Math.floor(255 * (1 - normalizedPosition) * saturationFactor) +
		Math.floor(255 * (1 - brightnessFactor));
	const green =
		Math.floor(255 * normalizedPosition * saturationFactor) +
		Math.floor(255 * (1 - brightnessFactor));
	const blue = Math.floor(255 * (1 - brightnessFactor));

	const hex = ((1 << 24) | (red << 16) | (green << 8) | blue)
		.toString(16)
		.slice(1)
		.toUpperCase();

	return `#${hex}`;
}
