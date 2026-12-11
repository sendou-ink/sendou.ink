// twin-of: WeaponReporter.tsx@621a8cbb1194
import { createSignal, For, Repeat, Show } from "solid-js";
import { Crosshair } from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import { weaponReportDefaultOpenSchema } from "~/features/settings/settings-schemas";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type {
	MainWeaponId,
	ModeShort,
	StageId,
} from "~/modules/in-game-lists/types";
import { abilityImageUrl, SETTINGS_PAGE } from "~/utils/urls";
import { SendouButton } from "../elements/Button";
import { Image, StageImage, WeaponImage } from "../Image";
import { WeaponPoolBanner } from "../WeaponPoolBanner";
import { WeaponSelect } from "../WeaponSelect";
import { SecondaryAction } from "./SecondaryAction";
import styles from "./WeaponReporter.module.css";

export interface WeaponReporterMap {
	/** Index of the map in the match's map list, which is what a weapon is reported for. */
	mapIndex: number;
	stageId: StageId;
	mode: ModeShort;
}

export interface WeaponReporterProps {
	/** Only the maps the viewer took part in, so a subbed out player is never asked for one they did not play. */
	maps: WeaponReporterMap[];
	pastReported: MainWeaponId[];
	nextMapIndex: number;
	quickSelectWeaponIds?: MainWeaponId[];
	/** The viewer's match profile weapon pool, offered as one click picks below the select. */
	weaponPoolIds?: MainWeaponId[];
	onSubmit: (weaponSplId: MainWeaponId) => void;
	onUndo: () => void;
	isSubmitting?: boolean;
	standalone?: boolean;
}

export function WeaponReporter(props: WeaponReporterProps) {
	const { t } = useTranslation(["q", "game-misc", "common"]);
	const user = useUser();
	const persistDefaultOpen = useActionSubmit(weaponReportDefaultOpenSchema, {
		action: SETTINGS_PAGE,
		encType: "application/json",
	});
	const [isOpen, setIsOpen] = createSeededSignal(
		() => user()?.preferences.weaponReportDefaultOpen ?? false,
	);

	const inputTargetMap = () =>
		props.maps.find((map) => map.mapIndex === props.nextMapIndex);
	const unreportedCount = () =>
		inputTargetMap()
			? props.maps.length - props.pastReported.length - 1
			: props.maps.length - props.pastReported.length;
	const allReported = () =>
		props.pastReported.length > 0 &&
		!inputTargetMap() &&
		unreportedCount() === 0;

	const handleToggle = (newOpen: boolean) => {
		setIsOpen(newOpen);
		persistDefaultOpen.submit("UPDATE_WEAPON_REPORT_DEFAULT_OPEN", {
			newValue: newOpen,
		});
	};

	return (
		<SecondaryAction
			isOpen={isOpen()}
			onOpenChange={handleToggle}
			collapsedLabel={t("q:match.actions.reportWeapons")}
			collapsedIcon={<Crosshair size={16} />}
			standalone={props.standalone}
			alwaysOpen={allReported()}
		>
			<Show when={inputTargetMap()}>
				{(map) => (
					// keyed so the selection stays put while submitting and resets once the report lands
					<Show when={String(props.nextMapIndex)} keyed>
						{(_mapIndexKey) => (
							<WeaponInput
								map={map()}
								quickSelectWeaponIds={props.quickSelectWeaponIds}
								weaponPoolIds={props.weaponPoolIds}
								isSubmitting={props.isSubmitting}
								onSubmit={props.onSubmit}
							/>
						)}
					</Show>
				)}
			</Show>
			{props.pastReported.length > 0 ? (
				<div class={styles.pastRow}>
					<For each={props.pastReported} keyed={false}>
						{(weaponId) => (
							<WeaponImage weaponSplId={weaponId()} variant="badge" size={24} />
						)}
					</For>
					<SendouButton
						variant="minimal"
						size="small"
						isDisabled={props.isSubmitting}
						onClick={() => props.onUndo()}
					>
						{t("q:match.weapon.undoWeapon")}
					</SendouButton>
				</div>
			) : null}
			{unreportedCount() > 0 ? (
				<div class={styles.unreportedRow}>
					<Repeat count={unreportedCount()}>
						{() => (
							<Image path={abilityImageUrl("UNKNOWN")} alt="?" size={24} />
						)}
					</Repeat>
				</div>
			) : null}
		</SecondaryAction>
	);
}

/** Keyed by map so the selection stays put while submitting and resets once the report lands. */
function WeaponInput(props: {
	map: WeaponReporterMap;
	quickSelectWeaponIds?: MainWeaponId[];
	weaponPoolIds?: MainWeaponId[];
	isSubmitting?: boolean;
	onSubmit: (weaponSplId: MainWeaponId) => void;
}) {
	const { t } = useTranslation(["q", "common"]);
	const [selectedWeapon, setSelectedWeapon] = createSignal<MainWeaponId | null>(
		null,
	);

	return (
		<div class={styles.mapRow}>
			<MapInfo map={props.map} />
			<div class={styles.inputRow}>
				<div class={styles.weaponSelectContainer}>
					<WeaponSelect
						label={`${t("q:match.weapon.yourWeapon")} #${props.map.mapIndex + 1}`}
						value={selectedWeapon()}
						onChange={(weaponId) => setSelectedWeapon(weaponId)}
						quickSelectWeaponsIds={props.quickSelectWeaponIds}
					/>
				</div>
				<SendouButton
					variant="primary"
					isDisabled={selectedWeapon() === null || props.isSubmitting}
					onClick={() => {
						const weaponId = selectedWeapon();
						if (weaponId === null) return;
						props.onSubmit(weaponId);
					}}
					testId="submit-weapon-button"
				>
					{t("common:actions.submit")}
				</SendouButton>
			</div>
			<Show
				when={
					props.weaponPoolIds && props.weaponPoolIds.length > 0
						? props.weaponPoolIds
						: undefined
				}
			>
				{(weaponPoolIds) => (
					<WeaponPoolBanner
						weaponIds={weaponPoolIds()}
						onWeaponPress={(weaponId) => setSelectedWeapon(weaponId)}
						class={styles.weaponPool}
						mini
					/>
				)}
			</Show>
		</div>
	);
}

function MapInfo(props: { map: WeaponReporterMap }) {
	return (
		<div class={styles.mapInfo}>
			<StageImage
				stageId={props.map.stageId}
				width={100}
				class={styles.stageImage}
			/>
		</div>
	);
}
