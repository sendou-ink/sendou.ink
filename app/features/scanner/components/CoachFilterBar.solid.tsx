// twin-of: CoachFilterBar.tsx@c0a40da8397c
/** Coach mode's game filters (core/CoachFilters.ts) as filter bar pills, offering only the values the file's games read. */
import type { JSX } from "@solidjs/web";
import {
	type SelectKey,
	SendouSelect,
	SendouSelectItem,
} from "~/components/elements/Select";
import type { FilterBarPill } from "~/components/filter-bar/FilterBar";
import { FilterBar } from "~/components/filter-bar/FilterBar";
import { ModeImage, StageImage, WeaponImage } from "~/components/Image";
import { RadioGroupFormField } from "~/form/fields/InputGroupFormField";
import type {
	MainWeaponId,
	ModeShort,
	StageId,
} from "~/modules/in-game-lists/types";
import * as CoachFilters from "../core/CoachFilters";
import {
	lobbyLabel,
	mainWeaponLabel,
	modeLabel,
	stageLabel,
} from "../core/labels";
import type { ScannerLobby } from "../scanner-types";

export function CoachFilterBar(props: {
	filters: CoachFilters.Filters;
	options: CoachFilters.Options;
	onChange: (filters: CoachFilters.Filters) => void;
	/** shown at the bar's end, e.g. how many games pass */
	summary: JSX.Element;
}) {
	const set = (patch: Partial<CoachFilters.Filters>) =>
		props.onChange({ ...props.filters, ...patch });

	// the pills are kept stable, their changing values read through getters
	const pills: FilterBarPill[] = [
		{
			key: "lobby",
			name: "Match type",
			get formattedValue() {
				return lobbyLabel(props.filters.lobby);
			},
			onRemove: () => set({ lobby: null }),
			usableLoggedOut: true,
			get popover() {
				return (
					<SendouSelect
						aria-label="Match type"
						items={props.options.lobbies.map((id) => ({ id }))}
						selectedKey={props.filters.lobby}
						onSelectionChange={(key) =>
							set({ lobby: key as ScannerLobby | null })
						}
					>
						{({ id }) => (
							<SendouSelectItem id={id}>{lobbyLabel(id)}</SendouSelectItem>
						)}
					</SendouSelect>
				);
			},
		},
		{
			key: "mode",
			name: "Mode",
			get formattedValue() {
				return modeLabel(props.filters.mode);
			},
			onRemove: () => set({ mode: null }),
			usableLoggedOut: true,
			get popover() {
				return (
					<SendouSelect
						aria-label="Mode"
						items={props.options.modes.map((id) => ({ id }))}
						selectedKey={props.filters.mode}
						onSelectionChange={(key) => set({ mode: key as ModeShort | null })}
					>
						{({ id }) => (
							<SendouSelectItem id={id} textValue={modeLabel(id)!}>
								<span class="stack horizontal sm items-center">
									<ModeImage mode={id} size={18} />
									{modeLabel(id)}
								</span>
							</SendouSelectItem>
						)}
					</SendouSelect>
				);
			},
		},
		{
			key: "stage",
			name: "Stage",
			get formattedValue() {
				return stageLabel(props.filters.stage);
			},
			onRemove: () => set({ stage: null }),
			usableLoggedOut: true,
			get popover() {
				return (
					<SendouSelect
						aria-label="Stage"
						items={props.options.stages.map((id) => ({ id }))}
						selectedKey={props.filters.stage}
						onSelectionChange={(key) => set({ stage: key as StageId | null })}
						search={{}}
					>
						{({ id }) => (
							<SendouSelectItem id={id} textValue={stageLabel(id)!}>
								<span class="stack horizontal sm items-center">
									<StageImage stageId={id} width={32} class="rounded" />
									{stageLabel(id)}
								</span>
							</SendouSelectItem>
						)}
					</SendouSelect>
				);
			},
		},
		{
			key: "knockout",
			name: "Ending",
			get formattedValue() {
				return props.filters.knockout === null
					? null
					: props.filters.knockout
						? "Knockout"
						: "Played to time";
			},
			onRemove: () => set({ knockout: null }),
			onAdd: () => set({ knockout: true }),
			usableLoggedOut: true,
			get popover() {
				return (
					<RadioGroupFormField
						name="knockout"
						label="Ending"
						items={[
							{ label: "Knockout", value: "KO" },
							{ label: "Played to time", value: "TIME" },
						]}
						value={props.filters.knockout === false ? "TIME" : "KO"}
						onChange={(value) => set({ knockout: value === "KO" })}
						onBlur={() => {}}
					/>
				);
			},
		},
		weaponPill({
			key: "friendlyWeapon",
			name: "Team weapon",
			weapons: () => props.options.friendlyWeapons,
			value: () => props.filters.friendlyWeapon,
			onChange: (friendlyWeapon) => set({ friendlyWeapon }),
		}),
		weaponPill({
			key: "enemyWeapon",
			name: "Enemy weapon",
			weapons: () => props.options.enemyWeapons,
			value: () => props.filters.enemyWeapon,
			onChange: (enemyWeapon) => set({ enemyWeapon }),
		}),
		namePill({
			key: "friendlyName",
			name: "Teammate",
			names: () => props.options.friendlyNames,
			value: () => props.filters.friendlyName,
			onChange: (friendlyName) => set({ friendlyName }),
		}),
		namePill({
			key: "enemyName",
			name: "Enemy",
			names: () => props.options.enemyNames,
			value: () => props.filters.enemyName,
			onChange: (enemyName) => set({ enemyName }),
		}),
	];

	return (
		<FilterBar
			pills={pills}
			onReset={
				CoachFilters.isActive(props.filters)
					? () => props.onChange(CoachFilters.DEFAULT_FILTERS)
					: undefined
			}
			actions={props.summary}
		/>
	);
}

