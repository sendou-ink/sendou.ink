import { createMemo } from "solid-js";
import { Ability } from "~/components/Ability";
import {
	ModeImage,
	OutlinedImage,
	SpecialWeaponImage,
	StageImage,
	SubWeaponImage,
	WeaponImage,
} from "~/components/Image";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import { modeImageUrl } from "~/utils/urls";
import type { TierListItem } from "../tier-list-maker-schemas";
import styles from "./TierListItemImage.module.css";

interface TierListItemImageProps {
	item: TierListItem;
}

export function TierListItemImage(props: TierListItemImageProps) {
	// the pool makes new item objects on every placement
	const item = createMemo(() => props.item, {
		equals: (a, b) => a.type === b.type && a.id === b.id,
	});

	return <div class={styles.imageWrapper}>{itemImage(item())}</div>;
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
			return <OutlinedModeImage mode={item.id} />;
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

function OutlinedModeImage(props: { mode: ModeShort }) {
	const { t } = useTranslation(["game-misc"]);

	return (
		<OutlinedImage
			path={modeImageUrl(props.mode)}
			alt={t(`game-misc:MODE_LONG_${props.mode}`)}
			title={t(`game-misc:MODE_LONG_${props.mode}`)}
			size={48}
		/>
	);
}
