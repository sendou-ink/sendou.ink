// twin-of: SelectedWidgetsEditor.tsx@49f394557b84
import { Portal } from "@solidjs/web";
import { createUniqueId, For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { Trash } from "~/components/icons/lucide";
import { MainSlotIcon } from "~/components/icons/MainSlot";
import { SideSlotIcon } from "~/components/icons/SideSlot";
import type { Tables } from "~/db/tables";
import {
	findWidgetById,
	type maxWidgetsPerSlot,
	widgetNameKey,
} from "~/features/user-page/core/widgets/portfolio";
import type { WidgetId } from "~/features/user-page/core/widgets/types";
import { USER } from "~/features/user-page/user-page-constants";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { SUPPORT_PAGE } from "~/utils/urls";
import { createDragSort } from "./drag-sort";
import styles from "./SelectedWidgetsEditor.module.css";
import { WidgetNavIcon } from "./WidgetNavIcon";
import { WidgetSettingsForm } from "./WidgetSettingsForm";

type StoredWidget = Tables["UserWidget"]["widget"];

interface SelectedWidgetsEditorProps {
	mainWidgets: Array<StoredWidget>;
	sideWidgets: Array<StoredWidget>;
	maxWidgets: ReturnType<typeof maxWidgetsPerSlot>;
	/** Called when a widget is dropped onto another one of its slot, taking its place. */
	onMoveWidget: (widgetId: string, targetWidgetId: string) => void;
	onDragStart: () => void;
	onRemoveWidget: (widgetId: string) => void;
	onSettingsChange: (widgetId: string, settings: any) => void;
	expandedWidgetId: string | null;
	onToggleExpanded: (widgetId: string) => void;
	saveAttempted: boolean;
}

type WidgetDragSort = ReturnType<typeof createDragSort<WidgetId>>;

/** The user's chosen main and side widgets, reordered by dragging within their slot. */
export function SelectedWidgetsEditor(props: SelectedWidgetsEditorProps) {
	const { t } = useTranslation(["user"]);
	let root: HTMLDivElement | undefined;
	const dndInstanceId = createUniqueId();

	const createSlotDragSort = (widgets: () => Array<StoredWidget>) =>
		createDragSort<WidgetId>({
			ids: () => widgets().map((widget) => widget.id as WidgetId),
			onMove: (widgetId, targetWidgetId) =>
				props.onMoveWidget(widgetId, targetWidgetId),
			onDragStart: () => props.onDragStart(),
			layout: "vertical-list",
			withOverlay: true,
			// dnd-kit assumes page scroll moves the list, which it doesn't inside a sticky element
			canScrollDocument: () => !isInsideSticky(root ?? null),
			instanceId: dndInstanceId,
		});

	const mainDragSort = createSlotDragSort(() => props.mainWidgets);
	const sideDragSort = createSlotDragSort(() => props.sideWidgets);

	const draggedWidgetId = () =>
		mainDragSort.draggedId() ?? sideDragSort.draggedId();
	const overlayStyle = () =>
		mainDragSort.overlayStyle() ?? sideDragSort.overlayStyle();

	return (
		<>
			<div ref={root} class={styles.selectedWidgetsList}>
				<div class={styles.slotSection}>
					<div class={styles.slotHeader}>
						<span class="stack horizontal xs">
							<MainSlotIcon size={24} /> {t("user:widgets.mainSlot")}
						</span>
						<SlotCount
							count={props.mainWidgets.length}
							max={props.maxWidgets.main}
							supporterMax={USER.MAX_MAIN_WIDGETS_SUPPORTER}
						/>
					</div>
					<div ref={mainDragSort.listRef} class={styles.widgetList}>
						{props.mainWidgets.length === 0 ? (
							<div class={styles.empty}>
								{t("user:widgets.add")} {t("user:widgets.mainSlot")}
							</div>
						) : (
							<For each={props.mainWidgets} keyed={(widget) => widget.id}>
								{(widget) => (
									<DraggableWidgetItem
										widget={widget()}
										dragSort={mainDragSort}
										onRemove={props.onRemoveWidget}
										onSettingsChange={props.onSettingsChange}
										isExpanded={props.expandedWidgetId === widget().id}
										onToggleExpanded={props.onToggleExpanded}
										saveAttempted={props.saveAttempted}
									/>
								)}
							</For>
						)}
					</div>
				</div>

				<div class={`${styles.slotSection} ${styles.sideSlotSection}`}>
					<div class={styles.slotHeader}>
						<span class="stack horizontal xs">
							<SideSlotIcon size={24} /> {t("user:widgets.sideSlot")}
						</span>
						<SlotCount
							count={props.sideWidgets.length}
							max={props.maxWidgets.side}
							supporterMax={USER.MAX_SIDE_WIDGETS_SUPPORTER}
						/>
					</div>
					<div ref={sideDragSort.listRef} class={styles.widgetList}>
						{props.sideWidgets.length === 0 ? (
							<div class={styles.empty}>
								{t("user:widgets.add")} {t("user:widgets.sideSlot")}
							</div>
						) : (
							<For each={props.sideWidgets} keyed={(widget) => widget.id}>
								{(widget) => (
									<DraggableWidgetItem
										widget={widget()}
										dragSort={sideDragSort}
										onRemove={props.onRemoveWidget}
										onSettingsChange={props.onSettingsChange}
										isExpanded={props.expandedWidgetId === widget().id}
										onToggleExpanded={props.onToggleExpanded}
										saveAttempted={props.saveAttempted}
									/>
								)}
							</For>
						)}
					</div>
				</div>
			</div>
			<mainDragSort.Accessibility />
			<Show when={draggedWidgetId()}>
				{(widgetId) => (
					<Portal>
						<div style={overlayStyle()}>
							<DraggedWidgetPreview widgetId={widgetId()} />
						</div>
					</Portal>
				)}
			</Show>
		</>
	);
}

function SlotCount(props: {
	count: number;
	max: number;
	supporterMax: number;
}) {
	const { t } = useTranslation(["user"]);

	return (
		<span class={styles.slotCount}>
			{props.count}/{props.max}
			{props.max === props.supporterMax ? null : (
				<a href={SUPPORT_PAGE} class={styles.supporterMax}>
					{t("user:widgets.supporterMax", { max: props.supporterMax })}
				</a>
			)}
		</span>
	);
}

interface DraggableWidgetItemProps {
	widget: StoredWidget;
	dragSort: WidgetDragSort;
	onRemove: (widgetId: string) => void;
	onSettingsChange: (widgetId: string, settings: any) => void;
	isExpanded: boolean;
	onToggleExpanded: (widgetId: string) => void;
	saveAttempted: boolean;
}

function DraggableWidgetItem(props: DraggableWidgetItemProps) {
	const { t } = useTranslation(["user", "common"]);

	const widgetId = () => props.widget.id as WidgetId;
	const widgetDef = () => findWidgetById(props.widget.id);

	return (
		// biome-ignore lint/a11y/useSemanticElements: the sortable item attributes of @dnd-kit, which the React version renders
		// biome-ignore lint/a11y/useFocusableInteractive: tabindex is set
		<div
			ref={(element) => props.dragSort.itemRef(element, widgetId())}
			style={props.dragSort.itemStyle(widgetId())}
			class={[
				styles.draggableWidget,
				{ [styles.isDragging]: props.dragSort.isDragging(widgetId()) },
			]}
			role="button"
			tabindex={0}
			aria-disabled="false"
			aria-pressed={props.dragSort.isDragging(widgetId()) ? "true" : undefined}
			aria-roledescription="sortable"
			aria-describedby={props.dragSort.describedById}
		>
			<div class={styles.widgetHeader}>
				<span
					class={styles.widgetName}
					data-testid={`drag-widget-${props.widget.id}`}
					onPointerDown={(event) =>
						props.dragSort.startPointerDrag(event, widgetId())
					}
				>
					<span class={styles.dragHandle}>☰</span>
					<WidgetNavIcon navItem={widgetDef()?.navItem} />
					{t(widgetNameKey(props.widget.id))}
				</span>
				<div class={styles.widgetActions}>
					{hasSettings(widgetDef()) ? (
						<SendouButton
							size="miniscule"
							variant="outlined"
							onClick={() => props.onToggleExpanded(props.widget.id)}
							testId={`widget-settings-${props.widget.id}`}
						>
							{props.isExpanded
								? t("common:actions.hide")
								: t("common:actions.settings")}
						</SendouButton>
					) : null}
					<SendouButton
						size="miniscule"
						variant="minimal-destructive"
						shape="circle"
						icon={<Trash />}
						aria-label={`${t("common:actions.remove")} ${t(widgetNameKey(props.widget.id))}`}
						onClick={() => props.onRemove(props.widget.id)}
						testId={`remove-widget-${props.widget.id}`}
					/>
				</div>
			</div>

			{props.isExpanded && hasSettings(widgetDef()) ? (
				<div
					data-widget-settings={props.widget.id}
					class={styles.widgetSettings}
				>
					<WidgetSettingsForm
						widget={props.widget}
						onSettingsChange={props.onSettingsChange}
						saveAttempted={props.saveAttempted}
					/>
				</div>
			) : null}
		</div>
	);
}

function DraggedWidgetPreview(props: { widgetId: WidgetId }) {
	const { t } = useTranslation(["user", "common"]);

	const widgetDef = () => findWidgetById(props.widgetId);

	return (
		<div
			class={`${styles.draggableWidget} ${styles.dragPreview}`}
			data-testid="dragged-widget-preview"
			aria-hidden="true"
		>
			<div class={styles.widgetHeader}>
				<span class={styles.widgetName}>
					<span class={styles.dragHandle}>☰</span>
					<WidgetNavIcon navItem={widgetDef()?.navItem} />
					{t(widgetNameKey(props.widgetId))}
				</span>
				<div class={styles.widgetActions}>
					{hasSettings(widgetDef()) ? (
						<SendouButton size="miniscule" variant="outlined" tabindex={-1}>
							{t("common:actions.settings")}
						</SendouButton>
					) : null}
					<SendouButton
						size="miniscule"
						variant="minimal-destructive"
						shape="circle"
						icon={<Trash />}
						tabindex={-1}
					/>
				</div>
			</div>
		</div>
	);
}

function hasSettings(widgetDef: ReturnType<typeof findWidgetById>) {
	return Boolean(widgetDef && "schema" in widgetDef);
}

/** dnd-kit assumes page scroll moves the list, which it doesn't inside a sticky element */
function isInsideSticky(element: HTMLElement | null) {
	for (let current = element; current; current = current.parentElement) {
		if (getComputedStyle(current).position === "sticky") return true;
	}

	return false;
}
