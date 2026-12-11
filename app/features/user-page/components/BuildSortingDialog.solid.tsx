// twin-of: BuildSortingDialog.tsx@a28aa1b8906d
import { useLocation } from "@solidjs/router";
import { createUniqueId, For } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { InfoPopover } from "~/components/InfoPopover";
import { GripVertical, Plus, RotateCcw, X } from "~/components/icons/lucide";
import { SubmitButton } from "~/components/SubmitButton";
import {
	createSortable,
	SORTABLE_KEYBOARD_INSTRUCTIONS,
} from "~/components/sortable";
import type { Fetcher } from "~/glue/fetcher";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	BUILD_SORT_IDENTIFIERS,
	type BuildSort,
	DEFAULT_BUILD_SORT,
} from "../user-page-constants";
import { buildsActionSchema } from "../user-page-schemas";
import styles from "./BuildSortingDialog.module.css";

const BUILD_SORT_GROUPS = ["weapons", "gear", "other"] as const;

const BUILD_SORT_GROUP: Record<BuildSort, (typeof BUILD_SORT_GROUPS)[number]> =
	{
		WEAPON_POOL: "weapons",
		WEAPON_IN_GAME_ORDER: "weapons",
		TOP_500: "weapons",
		HEADGEAR_ID: "gear",
		CLOTHES_ID: "gear",
		SHOES_ID: "gear",
		UPDATED_AT: "other",
		ALPHABETICAL_TITLE: "other",
		MODE: "other",
		PUBLIC_BUILD: "other",
		PRIVATE_BUILD: "other",
	};

const MUTUALLY_EXCLUSIVE_SORT: Partial<Record<BuildSort, BuildSort>> = {
	PUBLIC_BUILD: "PRIVATE_BUILD",
	PRIVATE_BUILD: "PUBLIC_BUILD",
};

// the sortable list orders numeric ids
const sortId = (sort: BuildSort) => BUILD_SORT_IDENTIFIERS.indexOf(sort);
const sortOfId = (id: number) => BUILD_SORT_IDENTIFIERS[id];

export function BuildSortingDialog(props: {
	initialSorting: ReadonlyArray<BuildSort> | null;
	close: () => void;
	fetcher: Fetcher<unknown>;
}) {
	const { t } = useTranslation(["common", "user"]);
	const location = useLocation();
	const instructionsId = `DndDescribedBy-${createUniqueId()}`;
	const [buildSorting, setBuildSorting] = createSeededSignal<BuildSort[]>(
		() => [...(props.initialSorting ?? DEFAULT_BUILD_SORT)],
	);

	const addableSortGroups = () => {
		const unavailableSorts = new Set(buildSorting());
		for (const sort of buildSorting()) {
			const excluded = MUTUALLY_EXCLUSIVE_SORT[sort];
			if (excluded) unavailableSorts.add(excluded);
		}

		return BUILD_SORT_GROUPS.map((group) => ({
			group,
			sorts: BUILD_SORT_IDENTIFIERS.filter(
				(sort) =>
					BUILD_SORT_GROUP[sort] === group && !unavailableSorts.has(sort),
			),
		})).filter(({ sorts }) => sorts.length > 0);
	};

	const removeSort = (sortToRemove: BuildSort) =>
		setBuildSorting((prev) => prev.filter((sort) => sort !== sortToRemove));

	const sortable = createSortable({
		ids: () => buildSorting().map(sortId),
		onChange: (newOrder) => setBuildSorting(newOrder.map(sortOfId)),
	});

	const formAction = () => `${location.pathname}${location.search}`;

	return (
		<SendouDialog
			heading={t("user:builds.sorting.header")}
			onClose={props.close}
			class={styles.dialog}
		>
			<form
				method="post"
				action={formAction()}
				onSubmit={(event) => {
					event.preventDefault();
					void props.fetcher.submit(
						new FormData(event.currentTarget, event.submitter),
						{ method: "post" },
					);
					props.close();
				}}
				class={styles.form}
			>
				<input
					type="hidden"
					name="buildSorting"
					value={JSON.stringify(buildSorting())}
				/>
				<section class={styles.section}>
					<div class={styles.sectionHeader}>
						<h3 class={styles.sectionHeading}>
							{t("user:builds.sorting.order")}
						</h3>
						<SendouButton
							variant="minimal"
							size="small"
							icon={<RotateCcw />}
							onClick={() => setBuildSorting([...DEFAULT_BUILD_SORT])}
						>
							{t("user:builds.sorting.backToDefaults")}
						</SendouButton>
					</div>

					{buildSorting().length === 0 ? (
						<div class={styles.empty}>{t("user:builds.sorting.empty")}</div>
					) : (
						<>
							<ol ref={sortable.listRef} class={styles.rules}>
								<For each={buildSorting()}>
									{(sort, i) => (
										<SortableRule
											sort={sort}
											position={i() + 1}
											instructionsId={instructionsId}
											sortable={sortable}
											index={i()}
											onRemove={() => removeSort(sort)}
										/>
									)}
								</For>
							</ol>
							<div id={instructionsId} style={{ display: "none" }}>
								{SORTABLE_KEYBOARD_INSTRUCTIONS}
							</div>
						</>
					)}
				</section>

				<section class={[styles.section, styles.addSection]}>
					{addableSortGroups().length === 0 ? (
						<span class={styles.allInUse}>
							{t("user:builds.sorting.allInUse")}
						</span>
					) : (
						<For each={addableSortGroups()} keyed={({ group }) => group}>
							{(sortGroup) => (
								<div class={styles.chipGroup}>
									<span class={styles.chipGroupLabel}>
										{t(`user:builds.sorting.group.${sortGroup().group}`)}
									</span>
									<div class={styles.chips}>
										<For each={sortGroup().sorts}>
											{(sort) => (
												<button
													type="button"
													class={styles.chip}
													onClick={() =>
														setBuildSorting((prev) => [...prev, sort])
													}
													data-testid={`add-sorting-${sort}`}
												>
													<Plus class={styles.chipIcon} aria-hidden="true" />
													{t(`user:builds.sorting.${sort}`)}
												</button>
											)}
										</For>
									</div>
								</div>
							)}
						</For>
					)}
				</section>

				<div class={styles.actions}>
					<SendouButton variant="outlined" onClick={() => props.close()}>
						{t("common:actions.cancel")}
					</SendouButton>
					<SubmitButton schema={buildsActionSchema} _action="UPDATE_SORTING">
						{t("common:actions.save")}
					</SubmitButton>
				</div>
			</form>
		</SendouDialog>
	);
}

