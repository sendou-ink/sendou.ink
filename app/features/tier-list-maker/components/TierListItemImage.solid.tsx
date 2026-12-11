// twin-of: TierListItemImage.tsx@86f352e3036e
import { Ability } from "~/components/Ability";
import {
	ModeImage,
	SpecialWeaponImage,
	StageImage,
	SubWeaponImage,
	WeaponImage,
} from "~/components/Image";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import type { TierListItem } from "../tier-list-maker-schemas";
import styles from "./TierListItemImage.module.css";

interface TierListItemImageProps {
	item: TierListItem;
}

export function TierListItemImage(props: TierListItemImageProps) {
	return <div class={styles.imageWrapper}>{itemImage(props.item)}</div>;
}

function itemImage(item: TierListItem) {
	switch (item.type) {
		case "main-weapon":
			return <WeaponImage weaponSplId={item.id} variant="badge" size={48} />;
		case "sub-weapon":
			return <SubWeaponImage subWeaponId={item.id} size={48} />;
		case "special-weapon":
			return <SpecialWeaponImage specialWeaponId={item.id} size={48} />;
		case "stage":
			return <StageImage stageId={item.id} width={80} class="rounded-sm" />;
		case "mode":
			return <ModeImage mode={item.id} width={48} height={48} />;
		case "ability":
			return <Ability ability={item.id} size="MAIN" />;
		case "stage-mode": {
			const [stageIdStr, mode] = item.id.split("-");
			const stageId = Number(stageIdStr) as StageId;
			return (
				<div class="relative">
					<StageImage stageId={stageId} width={80} class="rounded-sm" />
					<ModeImage
						mode={mode as ModeShort}
						width={24}
						height={24}
						class={styles.modeOverlay}
					/>
				</div>
			);
		}
	}
}
