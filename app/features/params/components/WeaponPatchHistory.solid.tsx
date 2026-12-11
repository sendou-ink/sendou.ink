// twin-of: WeaponPatchHistory.tsx@c582d775621e
import { createMemo, For, Show } from "solid-js";
import { Divider } from "~/components/Divider";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouSwitch } from "~/components/elements/Switch";
import {
	SpecialWeaponImage,
	SubWeaponImage,
	WeaponImage,
} from "~/components/Image";
import { LocaleTime } from "~/components/LocaleTime";
import {
	damageReceiverSuffix,
	translateDamageReceiver,
} from "~/features/object-damage-calculator/calculator-constants";
import type { DamageReceiver } from "~/features/object-damage-calculator/calculator-types";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type {
	MainWeaponId,
	SpecialWeaponId,
	SubWeaponId,
} from "~/modules/in-game-lists/types";
import { useSearchParam } from "~/modules/search-params/hooks";
import * as WeaponParams from "../core/WeaponParams";
import { weaponParamsSearchParams } from "../params-search-params";
import {
	DAMAGE_MULTIPLIER_PARAM_KEY,
	INCOMING_DAMAGE_MULTIPLIER_PARAM_KEY,
	SPECIAL_POINTS_PARAM_KEY,
} from "../weapon-params-constants";
import type {
	IncomingDamageAttackers,
	KitPatchHistory,
	PatchChange,
	WeaponPatch,
} from "../weapon-params-types";
import styles from "./WeaponPatchHistory.module.css";

const PATCH_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
	day: "numeric",
	month: "short",
	year: "numeric",
};

export function WeaponPatchHistory(props: { patches: WeaponPatch[] }) {
	const { t } = useTranslation(["params"]);

	return (
		<Show
			when={props.patches.length > 0}
			fallback={<div class={styles.empty}>{t("params:noPatches")}</div>}
		>
			<div class={styles.container}>
				<For each={props.patches} keyed={(patch) => patch.version}>
					{(patch) => (
						<div class={styles.column}>
							<PatchColumnHeader
								version={patch().version}
								date={patch().date}
							/>
							<div class={styles.changes}>
								<For each={patch().changes}>
									{(change) => <ChangeBadge change={change} />}
								</For>
							</div>
						</div>
					)}
				</For>
			</div>
		</Show>
	);
}

/** Patch history one kit at a time, main/sub/special changes under dividers in the same column. */
export function WeaponPatchHistoryByKit(props: {
	kits: KitPatchHistory[];
	defaultWeaponId: MainWeaponId;
}) {
	const { t } = useTranslation(["params"]);

	const [kit, setKit] = useSearchParam(weaponParamsSearchParams, "kit");
	const selectedWeaponId = () => {
		const kitParam = kit();
		const kitIds = props.kits.map((weaponKit) => weaponKit.weaponId);
		return typeof kitParam === "number" && kitIds.includes(kitParam)
			? kitParam
			: props.defaultWeaponId;
	};
	const selectKit = (weaponId: MainWeaponId) => {
		setKit(weaponId === props.defaultWeaponId ? null : weaponId);
	};

	const [showSubSpecial, setShowSubSpecial] = useSearchParam(
		weaponParamsSearchParams,
		"kitExtras",
	);

	const selectedKit = () =>
		props.kits.find((candidate) => candidate.weaponId === selectedWeaponId()) ??
		props.kits[0];

	const patches = createMemo(() =>
		selectedKit()
			.patches.map((patch) => ({
				...patch,
				changes: showSubSpecial()
					? patch.changes
					: patch.changes.filter((change) => change.source === "main"),
			}))
			.filter((patch) => patch.changes.length > 0),
	);

	return (
		<div class={styles.kitHistory}>
			<div class={styles.controls}>
				{props.kits.length > 1 ? (
					<KitFilter
						kits={props.kits}
						selectedWeaponId={selectedKit().weaponId}
						onSelect={selectKit}
					/>
				) : null}
				<SendouSwitch
					isSelected={showSubSpecial()}
					onChange={setShowSubSpecial}
				>
					{t("params:patches.showSubSpecial")}
				</SendouSwitch>
			</div>
			<Show
				when={patches().length > 0}
				fallback={<div class={styles.empty}>{t("params:noPatches")}</div>}
			>
				<div class={styles.container}>
					<For each={patches()} keyed={(patch) => patch.version}>
						{(patch) => <KitPatchColumn patch={patch()} kit={selectedKit()} />}
					</For>
				</div>
			</Show>
		</div>
	);
}

