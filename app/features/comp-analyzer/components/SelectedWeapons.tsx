import { nanoid } from "nanoid";
import { createSignal, For, Repeat } from "solid-js";
import {
	OutlinedImage,
	SpecialWeaponImage,
	SubWeaponImage,
	WeaponImage,
} from "~/components/Image";
import { createSortable } from "~/components/sortable";
import { mainWeaponParams } from "~/features/build-analyzer/core/utils";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { abilityImageUrl } from "~/utils/urls";
import { MAX_WEAPONS } from "../comp-analyzer-constants";
import styles from "./SelectedWeapons.module.css";

interface SelectedWeaponsProps {
	selectedWeaponIds: MainWeaponId[];
	onRemove: (index: number) => void;
	onReorder: (newIds: MainWeaponId[]) => void;
}

export function SelectedWeapons(props: SelectedWeaponsProps) {
	const { t } = useTranslation(["weapons", "analyzer"]);
	const [rows, setRows] = createSignal<WeaponRow[]>((previousRows) =>
		reconcileRows(previousRows ?? [], props.selectedWeaponIds),
	);
	const sortable = createSortable({
		ids: () => rows().map((row) => row.id),
		onReorder: (newOrder) => {
			const newRows = newOrder.map(
				(id) => rows().find((row) => row.id === id)!,
			);
			setRows(newRows);
			props.onReorder(newRows.map((row) => row.weaponId));
		},
	});

	const emptySlotCount = () => MAX_WEAPONS - props.selectedWeaponIds.length;
	const showDragHandle = () => props.selectedWeaponIds.length > 1;

	return (
		<div class={styles.selectedWeapons} data-testid="selected-weapons">
			<For each={rows()} keyed={(row) => row.id}>
				{(row, index) => (
					<SortableWeaponRow
						rowId={row().id}
						weaponId={row().weaponId}
						index={index()}
						onRemove={props.onRemove}
						showDragHandle={showDragHandle()}
						sortable={sortable}
					/>
				)}
			</For>
			<sortable.Accessibility />
			<Repeat count={Math.max(emptySlotCount(), 0)}>
				{(i) => (
					<div
						class={[styles.selectedWeaponRow, styles.emptyRow]}
						data-testid="empty-weapon-slot"
					>
						<OutlinedImage path={abilityImageUrl("UNKNOWN")} alt="" size={40} />
						{i === 0 ? (
							<span class={styles.weaponNameEmpty}>
								{t("analyzer:comp.pickWeapon")}
							</span>
						) : null}
					</div>
				)}
			</Repeat>
		</div>
	);
}

interface WeaponRow {
	/** Identity of the slot rather than of the weapon, so rows of the same weapon stay apart while dragging */
	id: string;
	weaponId: MainWeaponId;
}

/** Returns the same rows when they already match, so a reorder of identical weapons is not undone */
function reconcileRows(
	rows: WeaponRow[],
	weaponIds: MainWeaponId[],
): WeaponRow[] {
	const alreadyMatching =
		rows.length === weaponIds.length &&
		rows.every((row, index) => row.weaponId === weaponIds[index]);
	if (alreadyMatching) return rows;

	const unclaimed = [...rows];

	return weaponIds.map((weaponId) => {
		const matchIndex = unclaimed.findIndex((row) => row.weaponId === weaponId);
		if (matchIndex === -1) {
			return { id: nanoid(), weaponId };
		}

		return unclaimed.splice(matchIndex, 1)[0];
	});
}

interface SortableWeaponRowProps {
	rowId: string;
	weaponId: MainWeaponId;
	index: number;
	onRemove: (index: number) => void;
	showDragHandle: boolean;
	sortable: ReturnType<typeof createSortable<string>>;
}

function SortableWeaponRow(props: SortableWeaponRowProps) {
	const { t } = useTranslation(["weapons", "analyzer"]);
	const params = () => mainWeaponParams(props.weaponId);

	return (
		<div
			ref={(element) => props.sortable.itemRef(element, props.rowId)}
			style={props.sortable.itemStyle(props.rowId)}
			class={[
				styles.selectedWeaponRow,
				{ [styles.isDragging]: props.sortable.isDragging(props.rowId) },
			]}
			data-testid={`selected-weapon-${props.index}`}
			{...props.sortable.attributes(props.rowId)}
		>
			<WeaponImage weaponSplId={props.weaponId} variant="build" size={40} />
			<span class={[styles.weaponName, "truncate"]}>
				{t(`weapons:MAIN_${props.weaponId}`)}
			</span>
			<SubWeaponImage subWeaponId={params().subWeaponId} size={24} />
			<SpecialWeaponImage
				specialWeaponId={params().specialWeaponId}
				size={24}
			/>
			<div class={styles.rowActions}>
				{props.showDragHandle ? (
					<button
						type="button"
						class={styles.dragHandle}
						aria-label={t("analyzer:comp.reorderWeapon")}
						{...props.sortable.handleProps(props.rowId)}
					>
						☰
					</button>
				) : null}
				<button
					type="button"
					class={styles.removeButton}
					onClick={() => props.onRemove(props.index)}
					aria-label={t("analyzer:comp.removeWeapon")}
					data-testid={`remove-weapon-${props.index}`}
				>
					&times;
				</button>
			</div>
		</div>
	);
}
