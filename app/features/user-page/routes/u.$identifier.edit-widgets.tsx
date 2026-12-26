import { defineFileRoute } from "@solidjs/router/fs";
import * as R from "remeda";
import { createMemo, createSignal, For, flush, Show } from "solid-js";
import * as v from "valibot";
import { SendouButton } from "~/components/elements/Button";
import { FormMessage } from "~/components/FormMessage";
import { Input } from "~/components/Input";
import { Search as SearchIcon } from "~/components/icons/lucide";
import { MainSlotIcon } from "~/components/icons/MainSlot";
import { SideSlotIcon } from "~/components/icons/SideSlot";
import { Placeholder } from "~/components/Placeholder";
import type { Tables } from "~/db/tables";
import {
	ALL_WIDGETS,
	defaultStoredWidget,
	findWidgetById,
	maxWidgetsPerSlot,
	widgetNameKey,
} from "~/features/user-page/core/widgets/portfolio";
import { getWidgetFormSchema } from "~/features/user-page/core/widgets/widget-form-schemas";
import { USER } from "~/features/user-page/user-page-constants";
import { useUnsavedChangesChecker } from "~/form/UnsavedChangesGuard";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useHydrated } from "~/hooks/useHydrated";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import { arrayMove } from "~/utils/arrays";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { SUPPORT_PAGE } from "~/utils/urls";
import * as mutations from "../api/user-page-mutations";
import * as queries from "../api/user-page-queries";
import { SelectedWidgetsEditor } from "../components/SelectedWidgetsEditor";
import { SubPageHeader } from "../components/SubPageHeader";
import { WidgetNavIcon } from "../components/WidgetNavIcon";
import { useUserPageLayoutData, WidgetsFormContext } from "../user-page-hooks";
import styles from "./u.$identifier.edit-widgets.module.css";

export const route = defineFileRoute("/u/:identifier/edit-widgets", {
	preload: () => {
		void queries.widgetsForm();
	},
});

export const handle: SendouRouteHandle = {
	i18n: ["game-badges"],
};

type MaxWidgets = ReturnType<typeof maxWidgetsPerSlot>;
type StoredWidget = Tables["UserWidget"]["widget"];

