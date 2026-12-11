// twin-of: WeaponCategories.tsx@bc4f6009bdd8
import { createMemo, For } from "solid-js";
import { SpecialWeaponImage, SubWeaponImage } from "~/components/Image";
import { mainWeaponParams } from "~/features/build-analyzer/core/utils";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type {
	MainWeaponId,
	SpecialWeaponId,
	SubWeaponId,
} from "~/modules/in-game-lists/types";
import {
	SPECIAL_CATEGORY_ORDER,
	SPECIAL_WEAPON_CATEGORIES,
	type SpecialWeaponCategory,
	SUB_CATEGORY_ORDER,
	SUB_WEAPON_CATEGORIES,
	type SubWeaponCategory,
} from "../comp-analyzer-constants";
import styles from "./WeaponCategories.module.css";

interface WeaponCategoriesProps {
	selectedWeaponIds: MainWeaponId[];
}

interface SubWeaponItem {
	subId: SubWeaponId;
	category: SubWeaponCategory;
	weaponIndex: number;
}

interface SpecialWeaponItem {
	specialId: SpecialWeaponId;
	category: SpecialWeaponCategory;
	weaponIndex: number;
}

export function WeaponCategories(props: WeaponCategoriesProps) {
	const { t } = useTranslation(["weapons", "analyzer"]);

	const items = createMemo(() => {
		const subItems: SubWeaponItem[] = [];
		const specialItems: SpecialWeaponItem[] = [];

		for (const [index, weaponId] of props.selectedWeaponIds.entries()) {
			const params = mainWeaponParams(weaponId);

			subItems.push({
				subId: params.subWeaponId,
				category: SUB_WEAPON_CATEGORIES[params.subWeaponId],
				weaponIndex: index,
			});

			specialItems.push({
				specialId: params.specialWeaponId,
				category: SPECIAL_WEAPON_CATEGORIES[params.specialWeaponId],
				weaponIndex: index,
			});
		}

		const sortedSubItems = [...subItems].sort((a, b) => {
			const aIndex = SUB_CATEGORY_ORDER.indexOf(a.category);
			const bIndex = SUB_CATEGORY_ORDER.indexOf(b.category);
			if (aIndex !== bIndex) return aIndex - bIndex;
			return a.weaponIndex - b.weaponIndex;
		});

		const sortedSpecialItems = [...specialItems].sort((a, b) => {
			const aIndex = SPECIAL_CATEGORY_ORDER.indexOf(a.category);
			const bIndex = SPECIAL_CATEGORY_ORDER.indexOf(b.category);
			if (aIndex !== bIndex) return aIndex - bIndex;
			return a.weaponIndex - b.weaponIndex;
		});

		return { sortedSubItems, sortedSpecialItems };
	});

	const isEmpty = () => props.selectedWeaponIds.length === 0;

	return (
		<div class={styles.container}>
			<div class={styles.categorySection}>
				<div class={styles.categoryLabel}>{t("analyzer:comp.subRoles")}</div>
				{isEmpty() ? (
					<EmptyPill />
				) : (
					<div class={styles.categoryPill}>
						<For
							each={items().sortedSubItems}
							keyed={(item) => `${item.weaponIndex}-${item.subId}`}
						>
							{(item, index) => (
								<div
									class={styles.categoryItem}
									data-first={String(index() === 0)}
								>
									<SubWeaponImage subWeaponId={item().subId} size={20} />
									<span class={styles.categoryName}>
										{t(`analyzer:comp.subCategory.${item().category}`)}
									</span>
								</div>
							)}
						</For>
					</div>
				)}
			</div>
			<div class={styles.categorySection}>
				<div class={styles.categoryLabel}>
					{t("analyzer:comp.specialRoles")}
				</div>
				{isEmpty() ? (
					<EmptyPill />
				) : (
					<div class={styles.categoryPill}>
						<For
							each={items().sortedSpecialItems}
							keyed={(item) => `${item.weaponIndex}-${item.specialId}`}
						>
							{(item, index) => (
								<div
									class={styles.categoryItem}
									data-first={String(index() === 0)}
								>
									<SpecialWeaponImage
										specialWeaponId={item().specialId}
										size={20}
									/>
									<span class={styles.categoryName}>
										{t(`analyzer:comp.specialCategory.${item().category}`)}
									</span>
								</div>
							)}
						</For>
					</div>
				)}
			</div>
		</div>
	);
}

function EmptyPill() {
	return (
		<div class={[styles.categoryPill, styles.categoryPillEmpty]}>
			<div class={styles.emptyPillSizer} aria-hidden="true">
				<div class={styles.emptyPillSizerIcon} />
				<span class={styles.categoryName}>&nbsp;</span>
			</div>
			<span class={styles.emptyPillText} aria-hidden="true">
				—
			</span>
		</div>
	);
}
