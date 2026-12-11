// twin-of: WeaponPool.tsx@0f862d30a690
import { For, Show } from "solid-js";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { abilityImageUrl } from "~/utils/urls";
import { SendouPopover } from "../elements/Popover";
import { WithTriggerProps } from "../elements/Trigger";
import { Image, WeaponImage } from "../Image";
import styles from "./WeaponPool.module.css";

export type WeaponPoolWeapon =
	| MainWeaponId
	| {
			weaponSplId: MainWeaponId;
			/** renders faded, e.g. an ingested weapon not yet linked to its user */
			unverified?: boolean;
	  }
	| null;

export function WeaponPool(props: {
	weapons: WeaponPoolWeapon[];
	size?: number;
}) {
	const { t } = useTranslation(["weapons"]);

	const size = () => props.size ?? 32;
	const entries = () =>
		props.weapons.map((weapon) =>
			typeof weapon === "number" ? { weaponSplId: weapon } : weapon,
		);

	return (
		<SendouPopover
			trigger={
				<WithTriggerProps>
					{(trigger) => (
						<button type="button" class={styles.weaponRow} {...trigger}>
							<For each={entries()} keyed={false}>
								{(weapon) => (
									<Show
										when={weapon()}
										fallback={
											<Image
												class={styles.unknownWeapon}
												path={abilityImageUrl("UNKNOWN")}
												alt="?"
												size={size()}
											/>
										}
									>
										{(knownWeapon) => (
											<WeaponImage
												weaponSplId={knownWeapon().weaponSplId}
												variant="badge"
												size={size()}
												class={
													knownWeapon().unverified
														? styles.unverifiedWeapon
														: ""
												}
											/>
										)}
									</Show>
								)}
							</For>
						</button>
					)}
				</WithTriggerProps>
			}
		>
			<div class={styles.weaponPopover}>
				<For each={entries()} keyed={false}>
					{(weapon) => (
						<Show when={weapon()}>
							{(knownWeapon) => (
								<div class={styles.weaponPopoverRow}>
									<WeaponImage
										weaponSplId={knownWeapon().weaponSplId}
										variant="badge"
										size={32}
									/>
									<span>{t(`weapons:MAIN_${knownWeapon().weaponSplId}`)}</span>
								</div>
							)}
						</Show>
					)}
				</For>
			</div>
		</SendouPopover>
	);
}
