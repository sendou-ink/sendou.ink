// twin-of: WeaponPoolFormField.tsx@6ddec211ca14
import type { JSX } from "@solidjs/web";
import { createMemo, createUniqueId, For } from "solid-js";
import { createDndAccessibility } from "~/components/DragAndDrop";
import { SendouButton } from "~/components/elements/Button";
import { WeaponImage } from "~/components/Image";
import { Star, Trash } from "~/components/icons/lucide";
import { createSortable } from "~/components/sortable";
import { WeaponSelect } from "~/components/WeaponSelect";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { weaponIdToArrayWithAlts } from "~/modules/in-game-lists/weapon-ids";
import type { FormFieldProps } from "../types";
import { ariaAttributes, labelId } from "../utils";
import { FormFieldWrapper } from "./FormFieldWrapper";

import styles from "./WeaponPoolFormField.module.css";

export type WeaponPoolItem = {
	id: MainWeaponId;
	isFavorite: boolean;
};

type WeaponPoolFormFieldProps = FormFieldProps<"weapon-pool"> & {
	value: WeaponPoolItem[];
	onChange: (value: WeaponPoolItem[]) => void;
	disabled?: boolean;
};

export function WeaponPoolFormField(props: WeaponPoolFormFieldProps) {
	const { t } = useTranslation(["forms"]);
	const id = createUniqueId();
	// dnd-kit takes the `DndContext`'s id as its instructions' id
	const dndAccessibility = createDndAccessibility({ id });
	const isFull = () => props.value.length >= props.maxCount;
	const isSortable = () => !props.disableSorting && !props.disabled;

	const disabledWeaponIds = createMemo(() =>
		props.disableAltSkinDuplicates
			? props.value.flatMap((weapon) => weaponIdToArrayWithAlts(weapon.id))
			: props.value.map((weapon) => weapon.id),
	);

	const handleSelect = (weaponId: MainWeaponId) => {
		const value = props.value;
		const newWeapon = {
			id: weaponId,
			isFavorite: false,
		};

		const inGameOrderIndex = props.insertInGameOrder
			? value.findIndex((weapon) => weapon.id > weaponId)
			: -1;
		const newValue =
			inGameOrderIndex === -1
				? [...value, newWeapon]
				: value.toSpliced(inGameOrderIndex, 0, newWeapon);

		if (props.disableSorting) {
			newValue.sort((a, b) => a.id - b.id);
		}

		props.onChange(newValue);
		props.onBlur(newValue);
	};

	const handleToggleFavorite = (weaponId: MainWeaponId) => {
		props.onChange(
			props.value.map((weapon) =>
				weapon.id === weaponId
					? { ...weapon, isFavorite: !weapon.isFavorite }
					: weapon,
			),
		);
	};

	const handleRemove = (weaponId: MainWeaponId) => {
		const newValue = props.value.filter((weapon) => weapon.id !== weaponId);
		props.onChange(newValue);
		props.onBlur(newValue);
	};

	const sortable = createSortable({
		ids: () => props.value.map((weapon) => weapon.id),
		onChange: (newOrder) => {
			const weaponsById = new Map(
				props.value.map((weapon) => [weapon.id, weapon]),
			);
			props.onChange(
				newOrder.map((weaponId) => weaponsById.get(weaponId as MainWeaponId)!),
			);
		},
	});

	const labelledBy = () => (props.label ? labelId(id) : undefined);
	const placeholder = () =>
		isFull() ? t("forms:placeholders.weaponPoolFull") : undefined;

	return (
		<FormFieldWrapper
			id={id}
			name={props.name}
			label={props.label}
			error={props.error}
			bottomText={props.bottomText}
		>
			<WeaponSelect
				id={id}
				aria-labelledby={labelledBy()}
				{...ariaAttributes({
					name: props.name,
					error: props.error,
					bottomText: props.bottomText,
				})}
				// always empty: picking a weapon adds it to the list below
				value={null}
				onChange={(weaponId) => {
					if (weaponId !== null) {
						handleSelect(weaponId);
					}
				}}
				disabledWeaponIds={disabledWeaponIds()}
				clearable
				isDisabled={isFull() || props.disabled}
				placeholder={placeholder()}
			/>

			{props.value.length > 0 ? (
				<ul ref={sortable.listRef} class={styles.list}>
					<For each={props.value} keyed={(weapon) => weapon.id}>
						{(weapon, index) => (
							<li
								ref={(element) => sortable.itemRef(element, weapon().id)}
								style={isSortable() ? sortable.itemStyle(index()) : undefined}
								class={[
									styles.item,
									{
										[styles.isDragging]:
											isSortable() && sortable.isDragging(weapon().id),
									},
								]}
							>
								{isSortable() ? (
									<button
										type="button"
										class={styles.dragHandle}
										aria-label="Drag to reorder"
										// biome-ignore lint/a11y/noRedundantRoles: dnd-kit's handle attributes, kept as the React build renders them
										role="button"
										tabindex={0}
										aria-disabled="false"
										aria-pressed={
											sortable.isDragging(weapon().id) ? "true" : undefined
										}
										aria-roledescription="sortable"
										aria-describedby={dndAccessibility.describedById}
										onPointerDown={(event) =>
											sortable.startPointerDrag(event, weapon().id)
										}
										onKeyDown={(event) =>
											sortable.handleKeyDown(event, weapon().id)
										}
										onBlur={() => sortable.handleBlur()}
									>
										☰
									</button>
								) : null}
								<WeaponImage
									weaponSplId={weapon().id}
									variant={
										!props.disableFavorites && weapon().isFavorite
											? "badge-5-star"
											: "badge"
									}
									size={32}
									class={styles.weaponImage}
								/>
								<WeaponName weaponId={weapon().id} />
								<div class={styles.actions}>
									{!props.disableFavorites ? (
										<SendouButton
											variant="minimal"
											size="small"
											icon={
												weapon().isFavorite ? (
													<Star
														class={styles.starIconFilled}
														fill="currentColor"
													/>
												) : (
													<Star class={styles.starIconOutlined} />
												)
											}
											aria-label="Toggle favorite"
											onClick={() => handleToggleFavorite(weapon().id)}
											isDisabled={props.disabled}
										/>
									) : null}
									<SendouButton
										variant="minimal-destructive"
										size="small"
										icon={<Trash />}
										aria-label="Delete"
										onClick={() => handleRemove(weapon().id)}
										isDisabled={props.disabled}
									/>
								</div>
							</li>
						)}
					</For>
				</ul>
			) : null}
			{isSortable() && props.value.length > 0 ? (
				<dndAccessibility.Markup />
			) : null}
		</FormFieldWrapper>
	);
}

function WeaponName(props: { weaponId: MainWeaponId }): JSX.Element {
	const { t } = useTranslation(["weapons"]);

	return (
		<span class={[styles.weaponName, "truncate"]}>
			{t(`weapons:MAIN_${props.weaponId}`)}
		</span>
	);
}