export default function EditWidgetsPage() {
	const { t } = useTranslation(["user", "common"]);
	const data = createMemo(() => queries.widgetsForm());
	const isHydrated = useHydrated();
	const [saveRejected, setSaveRejected] = createSignal(false);
	const saveWidgets = useMutation(mutations.saveWidgets, {
		// null when the save went through, redirecting to the profile
		onResult: (result) =>
			setSaveRejected(Boolean(result && "fieldErrors" in result)),
	});

	const layoutData = useUserPageLayoutData();

	const isSupporter = useHasRole("SUPPORTER");
	const maxWidgets = () => maxWidgetsPerSlot(isSupporter());

	// countdown dates are ISO strings in the db, typed as the form's Date output
	const currentWidgets = () =>
		data().currentWidgets as unknown as Array<StoredWidget>;
	const [selectedWidgets, setSelectedWidgets] = createSeededSignal(() =>
		currentWidgets(),
	);
	const [expandedWidgetId, setExpandedWidgetId] = createSignal<string | null>(
		null,
	);
	const [saveAttempted, setSaveAttempted] = createSignal(false);

	useUnsavedChangesChecker(
		() =>
			!saveWidgets.pending() &&
			!R.isDeepEqual(selectedWidgets(), currentWidgets()),
	);

	const mainWidgets = createMemo(() =>
		selectedWidgets().filter((w) => {
			const def = findWidgetById(w.id);
			return def?.slot === "main";
		}),
	);

	const sideWidgets = createMemo(() =>
		selectedWidgets().filter((w) => {
			const def = findWidgetById(w.id);
			return def?.slot === "side";
		}),
	);

	const moveWidget = (widgetId: string, targetWidgetId: string) => {
		const widgets = selectedWidgets();
		const oldIndex = widgets.findIndex((w) => w.id === widgetId);
		const newIndex = widgets.findIndex((w) => w.id === targetWidgetId);

		setSelectedWidgets(arrayMove(widgets, oldIndex, newIndex));
	};

	const addWidget = (widgetId: string) => {
		const widget = findWidgetById(widgetId);
		if (!widget) return;

		const currentCount =
			widget.slot === "main" ? mainWidgets().length : sideWidgets().length;
		const maxCount =
			widget.slot === "main" ? maxWidgets().main : maxWidgets().side;

		if (currentCount >= maxCount) return;

		const newWidget = defaultStoredWidget(widgetId);

		setSelectedWidgets([...selectedWidgets(), newWidget]);

		if ("schema" in widget) {
			setSaveAttempted(false);
			setExpandedWidgetId(widgetId);
		}
	};

	const removeWidget = (widgetId: string) => {
		setSelectedWidgets(selectedWidgets().filter((w) => w.id !== widgetId));
		setExpandedWidgetId((prev) => (prev === widgetId ? null : prev));
	};

	const handleSubmit = () => {
		setSaveAttempted(true);
		const widgets = selectedWidgets();
		if (widgets.length === 0) return;

		const invalidWidgetIds = computeInvalidWidgetIds(widgets);
		const firstInvalid = widgets.find((w) => invalidWidgetIds.has(w.id));
		if (firstInvalid) {
			setExpandedWidgetId(firstInvalid.id);
			flush();
			scrollToFirstWidgetError(
				document.querySelector<HTMLDivElement>(
					`[data-widget-settings="${firstInvalid.id}"]`,
				),
			);
			return;
		}

		setSaveRejected(false);
		// as plain JSON: dates as strings
		void saveWidgets(JSON.parse(JSON.stringify({ widgets })));
	};

	const handleSettingsChange = (widgetId: string, settings: any) => {
		setSelectedWidgets(
			selectedWidgets().map((w) =>
				w.id === widgetId ? { ...w, settings } : w,
			),
		);
	};

	const toggleExpanded = (widgetId: string) => {
		setExpandedWidgetId((prev) => (prev === widgetId ? null : widgetId));
	};

	return (
		<WidgetsFormContext value={data}>
			<Show
				when={data() && isHydrated()}
				fallback={
					<div class={styles.container}>
						<SubPageHeader
							user={layoutData().user}
							title={t("user:widgets.editTitle")}
						/>
						<Placeholder />
					</div>
				}
			>
				<div class={styles.container}>
					<SubPageHeader
						user={layoutData().user}
						title={t("user:widgets.editTitle")}
					>
						<div class={styles.actions}>
							<SendouButton onClick={handleSubmit}>
								{t("common:actions.save")}
							</SendouButton>
							{saveAttempted() && selectedWidgets().length === 0 ? (
								<FormMessage type="error" spaced={false}>
									{t("user:widgets.emptyError")}
								</FormMessage>
							) : !saveWidgets.pending() && saveRejected() ? (
								<FormMessage type="error" spaced={false}>
									{t("user:widgets.saveError")}
								</FormMessage>
							) : null}
						</div>
					</SubPageHeader>

					<div class={styles.content}>
						<div class={styles.grid}>
							<section class={styles.selected}>
								<SelectedWidgetsEditor
									mainWidgets={mainWidgets()}
									sideWidgets={sideWidgets()}
									maxWidgets={maxWidgets()}
									onMoveWidget={moveWidget}
									onDragStart={() => setExpandedWidgetId(null)}
									onRemoveWidget={removeWidget}
									onSettingsChange={handleSettingsChange}
									expandedWidgetId={expandedWidgetId()}
									onToggleExpanded={toggleExpanded}
									saveAttempted={saveAttempted()}
								/>
							</section>

							<section class={styles.available}>
								<h2>{t("user:widgets.available")}</h2>
								<AvailableWidgetsList
									selectedWidgets={selectedWidgets()}
									mainWidgets={mainWidgets()}
									sideWidgets={sideWidgets()}
									maxWidgets={maxWidgets()}
									isSupporter={isSupporter()}
									onAddWidget={addWidget}
								/>
							</section>
						</div>
					</div>
				</div>
			</Show>
		</WidgetsFormContext>
	);
}

interface AvailableWidgetsListProps {
	selectedWidgets: Array<StoredWidget>;
	mainWidgets: Array<StoredWidget>;
	sideWidgets: Array<StoredWidget>;
	maxWidgets: MaxWidgets;
	isSupporter: boolean;
	onAddWidget: (widgetId: string) => void;
}

type AvailableWidget = (typeof ALL_WIDGETS)[keyof typeof ALL_WIDGETS][number];

const CATEGORY_KEYS = (
	Object.keys(ALL_WIDGETS) as Array<keyof typeof ALL_WIDGETS>
).sort((a, b) => a.localeCompare(b));

