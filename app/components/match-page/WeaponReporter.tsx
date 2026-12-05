import { Crosshair } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useUser } from "~/features/auth/core/user";
import { weaponReportDefaultOpenSchema } from "~/features/settings/settings-schemas";
import { useActionSubmit } from "~/hooks/useActionSubmit";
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

export function WeaponReporter({
	maps,
	pastReported,
	nextMapIndex,
	quickSelectWeaponIds,
	weaponPoolIds,
	onSubmit,
	onUndo,
	isSubmitting,
	standalone,
}: WeaponReporterProps) {
	const { t } = useTranslation(["q", "game-misc", "common"]);
	const user = useUser();
	const persistDefaultOpen = useActionSubmit(weaponReportDefaultOpenSchema, {
		action: SETTINGS_PAGE,
		encType: "application/json",
	});
	const [isOpen, setIsOpen] = useState(
		() => user?.preferences.weaponReportDefaultOpen ?? false,
	);

	const inputTargetMap = maps.find((map) => map.mapIndex === nextMapIndex);
	const unreportedCount = inputTargetMap
		? maps.length - pastReported.length - 1
		: maps.length - pastReported.length;
	const allReported =
		pastReported.length > 0 && !inputTargetMap && unreportedCount === 0;

	const handleToggle = (newOpen: boolean) => {
		setIsOpen(newOpen);
		persistDefaultOpen.submit("UPDATE_WEAPON_REPORT_DEFAULT_OPEN", {
			newValue: newOpen,
		});
	};

	return (
		<SecondaryAction
			isOpen={isOpen}
			onOpenChange={handleToggle}
			collapsedLabel={t("q:match.actions.reportWeapons")}
			collapsedIcon={<Crosshair size={16} />}
			standalone={standalone}
			alwaysOpen={allReported}
		>
			{inputTargetMap ? (
				<WeaponInput
					key={nextMapIndex}
					map={inputTargetMap}
					quickSelectWeaponIds={quickSelectWeaponIds}
					weaponPoolIds={weaponPoolIds}
					isSubmitting={isSubmitting}
					onSubmit={onSubmit}
				/>
			) : null}
			{pastReported.length > 0 ? (
				<div className={styles.pastRow}>
					{pastReported.map((weaponId, i) => (
						<WeaponImage
							key={i}
							weaponSplId={weaponId}
							variant="badge"
							size={24}
						/>
					))}
					<SendouButton
						variant="minimal"
						size="small"
						isDisabled={isSubmitting}
						onClick={onUndo}
					>
						{t("q:match.weapon.undoWeapon")}
					</SendouButton>
				</div>
			) : null}
			{unreportedCount > 0 ? (
				<div className={styles.unreportedRow}>
					{Array.from({ length: unreportedCount }, (_, i) => (
						<Image
							key={i}
							path={abilityImageUrl("UNKNOWN")}
							alt="?"
							size={24}
						/>
					))}
				</div>
			) : null}
		</SecondaryAction>
	);
}

/** Keyed by map so the selection stays put while submitting and resets once the report lands. */
function WeaponInput({
	map,
	quickSelectWeaponIds,
	weaponPoolIds,
	isSubmitting,
	onSubmit,
}: {
	map: WeaponReporterMap;
	quickSelectWeaponIds?: MainWeaponId[];
	weaponPoolIds?: MainWeaponId[];
	isSubmitting?: boolean;
	onSubmit: (weaponSplId: MainWeaponId) => void;
}) {
	const { t } = useTranslation(["q", "common"]);
	const [selectedWeapon, setSelectedWeapon] = useState<MainWeaponId | null>(
		null,
	);

	return (
		<div className={styles.mapRow}>
			<MapInfo map={map} />
			<div className={styles.inputRow}>
				<div className={styles.weaponSelectContainer}>
					<WeaponSelect
						label={`${t("q:match.weapon.yourWeapon")} #${map.mapIndex + 1}`}
						value={selectedWeapon}
						onChange={setSelectedWeapon}
						quickSelectWeaponsIds={quickSelectWeaponIds}
					/>
				</div>
				<SendouButton
					variant="primary"
					isDisabled={selectedWeapon === null || isSubmitting}
					onClick={() => {
						if (selectedWeapon === null) return;
						onSubmit(selectedWeapon);
					}}
					testId="submit-weapon-button"
				>
					{t("common:actions.submit")}
				</SendouButton>
			</div>
			{weaponPoolIds && weaponPoolIds.length > 0 ? (
				<WeaponPoolBanner
					weaponIds={weaponPoolIds}
					onWeaponPress={setSelectedWeapon}
					className={styles.weaponPool}
					mini
				/>
			) : null}
		</div>
	);
}

function MapInfo({ map }: { map: WeaponReporterMap }) {
	return (
		<div className={styles.mapInfo}>
			<StageImage
				stageId={map.stageId}
				width={100}
				className={styles.stageImage}
			/>
		</div>
	);
}
