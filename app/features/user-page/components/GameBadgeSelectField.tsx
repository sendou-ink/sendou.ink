import { createMemo, createSignal, For } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { Trash } from "~/components/icons/lucide";
import { createSortable } from "~/components/sortable";
import type { CustomFieldRenderProps } from "~/form/FormField";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	GAME_BADGE_IDS,
	type GameBadgeId,
} from "~/modules/in-game-lists/game-badge-ids";
import { gameBadgeUrl } from "~/utils/urls";
import styles from "./GameBadgeSelectField.module.css";

const MIN_SEARCH_LENGTH = 2;

export function GameBadgeSelectField(
	props: CustomFieldRenderProps<string[]> & { maxCount: number },
) {
	const { t } = useTranslation(["user", "game-badges"]);
	const [search, setSearch] = createSignal("");

	const selectedIds = () => props.value ?? [];

	const filteredBadges = createMemo(() => {
		if (search().length < MIN_SEARCH_LENGTH) return [];

		const query = search().toLowerCase();
		const selected = selectedIds();

		return GAME_BADGE_IDS.filter(
			(id) =>
				t(`game-badges:${id}`).toLowerCase().includes(query) &&
				!selected.includes(id),
		);
	});

	const handleAdd = (id: string) => {
		if (selectedIds().length >= props.maxCount) return;
		if (selectedIds().includes(id)) return;
		props.onChange([...selectedIds(), id]);
	};

	const handleRemove = (id: string) => {
		props.onChange(selectedIds().filter((selectedId) => selectedId !== id));
	};

	const sortable = createSortable({
		ids: () => selectedIds() as GameBadgeId[],
		layout: "grid",
		onReorder: (newIds) => props.onChange(newIds),
	});

	return (
		<div class={styles.container}>
			<div>
				<label>{t("user:widgets.forms.gameBadges")}</label>
				<div class={styles.selectedBadges}>
					<For each={selectedIds() as GameBadgeId[]}>
						{(id) => (
							<SortableSelectedBadge
								id={id}
								sortable={sortable}
								onRemove={handleRemove}
							/>
						)}
					</For>
					<sortable.Accessibility />
					<span class={styles.count}>
						{selectedIds().length}/{props.maxCount}
					</span>
				</div>
			</div>

			<input
				type="search"
				enterkeyhint="search"
				value={search()}
				onInput={(e) => setSearch(e.currentTarget.value)}
				placeholder={t("user:widgets.forms.gameBadgesSearch")}
				class={styles.searchInput}
			/>

			{filteredBadges().length > 0 ? (
				<div class={styles.resultsGrid}>
					<For each={filteredBadges()}>
						{(id) => (
							<button
								type="button"
								class={styles.badgeButton}
								onClick={() => handleAdd(id)}
								title={t(`game-badges:${id}`)}
							>
								<img
									src={gameBadgeUrl(id)}
									alt={t(`game-badges:${id}`)}
									class={styles.badgeImage}
								/>
							</button>
						)}
					</For>
				</div>
			) : null}
		</div>
	);
}

function SortableSelectedBadge(props: {
	id: GameBadgeId;
	sortable: ReturnType<typeof createSortable<GameBadgeId>>;
	onRemove: (id: string) => void;
}) {
	const { t } = useTranslation(["common", "game-badges"]);

	const name = () => t(`game-badges:${props.id}`);

	return (
		<div
			ref={(element) => props.sortable.itemRef(element, props.id)}
			style={props.sortable.itemStyle(props.id)}
			class={[
				styles.selectedBadge,
				{ [styles.isDragging]: props.sortable.isDragging(props.id) },
			]}
		>
			<button
				type="button"
				class={`${styles.badgeButton} ${styles.dragButton}`}
				title={name()}
				aria-label={`${name()} (drag to reorder)`}
				{...props.sortable.attributes(props.id)}
				{...props.sortable.handleProps(props.id)}
			>
				<img src={gameBadgeUrl(props.id)} alt="" class={styles.badgeImage} />
			</button>
			<SendouButton
				variant="minimal-destructive"
				size="miniscule"
				shape="circle"
				icon={<Trash />}
				aria-label={`${t("common:actions.remove")} ${name()}`}
				onClick={() => props.onRemove(props.id)}
			/>
		</div>
	);
}
