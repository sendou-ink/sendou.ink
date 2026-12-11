// twin-of: SelectedWeapons.tsx@0f46db500341
import { nanoid } from "nanoid";
import { createSignal, For, onSettled, Repeat } from "solid-js";
import {
	announcements,
	createDndAccessibility,
	IDLE_SORTABLE_TRANSITION,
	type Point,
	SORT_TRANSITION,
	sortableAttributes,
	trackPointerDrag,
	transformToString,
} from "~/components/DragAndDrop";
import {
	OutlinedImage,
	SpecialWeaponImage,
	SubWeaponImage,
	WeaponImage,
} from "~/components/Image";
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

interface ActiveDrag {
	rowId: string;
	fromIndex: number;
	overIndex: number;
	/** Rects of the rows when the drag started, the slots they sort into. */
	rects: DOMRect[];
	deltaX: number;
	deltaY: number;
	isKeyboard: boolean;
}

export function SelectedWeapons(props: SelectedWeaponsProps) {
	const { t } = useTranslation(["weapons", "analyzer"]);
	const [rows, setRows] = createSignal<WeaponRow[]>((previousRows) =>
		reconcileRows(previousRows ?? [], props.selectedWeaponIds),
	);
	const [drag, setDrag] = createSignal<ActiveDrag | null>(null);
	const accessibility = createDndAccessibility();
	const rowElements = new Map<string, HTMLDivElement>();
	let stopPointerTracking: (() => void) | undefined;

	onSettled(() => () => stopPointerTracking?.());

	const startDrag = (rowId: string, isKeyboard: boolean) => {
		const currentRows = rows();
		const fromIndex = currentRows.findIndex((row) => row.id === rowId);
		if (fromIndex === -1) return null;

		const rects = currentRows.map(
			(row) =>
				rowElements.get(row.id)?.getBoundingClientRect() ?? new DOMRect(),
		);
		const started = {
			rowId,
			fromIndex,
			overIndex: fromIndex,
			rects,
			deltaX: 0,
			deltaY: 0,
			isKeyboard,
		};
		setDrag(started);
		accessibility.announce(announcements.dragStart(rowId));

		return started;
	};

	const moveTo = (deltaY: number, deltaX = 0) => {
		const current = drag();
		if (!current) return;

		const overIndex = closestRowIndex(current, deltaY);
		if (overIndex !== current.overIndex) {
			accessibility.announce(
				announcements.dragOver(current.rowId, rows()[overIndex].id),
			);
		}
		setDrag({ ...current, deltaX, deltaY, overIndex });
	};

	const endDrag = () => {
		const current = drag();
		setDrag(null);
		if (!current) return;

		const overId = rows()[current.overIndex]?.id ?? null;
		accessibility.announce(announcements.dragEnd(current.rowId, overId));
		if (current.overIndex === current.fromIndex) return;

		const newRows = arrayMove(rows(), current.fromIndex, current.overIndex);
		setRows(newRows);
		props.onReorder(newRows.map((row) => row.weaponId));
	};

	const cancelDrag = () => {
		const current = drag();
		setDrag(null);
		if (current) {
			accessibility.announce(announcements.dragCancel(current.rowId));
		}
	};

	const handlePointerDown = (event: PointerEvent, rowId: string) => {
		stopPointerTracking = trackPointerDrag(
			event,
			{
				onStart: () => {
					startDrag(rowId, false);
				},
				onMove: (delta: Point) => moveTo(delta.y, delta.x),
				onEnd: endDrag,
				onCancel: cancelDrag,
			},
			undefined,
		);
	};

	const handleKeyDown = (event: KeyboardEvent, rowId: string) => {
		const current = drag();

		if (!current) {
			if (event.code === "Space" || event.code === "Enter") {
				event.preventDefault();
				startDrag(rowId, true);
			}
			return;
		}

		if (event.code === "Space" || event.code === "Enter") {
			event.preventDefault();
			endDrag();
		} else if (event.code === "Escape") {
			event.preventDefault();
			cancelDrag();
		} else if (event.code === "ArrowDown" || event.code === "ArrowUp") {
			event.preventDefault();
			const overIndex = Math.min(
				Math.max(current.overIndex + (event.code === "ArrowDown" ? 1 : -1), 0),
				current.rects.length - 1,
			);
			moveTo(
				current.rects[overIndex].top - current.rects[current.fromIndex].top,
			);
		}
	};

	const rowTransform = (rowId: string, index: number): Point | null => {
		const current = drag();
		if (!current) return null;
		if (rowId === current.rowId) {
			return { x: current.deltaX, y: current.deltaY };
		}

		const { fromIndex, overIndex, rects } = current;
		if (fromIndex < overIndex && index > fromIndex && index <= overIndex) {
			return { x: 0, y: rects[index - 1].top - rects[index].top };
		}
		if (overIndex < fromIndex && index >= overIndex && index < fromIndex) {
			return { x: 0, y: rects[index + 1].top - rects[index].top };
		}

		return { x: 0, y: 0 };
	};

	const emptySlotCount = () => MAX_WEAPONS - props.selectedWeaponIds.length;
	const showDragHandle = () => props.selectedWeaponIds.length > 1;

	return (
		<div class={styles.selectedWeapons} data-testid="selected-weapons">
			<For each={rows()} keyed={(row) => row.id}>
				{(row, index) => (
					<SortableWeaponRow
						ref={(element) => rowElements.set(row().id, element)}
						rowId={row().id}
						weaponId={row().weaponId}
						index={index()}
						onRemove={props.onRemove}
						showDragHandle={showDragHandle()}
						describedById={accessibility.describedById}
						isDragging={drag()?.rowId === row().id}
						transform={rowTransform(row().id, index())}
						transition={
							!drag()
								? IDLE_SORTABLE_TRANSITION
								: drag()?.rowId !== row().id
									? SORT_TRANSITION
									: undefined
						}
						onHandlePointerDown={(event) => handlePointerDown(event, row().id)}
						onHandleKeyDown={(event) => handleKeyDown(event, row().id)}
					/>
				)}
			</For>
			<accessibility.Markup />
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
	ref: (element: HTMLDivElement) => void;
	rowId: string;
	weaponId: MainWeaponId;
	index: number;
	onRemove: (index: number) => void;
	showDragHandle: boolean;
	describedById: string;
	isDragging: boolean;
	transform: Point | null;
	transition: string | undefined;
	onHandlePointerDown: (event: PointerEvent) => void;
	onHandleKeyDown: (event: KeyboardEvent) => void;
}

function SortableWeaponRow(props: SortableWeaponRowProps) {
	const { t } = useTranslation(["weapons", "analyzer"]);
	const params = () => mainWeaponParams(props.weaponId);

	return (
		<div
			ref={props.ref}
			style={{
				transform: transformToString(props.transform),
				transition: props.transition,
			}}
			class={[
				styles.selectedWeaponRow,
				{ [styles.isDragging]: props.isDragging },
			]}
			data-testid={`selected-weapon-${props.index}`}
			{...sortableAttributes(props.describedById, () => props.isDragging)}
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
						onPointerDown={(event) => props.onHandlePointerDown(event)}
						onKeyDown={(event) => props.onHandleKeyDown(event)}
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

function closestRowIndex(drag: ActiveDrag, deltaY: number) {
	const from = drag.rects[drag.fromIndex];
	const draggedCenter = from.top + deltaY + from.height / 2;

	let closest = drag.fromIndex;
	let closestDistance = Number.POSITIVE_INFINITY;
	for (const [index, rect] of drag.rects.entries()) {
		const distance = Math.abs(rect.top + rect.height / 2 - draggedCenter);
		if (distance < closestDistance) {
			closest = index;
			closestDistance = distance;
		}
	}

	return closest;
}

function arrayMove<T>(array: T[], from: number, to: number) {
	const result = [...array];
	result.splice(to, 0, result.splice(from, 1)[0]);

	return result;
}