function weaponPill(args: {
	key: string;
	name: string;
	weapons: () => MainWeaponId[];
	value: () => MainWeaponId | null;
	onChange: (value: MainWeaponId | null) => void;
}): FilterBarPill {
	return {
		key: args.key,
		name: args.name,
		get formattedValue() {
			return mainWeaponLabel(args.value());
		},
		onRemove: () => args.onChange(null),
		usableLoggedOut: true,
		get popover() {
			return (
				<SendouSelect
					aria-label={args.name}
					items={args.weapons().map((id) => ({ id }))}
					selectedKey={args.value()}
					onSelectionChange={(selected) =>
						args.onChange(toNullableNumber(selected))
					}
					search={{}}
				>
					{({ id }) => (
						<SendouSelectItem id={id} textValue={mainWeaponLabel(id)!}>
							<span class="stack horizontal sm items-center">
								<WeaponImage weaponSplId={id} variant="badge" size={24} />
								{mainWeaponLabel(id)}
							</span>
						</SendouSelectItem>
					)}
				</SendouSelect>
			);
		},
	};
}

function namePill(args: {
	key: string;
	name: string;
	names: () => string[];
	value: () => string | null;
	onChange: (value: string | null) => void;
}): FilterBarPill {
	return {
		key: args.key,
		name: args.name,
		get formattedValue() {
			return args.value();
		},
		onRemove: () => args.onChange(null),
		usableLoggedOut: true,
		get popover() {
			return (
				<SendouSelect
					aria-label={args.name}
					items={args.names().map((id) => ({ id }))}
					selectedKey={args.value()}
					onSelectionChange={(selected) =>
						args.onChange(selected === null ? null : String(selected))
					}
					search={{}}
				>
					{({ id }) => <SendouSelectItem id={id}>{id}</SendouSelectItem>}
				</SendouSelect>
			);
		},
	};
}

function toNullableNumber<T extends number>(key: SelectKey | null): T | null {
	return key === null ? null : (Number(key) as T);
}
