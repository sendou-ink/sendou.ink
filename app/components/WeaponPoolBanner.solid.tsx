// twin-of: WeaponPoolBanner.tsx@c4cf3909f6e0
import { For, Show } from "solid-js";
import { CircleBackdrop } from "~/components/CircleBackdrop";
import { WeaponImage } from "~/components/Image";
import { Star } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import styles from "./WeaponPoolBanner.module.css";

type WeaponPoolBannerTarget =
	| {
			weaponHref: (weaponId: MainWeaponId) => string;
			/** No equivalent in the Solid router, accepted so call sites stay as they are. */
			defaultShouldRevalidate?: boolean;
			preventScrollReset?: boolean;
			onWeaponPress?: never;
	  }
	| {
			onWeaponPress: (weaponId: MainWeaponId) => void;
			weaponHref?: never;
			defaultShouldRevalidate?: never;
			preventScrollReset?: never;
	  };

/** Highlighted row of quick links (or quick picks) to the weapons of the user's match profile weapon pool. */
export function WeaponPoolBanner(
	props: {
		weaponIds: MainWeaponId[];
		/** Only the star icon instead of the full header. */
		mini?: boolean;
		class?: string;
	} & WeaponPoolBannerTarget,
) {
	const { t } = useTranslation(["common"]);

	return (
		<section
			class={[
				styles.weaponPoolBanner,
				props.class,
				{ [styles.mini]: props.mini },
			]}
		>
			{props.mini ? (
				<Star
					class={styles.icon}
					role="img"
					aria-label={t("common:yourWeapons")}
				/>
			) : (
				<h2 class={styles.header}>
					<Star class={styles.icon} aria-hidden="true" />
					{t("common:yourWeapons")}
				</h2>
			)}
			<div class={styles.weapons}>
				<For each={props.weaponIds}>
					{(weaponId) => {
						const image = () => (
							<CircleBackdrop>
								<WeaponImage weaponSplId={weaponId} variant="badge" size={28} />
							</CircleBackdrop>
						);

						return (
							<Show
								when={props.onWeaponPress}
								fallback={
									<a
										href={props.weaponHref?.(weaponId)}
										// the Solid router's preventScrollReset
										noscroll={props.preventScrollReset ? true : undefined}
										class={styles.weapon}
									>
										{image()}
									</a>
								}
							>
								{(onWeaponPress) => (
									<button
										type="button"
										class={styles.weapon}
										onClick={() => onWeaponPress()(weaponId)}
									>
										{image()}
									</button>
								)}
							</Show>
						);
					}}
				</For>
			</div>
		</section>
	);
}