function SortableRule(props: {
	sort: BuildSort;
	position: number;
	index: number;
	instructionsId: string;
	sortable: ReturnType<typeof createSortable>;
	onRemove: () => void;
}) {
	const { t } = useTranslation(["common", "user"]);

	const label = () => t(`user:builds.sorting.${props.sort}`);
	const isDragging = () => props.sortable.isDragging(sortId(props.sort));

	return (
		<li
			ref={(element) => props.sortable.itemRef(element, sortId(props.sort))}
			style={props.sortable.itemStyle(props.index)}
			class={[styles.rule, { [styles.isDragging]: isDragging() }]}
			data-testid="sorting-rule"
		>
			<button
				type="button"
				class={styles.dragHandle}
				aria-label={`${label()} (drag to reorder)`}
				// biome-ignore lint/a11y/noRedundantRoles: dnd-kit's handle attributes, kept as the React build renders them
				role="button"
				tabindex={0}
				aria-disabled="false"
				aria-pressed={isDragging() ? "true" : undefined}
				aria-roledescription="sortable"
				aria-describedby={props.instructionsId}
				onPointerDown={(event) =>
					props.sortable.startPointerDrag(event, sortId(props.sort))
				}
				onKeyDown={(event) =>
					props.sortable.handleKeyDown(event, sortId(props.sort))
				}
				onBlur={() => props.sortable.handleBlur()}
			>
				<GripVertical aria-hidden="true" />
			</button>
			<span class={styles.position}>{props.position}</span>
			<div class={styles.ruleText}>
				<span class={styles.ruleLabel}>{label()}</span>
				<InfoPopover tiny>
					{t(`user:builds.sorting.desc.${props.sort}`)}
				</InfoPopover>
			</div>
			<div class={styles.ruleActions}>
				<SendouButton
					variant="minimal-destructive"
					size="small"
					shape="square"
					icon={<X />}
					aria-label={`${t("common:actions.remove")} ${label()}`}
					onClick={() => props.onRemove()}
					data-testid="remove-sorting-button"
				/>
			</div>
		</li>
	);
}