function KitFilter(props: {
	kits: KitPatchHistory[];
	selectedWeaponId: MainWeaponId;
	onSelect: (weaponId: MainWeaponId) => void;
}) {
	const { t } = useTranslation(["weapons"]);

	return (
		<SendouChipRadioGroup>
			<For each={props.kits} keyed={(kit) => kit.weaponId}>
				{(kit) => (
					<SendouChipRadio
						name="patch-history-kit"
						value={String(kit().weaponId)}
						checked={kit().weaponId === props.selectedWeaponId}
						onChange={(value) => props.onSelect(Number(value) as MainWeaponId)}
					>
						<span class={styles.kitChip}>
							<WeaponImage
								weaponSplId={kit().weaponId}
								variant="badge"
								size={20}
							/>
							{t(`weapons:MAIN_${kit().weaponId}`)}
						</span>
					</SendouChipRadio>
				)}
			</For>
		</SendouChipRadioGroup>
	);
}

function KitPatchColumn(props: { patch: WeaponPatch; kit: KitPatchHistory }) {
	const mainChanges = () =>
		props.patch.changes.filter((change) => change.source === "main");
	const subChanges = () =>
		props.patch.changes.filter((change) => change.source === "sub");
	const specialChanges = () =>
		props.patch.changes.filter((change) => change.source === "special");

	return (
		<div class={styles.column}>
			<PatchColumnHeader
				version={props.patch.version}
				date={props.patch.date}
			/>
			<div class={styles.changes}>
				<For each={mainChanges()}>
					{(change) => <ChangeBadge change={change} />}
				</For>
				{subChanges().length > 0 ? (
					<>
						<SubWeaponDivider subWeaponId={props.kit.subWeaponId} />
						<For each={subChanges()}>
							{(change) => <ChangeBadge change={change} />}
						</For>
					</>
				) : null}
				{specialChanges().length > 0 ? (
					<>
						<SpecialWeaponDivider specialWeaponId={props.kit.specialWeaponId} />
						<For each={specialChanges()}>
							{(change) => <ChangeBadge change={change} />}
						</For>
					</>
				) : null}
			</div>
		</div>
	);
}

function SubWeaponDivider(props: { subWeaponId: SubWeaponId }) {
	const { t } = useTranslation(["weapons"]);

	return (
		<Divider smallText class={styles.divider}>
			<span class={[styles.dividerLabel, "truncate"]}>
				<SubWeaponImage subWeaponId={props.subWeaponId} size={18} />
				{t(`weapons:SUB_${props.subWeaponId}`)}
			</span>
		</Divider>
	);
}

function SpecialWeaponDivider(props: { specialWeaponId: SpecialWeaponId }) {
	const { t } = useTranslation(["weapons"]);

	return (
		<Divider smallText class={styles.divider}>
			<span class={[styles.dividerLabel, "truncate"]}>
				<SpecialWeaponImage specialWeaponId={props.specialWeaponId} size={18} />
				{t(`weapons:SPECIAL_${props.specialWeaponId}`)}
			</span>
		</Divider>
	);
}

