// twin-of: GearSelect.tsx@78ba0824eb7b
import { createMemo, For, omit } from "solid-js";
import {
	allGroups,
	createOpenedOnce,
	onlySelectedGroup,
} from "~/components/elements/lazy-options";
import {
	type SelectFieldAriaProps,
	SendouSelect,
	SendouSelectItem,
	SendouSelectItemSection,
} from "~/components/elements/Select";
import { Image } from "~/components/Image";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { brandIds } from "~/modules/in-game-lists/brand-ids";
import {
	clothesGearBrandGrouped,
	headGearBrandGrouped,
	shoesGearBrandGrouped,
} from "~/modules/in-game-lists/gear-ids";
import type { GearType } from "~/modules/in-game-lists/types";
import { brandImageUrl, gearImageUrl } from "~/utils/urls";

import styles from "./GearSelect.module.css";

interface GearSelectProps<Clearable extends boolean | undefined = undefined>
	extends SelectFieldAriaProps {
	/** Id of the trigger button, for an outside `<label for>`. */
	id?: string;
	label?: string;
	value?: number | (Clearable extends true ? null : never);
	initialValue?: number;
	onChange?: (
		weaponId: number | (Clearable extends true ? null : never),
	) => void;
	clearable?: Clearable;
	type: GearType;
}

type GearBrandItem = {
	brandId: (typeof brandIds)[number];
	key: string;
	idx: number;
	items: Array<{ id: number; name: string }>;
};

/**
 * A searchable select of one gear type's pieces, grouped by brand. The options are created when the
 * select first opens: until then only the selected one is, which is all a closed select shows.
 */
export function GearSelect<Clearable extends boolean | undefined = undefined>(
	props: GearSelectProps<Clearable>,
) {
	const { t } = useTranslation(["common", "game-misc"]);
	const triggerProps = omit(
		props as GearSelectProps<Clearable>,
		"label",
		"value",
		"initialValue",
		"onChange",
		"clearable",
		"type",
	);
	const openedOnce = createOpenedOnce();
	const [uncontrolledKey, setUncontrolledKey] = createSeededSignal(
		() => props.initialValue ?? null,
	);
	const selectedKey = () =>
		props.value !== undefined ? props.value : uncontrolledKey();
	const allItems = useGearItems(() => props.type);
	const shown = createMemo(() => {
		if (openedOnce.hasOpened()) return allGroups(allItems());

		const key = selectedKey();
		// a closed select with nothing selected never needs the names
		if (key === null) return allGroups<GearBrandItem>([]);
		return onlySelectedGroup(allItems(), (item) => item.id === key);
	});

	return (
		<SendouSelect
			aria-label={
				!props.label && !props["aria-labelledby"]
					? t("common:forms.gearSearch.placeholder")
					: undefined
			}
			{...triggerProps}
			items={shown().groups}
			label={props.label}
			placeholder={t("common:forms.gearSearch.placeholder")}
			search={{
				placeholder: t("common:forms.gearSearch.search.placeholder"),
			}}
			selectedKey={props.value}
			defaultSelectedKey={props.initialValue}
			onSelectionChange={(selected) => {
				setUncontrolledKey(selected as number | null);
				props.onChange?.(selected as never);
			}}
			onOpenChange={openedOnce.onOpenChange}
			clearable={props.clearable}
			data-testid={`${props.type}-gear-select`}
		>
			{(brand: GearBrandItem) => (
				<SendouSelectItemSection
					class={brand.idx === 0 ? "pt-0-5" : undefined}
					heading={t(`game-misc:BRAND_${brand.brandId}` as never)}
					headingImg={
						<Image path={brandImageUrl(brand.brandId)} size={28} alt="" />
					}
				>
					<For each={shown().itemsOf(brand)} keyed={(gear) => gear.id}>
						{(gear) => (
							<SendouSelectItem id={gear().id} textValue={gear().name}>
								<div class={styles.item}>
									<Image
										path={gearImageUrl(props.type, gear().id)}
										size={24}
										alt=""
										class={styles.weaponImg}
									/>
									<span
										class={`${styles.weaponLabel} truncate`}
										data-testid={`gear-select-option-${gear().name}`}
									>
										{gear().name}
									</span>
								</div>
							</SendouSelectItem>
						)}
					</For>
				</SendouSelectItemSection>
			)}
		</SendouSelect>
	);
}

function useGearItems(type: () => GearType) {
	const { t } = useTranslation(["gear", "game-misc"]);

	// lazy: a closed select with nothing selected never needs the names
	return createMemo(
		(): GearBrandItem[] => {
			const translationPrefix =
				type() === "HEAD" ? "H" : type() === "CLOTHES" ? "C" : "S";

			const groupedGear =
				type() === "HEAD"
					? headGearBrandGrouped
					: type() === "CLOTHES"
						? clothesGearBrandGrouped
						: shoesGearBrandGrouped;

			return brandIds.map((brandId, idx) => {
				const brandGear =
					(groupedGear as Record<string, readonly number[] | undefined>)[
						brandId
					] ?? [];

				return {
					brandId,
					key: brandId,
					idx,
					items: brandGear.map((gearId) => ({
						id: gearId,
						name: t(`${translationPrefix}_${gearId}` as never),
					})),
				};
			});
		},
		{ lazy: true },
	);
}
