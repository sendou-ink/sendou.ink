// twin-of: WeaponPicker.tsx@b93da1a2e68d
import { createMemo, createSignal, For } from "solid-js";
import { OutlinedImage, WeaponImage } from "~/components/Image";
import { SearchIcon } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { filterWeapon } from "~/modules/in-game-lists/utils";
import { weaponCategories } from "~/modules/in-game-lists/weapon-ids";
import { weaponCategoryUrl } from "~/utils/urls";
import type { Point } from "../core/PlanDocument";
import styles from "./WeaponPicker.module.css";

/** How far the pointer moves on a weapon, in pixels, before it counts as dragging it out instead of a click. */
const DRAG_START_DISTANCE = 5;
const LEFT_MOUSE_BUTTON = 0;

/**
 * A search field, focused when opened, above every weapon grouped by category. Enter picks the
 * first match. Weapons can also be dragged out, e.g. straight onto the map.
 */
export function WeaponPicker(props: {
	currentWeaponId?: MainWeaponId;
	onPick: (weaponId: MainWeaponId) => void;
	/** The pointer pressed on a weapon moved far enough to drag it out, `clientPoint` being where it is now. */
	onWeaponDragStart: (weaponId: MainWeaponId, clientPoint: Point) => void;
}) {
	const { t } = useTranslation(["common", "weapons"]);
	const [search, setSearch] = createSignal("");

	const categories = createMemo(() =>
		weaponCategories
			.map((category) => ({
				name: category.name,
				weaponIds: (category.weaponIds as readonly MainWeaponId[]).filter(
					(weaponId) =>
						filterWeapon({
							weapon: { type: "MAIN", id: weaponId },
							weaponName: t(`weapons:MAIN_${weaponId}`),
							searchTerm: search().trim(),
						}),
				),
			}))
			.filter((category) => category.weaponIds.length > 0),
	);

	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Enter") return;

		event.preventDefault();
		const firstMatch = categories()[0]?.weaponIds[0];
		if (firstMatch !== undefined) props.onPick(firstMatch);
	};

	return (
		<div class={styles.picker}>
			<label class={styles.search}>
				<SearchIcon class={styles.searchIcon} />
				<input
					type="search"
					value={search()}
					defaultValue={search()}
					onInput={(event) => setSearch(event.currentTarget.value)}
					onKeyDown={onKeyDown}
					placeholder={t("common:forms.weaponSearch.search.placeholder")}
					aria-label={t("common:forms.weaponSearch.search.placeholder")}
					data-autofocus="true"
					data-testid="plan-weapon-search"
				/>
			</label>
			{categories().length === 0 ? (
				<p class={styles.noResults}>{t("common:noResults")}</p>
			) : null}
			<div class={styles.categories}>
				<For each={categories()} keyed={(category) => category.name}>
					{(category) => (
						<div class={styles.category}>
							<OutlinedImage
								path={weaponCategoryUrl(category().name)}
								alt={t(`common:weapon.category.${category().name}`)}
								title={t(`common:weapon.category.${category().name}`)}
								size={28}
							/>
							<div class={styles.weapons}>
								<For each={category().weaponIds}>
									{(weaponId) => (
										<button
											type="button"
											class={styles.weapon}
											aria-pressed={
												weaponId === props.currentWeaponId ? "true" : "false"
											}
											onClick={() => props.onPick(weaponId)}
											// the pointer drag of trackDragStart, never the browser's own
											onDragStart={(event) => event.preventDefault()}
											onPointerDown={(event) =>
												trackDragStart(event, (clientPoint) =>
													props.onWeaponDragStart(weaponId, clientPoint),
												)
											}
											data-testid={`plan-weapon-${weaponId}`}
										>
											<WeaponImage
												weaponSplId={weaponId}
												variant="badge"
												size={36}
												// the same image as the dragged and placed token, which load it in CORS mode
												crossOrigin="anonymous"
											/>
										</button>
									)}
								</For>
							</div>
						</div>
					)}
				</For>
			</div>
		</div>
	);
}

/** Calls `onDragStart` once the pressed pointer moves {@link DRAG_START_DISTANCE}, a release before that being a click. */
function trackDragStart(
	event: PointerEvent,
	onDragStart: (clientPoint: Point) => void,
) {
	if (event.button !== LEFT_MOUSE_BUTTON || event.pointerType === "touch") {
		return;
	}
	// no text selection while dragging
	event.preventDefault();

	const start: Point = [event.clientX, event.clientY];
	const onMove = (moveEvent: PointerEvent) => {
		const distance = Math.hypot(
			moveEvent.clientX - start[0],
			moveEvent.clientY - start[1],
		);
		if (distance < DRAG_START_DISTANCE) return;

		stop();
		onDragStart([moveEvent.clientX, moveEvent.clientY]);
	};
	const stop = () => {
		window.removeEventListener("pointermove", onMove);
		window.removeEventListener("pointerup", stop);
		window.removeEventListener("pointercancel", stop);
	};

	window.addEventListener("pointermove", onMove);
	window.addEventListener("pointerup", stop);
	window.addEventListener("pointercancel", stop);
}