function PatchColumnHeader(props: { version: string; date: string | null }) {
	return (
		<div class={styles.header}>
			<div class={styles.version}>{props.version}</div>
			{props.date ? (
				<LocaleTime
					date={new Date(props.date)}
					options={PATCH_DATE_OPTIONS}
					class={styles.date}
				/>
			) : null}
		</div>
	);
}

function ChangeBadge(props: { change: PatchChange }) {
	const { t } = useTranslation(["analyzer", "weapons", "game-misc"]);

	const isSpecialPoints = () =>
		props.change.category === SPECIAL_POINTS_PARAM_KEY;
	const isDamageMultiplier = () =>
		props.change.category === DAMAGE_MULTIPLIER_PARAM_KEY;
	// falloff curves serialize to long "damage @ distance" lists
	const isWideValue = () =>
		typeof props.change.from === "string" && props.change.from.includes("@");

	const label = () =>
		isSpecialPoints()
			? t("analyzer:stat.specialPoints")
			: isDamageMultiplier()
				? translateDamageReceiver(t, props.change.key as DamageReceiver)
				: props.change.key;

	const incomingAttackers = () =>
		props.change.category === INCOMING_DAMAGE_MULTIPLIER_PARAM_KEY
			? props.change.attackers
			: undefined;

	return (
		<Show
			when={incomingAttackers()}
			fallback={
				<div
					class={[
						styles.change,
						{
							[styles.buff]: props.change.kind === "buff",
							[styles.nerf]: props.change.kind === "nerf",
							[styles.wide]: isWideValue(),
						},
					]}
					title={
						isSpecialPoints() || isDamageMultiplier()
							? undefined
							: `${props.change.category}.${props.change.key}`
					}
				>
					<span class={styles.changeName}>
						{isSpecialPoints() && props.change.weaponId ? (
							<WeaponImage
								weaponSplId={props.change.weaponId}
								variant="badge"
								size={20}
								class={styles.changeIcon}
							/>
						) : null}
						{label()}
					</span>
					<span class={styles.changeValues}>
						{WeaponParams.formatValue(props.change.from)}
						<span class={styles.arrow}>→</span>
						{WeaponParams.formatValue(props.change.to)}
					</span>
				</div>
			}
		>
			{(attackers) => (
				<IncomingChangeBadge change={props.change} attackers={attackers()} />
			)}
		</Show>
	);
}

/** Attacking weapons' icons (suffixed for multi-part objects, e.g. Big Bubbler shield vs. weak point) and the from→to rate. */
function IncomingChangeBadge(props: {
	change: PatchChange;
	attackers: IncomingDamageAttackers;
}) {
	const { t } = useTranslation(["analyzer", "weapons", "game-misc"]);

	const suffix = () =>
		damageReceiverSuffix(t, props.change.key as DamageReceiver);

	return (
		<div
			class={[
				styles.change,
				styles.incoming,
				{
					[styles.buff]: props.change.kind === "buff",
					[styles.nerf]: props.change.kind === "nerf",
				},
			]}
			title={translateDamageReceiver(t, props.change.key as DamageReceiver)}
		>
			<div class={styles.attackers}>
				<span class={styles.attackerIcons}>
					<For each={props.attackers.mainWeaponIds}>
						{(id) => <WeaponImage weaponSplId={id} variant="badge" size={20} />}
					</For>
					<For each={props.attackers.subWeaponIds}>
						{(id) => <SubWeaponImage subWeaponId={id} size={20} />}
					</For>
					<For each={props.attackers.specialWeaponIds}>
						{(id) => <SpecialWeaponImage specialWeaponId={id} size={20} />}
					</For>
				</span>
				{suffix() ? (
					<span class={styles.attackerSuffix}>{suffix()}</span>
				) : null}
			</div>
			<span class={styles.changeValues}>
				{WeaponParams.formatValue(props.change.from)}
				<span class={styles.arrow}>→</span>
				{WeaponParams.formatValue(props.change.to)}
			</span>
		</div>
	);
}
