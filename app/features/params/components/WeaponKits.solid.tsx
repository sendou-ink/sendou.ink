// twin-of: WeaponKits.tsx@725b74071ca5
import { For } from "solid-js";
import {
	SpecialWeaponImage,
	SubWeaponImage,
	WeaponImage,
} from "~/components/Image";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { weaponSlug } from "~/utils/english-weapon-names";
import { weaponParamsPage } from "~/utils/urls";
import type { WeaponKitInfo } from "../weapon-params-types";
import styles from "./WeaponKits.module.css";

export function WeaponKits(props: { kits: WeaponKitInfo[] }) {
	const { t } = useTranslation(["weapons"]);

	return (
		<ul class={styles.kits}>
			<For each={props.kits} keyed={(kit) => kit.weaponId}>
				{(kit) => (
					<li class={styles.kit}>
						<WeaponImage
							weaponSplId={kit().weaponId}
							variant="badge"
							size={28}
						/>
						<span class={styles.kitName}>
							{t(`weapons:MAIN_${kit().weaponId}`)}
						</span>
						<span class={styles.kitGear}>
							<a
								href={weaponParamsPage(
									weaponSlug({ type: "SUB", id: kit().subWeaponId }),
								)}
								class={styles.gearLink}
							>
								<SubWeaponImage subWeaponId={kit().subWeaponId} size={22} />
							</a>
							<a
								href={weaponParamsPage(
									weaponSlug({ type: "SPECIAL", id: kit().specialWeaponId }),
								)}
								class={styles.gearLink}
							>
								<SpecialWeaponImage
									specialWeaponId={kit().specialWeaponId}
									size={22}
								/>
							</a>
						</span>
					</li>
				)}
			</For>
		</ul>
	);
}
