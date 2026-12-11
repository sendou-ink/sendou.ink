// twin-of: VodListing.tsx@f740407b258c
import type { JSX } from "@solidjs/web";
import { For } from "solid-js";
import { WeaponImage } from "~/components/Image";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { vodVideoPage, youtubeThumbnailUrl } from "~/utils/urls";
import type { ListVod } from "../vods-types";
import styles from "./VodListing.module.css";
import { PovUser } from "./VodPov";

export function VodListing(props: { vod: ListVod; showUser?: boolean }) {
	const { t } = useTranslation(["vods"]);

	return (
		<div class={styles.listing}>
			<a href={vodVideoPage(props.vod.id)} class="stack sm">
				<img
					class={styles.thumbnail}
					alt=""
					src={youtubeThumbnailUrl(props.vod.youtubeId, "hqdefault")}
				/>
				<h2 class="text-sm text-main-forced">{props.vod.title}</h2>
			</a>
			<div class={styles.info}>
				{props.vod.type === "CAST" || !(props.showUser ?? true) ? (
					<div class={styles.castText}>{t(`vods:type.${props.vod.type}`)}</div>
				) : (
					<PovUser pov={props.vod.pov} />
				)}
				<WeaponsPeek weapons={props.vod.weapons} />
			</div>
		</div>
	);
}

const MAX_WEAPONS_TO_SHOW = 4;
function WeaponsPeek(props: { weapons: ListVod["weapons"] }) {
	const limitedWeapons = () =>
		props.weapons.length <= MAX_WEAPONS_TO_SHOW
			? props.weapons
			: props.weapons.slice(0, MAX_WEAPONS_TO_SHOW - 1);

	const amountOfWeaponsNotShown = () =>
		props.weapons.length - limitedWeapons().length;

	return (
		<div class="stack horizontal xs">
			<For each={limitedWeapons()}>
				{(weapon) => (
					<WeaponImage variant="build" weaponSplId={weapon} width={38} />
				)}
			</For>
			{amountOfWeaponsNotShown() > 0 ? (
				<div class={styles.weaponsNotShown}>+{amountOfWeaponsNotShown()}</div>
			) : null}
		</div>
	);
}

export function VodListingList(props: { children: JSX.Element }) {
	return <div class={styles.list}>{props.children}</div>;
}