function AvailableWidgetsList(props: AvailableWidgetsListProps) {
	const { t } = useTranslation(["user"]);
	const [searchValue, setSearchValue] = createSignal("");

	const searchLower = () => searchValue().trim().toLowerCase();

	const widgetMatchesSearch = (
		widget: AvailableWidget,
		categoryName: string,
	) => {
		if (!searchLower()) return true;

		return [
			t(widgetNameKey(widget.id)),
			t(
				`user:widgets.description.${widget.id}` as const,
				widgetDescriptionParams(widget.id),
			),
			categoryName,
		].some((text) => text.toLowerCase().includes(searchLower()));
	};

	return (
		<div>
			<Input
				type="search"
				class={styles.searchInput}
				icon={<SearchIcon class={styles.searchIcon} />}
				value={searchValue()}
				onChange={(e) => setSearchValue(e.currentTarget.value)}
				placeholder={t("user:widgets.search")}
			/>
			<For each={CATEGORY_KEYS}>
				{(category) => {
					const categoryName = () => t(`user:widgets.category.${category}`);
					const filteredWidgets = () =>
						(ALL_WIDGETS[category] as ReadonlyArray<AvailableWidget>).filter(
							(widget) => widgetMatchesSearch(widget, categoryName()),
						);

					return (
						<>
							{filteredWidgets().length === 0 ? null : (
								<div class={styles.categoryGroup}>
									<div class={styles.categoryTitle}>{categoryName()}</div>
									<For each={filteredWidgets()}>
										{(widget) => (
											<AvailableWidgetCard
												widget={widget}
												isSelected={props.selectedWidgets.some(
													(w) => w.id === widget.id,
												)}
												isMaxReached={
													(widget.slot === "main"
														? props.mainWidgets.length
														: props.sideWidgets.length) >=
													(widget.slot === "main"
														? props.maxWidgets.main
														: props.maxWidgets.side)
												}
												isLocked={
													Boolean(widget.supporterOnly) && !props.isSupporter
												}
												onAddWidget={props.onAddWidget}
											/>
										)}
									</For>
								</div>
							)}
						</>
					);
				}}
			</For>
		</div>
	);
}

function AvailableWidgetCard(props: {
	widget: AvailableWidget;
	isSelected: boolean;
	isMaxReached: boolean;
	isLocked: boolean;
	onAddWidget: (widgetId: string) => void;
}) {
	const { t } = useTranslation(["user"]);

	return (
		<div class={styles.widgetCard}>
			<div class={styles.widgetHeader}>
				<span class={styles.widgetName}>
					<WidgetNavIcon navItem={props.widget.navItem} />
					{t(widgetNameKey(props.widget.id))}
				</span>
				{props.isLocked ? (
					<a
						href={SUPPORT_PAGE}
						class={styles.supporterOnly}
						data-testid={`supporter-only-${props.widget.id}`}
					>
						{t("user:widgets.supporterOnly")}
					</a>
				) : (
					<SendouButton
						size="miniscule"
						variant="outlined"
						onClick={() => props.onAddWidget(props.widget.id)}
						isDisabled={props.isSelected || props.isMaxReached}
						testId={`add-widget-${props.widget.id}`}
					>
						{props.isSelected
							? t("user:widgets.added")
							: props.isMaxReached
								? t("user:widgets.maxReached")
								: t("user:widgets.add")}
					</SendouButton>
				)}
			</div>
			<div class={styles.widgetFooter}>
				<div class={styles.widgetSlot}>
					{props.widget.slot === "main" ? (
						<>
							<MainSlotIcon size={16} />
							<span>{t("user:widgets.main")}</span>
						</>
					) : (
						<>
							<SideSlotIcon size={16} />
							<span>{t("user:widgets.side")}</span>
						</>
					)}
				</div>
				<div class="text-xs font-bold">{"//"}</div>
				<div class={styles.widgetDescription}>
					{t(
						`user:widgets.description.${props.widget.id}` as const,
						widgetDescriptionParams(props.widget.id),
					)}
				</div>
			</div>
		</div>
	);
}

const WIDGET_DESCRIPTION_PARAMS: Record<string, Record<string, unknown>> = {
	"game-badges": { max: USER.GAME_BADGES_MAX },
	"game-badges-small": { max: USER.GAME_BADGES_SMALL_MAX },
};

function widgetDescriptionParams(widgetId: string) {
	return WIDGET_DESCRIPTION_PARAMS[widgetId];
}

function scrollToFirstWidgetError(container: HTMLDivElement | null) {
	const target = container?.querySelector<HTMLElement>('[id$="-error"]');
	target?.scrollIntoView({ behavior: "smooth", block: "center" });
}

function computeInvalidWidgetIds(widgets: Array<StoredWidget>): Set<string> {
	const invalid = new Set<string>();
	for (const widget of widgets) {
		const schema = getWidgetFormSchema(widget.id);
		if (!schema) continue;
		if (!v.safeParse(schema, widget.settings ?? {}).success) {
			invalid.add(widget.id);
		}
	}
	return invalid;
}
