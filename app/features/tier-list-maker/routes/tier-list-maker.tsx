import type {
	AutoScrollOptions,
	ClientRect,
	CollisionDetection,
	DroppableContainer,
	Modifier,
} from "@dnd-kit/core";
import {
	closestCenter,
	DndContext,
	DragOverlay,
	KeyboardSensor,
	MouseSensor,
	pointerWithin,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
	SortableContext,
	sortableKeyboardCoordinates,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { HardDriveDownload, Plus, RefreshCcw } from "lucide-react";
import { type RefObject, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { MetaFunction } from "react-router";
import * as R from "remeda";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { SendouSwitch } from "~/components/elements/Switch";
import { Main } from "~/components/Main";
import { Placeholder } from "~/components/Placeholder";
import { useUser } from "~/features/auth/core/user";
import { ImageExportDialog } from "~/features/img-export/components/ImageExportDialog";
import { useHydrated } from "~/hooks/useHydrated";
import { metaTags, ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { navIconUrl, TIER_LIST_MAKER_URL } from "~/utils/urls";
import { ItemDragPreview } from "../components/ItemDragPreview";
import { PoolPane } from "../components/PoolPane";
import { TierListGraphic } from "../components/TierListGraphic";
import { TierRow } from "../components/TierRow";
import {
	TierListProvider,
	useTierListState,
} from "../contexts/TierListContext";
import * as DragIds from "../core/DragIds";
import * as TierList from "../core/TierList";
import { tierListMakerSearchParams } from "../tier-list-maker-search-params";
import { DirectionalTouchSensor } from "../tier-list-maker-touch-sensor";
import styles from "./tier-list-maker.module.css";

const PICK_UP_VIBRATION_MS = 10;

/** Only the page scrolls along with a drag: the pool's own scroll area would run away from under an item picked up near its edge. */
const PAGE_ONLY_AUTO_SCROLL: AutoScrollOptions = {
	canScroll: (element) => element === document.scrollingElement,
};

/** How far a pool item has to be moved before a tier takes it: let go sooner it stays in the pool, as the docked pool has slid away by then and the tier uncovered under the finger is not where the item was headed. */
const POOL_ITEM_MIN_TRAVEL_PX = 48;

/** Tier rows and items share one context, so each drag only collides with its own kind of target. */
const tierAwareCollisionDetection =
	({
		isUnplacedPoolItem,
	}: {
		isUnplacedPoolItem: boolean;
	}): CollisionDetection =>
	(args) => {
		const isTierDrag =
			DragIds.tierIdFromSortableId(String(args.active.id)) !== null;
		const droppableContainers = args.droppableContainers.filter(
			(container) =>
				container.id !== DragIds.POOL_ID &&
				(DragIds.tierIdFromSortableId(String(container.id)) !== null) ===
					isTierDrag,
		);

		if (isTierDrag) return closestCenter({ ...args, droppableContainers });

		if (
			isPointerOverPool(args) ||
			(isUnplacedPoolItem && travelledPx(args) < POOL_ITEM_MIN_TRAVEL_PX)
		) {
			return [{ id: DragIds.POOL_ID }];
		}

		const pointerCollisions = pointerWithin({ ...args, droppableContainers });

		// gaps between items would otherwise resolve to the tier itself, snapping the sort preview back
		const tierZoneCollision = pointerCollisions.find((collision) =>
			String(collision.id).startsWith("tier-"),
		);
		const tierZoneRect = tierZoneCollision
			? args.droppableRects.get(tierZoneCollision.id)
			: undefined;
		if (!tierZoneCollision || !tierZoneRect) return pointerCollisions;

		const itemsInTierZone = droppableContainers.filter((container) => {
			const rect = args.droppableRects.get(container.id);
			return (
				container.id !== tierZoneCollision.id &&
				rect !== undefined &&
				isRectCenterWithin(rect, tierZoneRect)
			);
		});
		if (itemsInTierZone.length === 0) return [tierZoneCollision];

		const pointer = args.pointerCoordinates;
		if (!pointer) {
			return closestCenter({ ...args, droppableContainers: itemsInTierZone });
		}

		// closest center alone would pick an item of the line above when the pointer is on the last line's empty end
		const rectOf = (container: DroppableContainer) =>
			args.droppableRects.get(container.id)!;
		const itemsOnPointerLine = itemsOnLineNearestTo(
			pointer.y,
			itemsInTierZone,
			rectOf,
		);
		const lastItem = R.firstBy(
			itemsInTierZone,
			[(container) => rectOf(container).top, "desc"],
			[(container) => rectOf(container).left, "desc"],
		)!;
		const isPastLastItem =
			itemsOnPointerLine.includes(lastItem) &&
			pointer.x > rectOf(lastItem).right;

		if (isPastLastItem) {
			const isActiveInTierZone = itemsInTierZone.some(
				(container) => container.id === args.active.id,
			);
			return isActiveInTierZone
				? [
						{
							id: lastItem.id,
							data: { droppableContainer: lastItem, value: 0 },
						},
					]
				: [tierZoneCollision];
		}

		return closestCenter({ ...args, droppableContainers: itemsOnPointerLine });
	};

const restrictTierDragToVerticalAxis: Modifier = (args) =>
	args.active && DragIds.tierIdFromSortableId(String(args.active.id)) !== null
		? restrictToVerticalAxis(args)
		: args.transform;

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Tier List Maker",
		ogTitle: "Splatoon 3 tier list maker",
		description:
			"Generate Splatoon tier lists featuring main weapons, sub weapons, special weapons or stages.",
		image: ogPageImage("tier-list-maker"),
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: "tier-list-maker",
	breadcrumb: () => ({
		imgPath: navIconUrl("tier-list-maker"),
		href: TIER_LIST_MAKER_URL,
		type: "IMAGE",
	}),
};

export default function TierListMakerPage() {
	const isHydrated = useHydrated();

	if (!isHydrated)
		return (
			<Main bigger>
				<Placeholder />
			</Main>
		);

	return (
		<TierListProvider>
			<TierListMakerContent />
		</TierListProvider>
	);
}

function TierListMakerContent() {
	const {
		state,
		activeItem,
		isReorderingTiers,
		isPlacingFromPool,
		isOverPool,
		handleDragStart,
		handleDragOver,
		handleDragEnd,
		handleDragCancel,
	} = useTierListState();

	const [isDropAnimationSkipped, setIsDropAnimationSkipped] = useState(false);
	const tierListRef = useRef<HTMLDivElement>(null);
	const [isPastTierListEnd, setIsPastTierListEnd] = useState(false);

	const isUnplacedPoolItem =
		isPlacingFromPool &&
		activeItem !== null &&
		TierList.tierOf(state, activeItem) === null;

	const sensors = useSensors(
		useSensor(MouseSensor, {
			activationConstraint: {
				distance: 4,
			},
		}),
		useSensor(DirectionalTouchSensor, {
			onActivation: () => navigator.vibrate?.(PICK_UP_VIBRATION_MS),
		}),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
		}),
	);

	return (
		<Main bigger className={styles.container}>
			<DndContext
				sensors={sensors}
				collisionDetection={tierAwareCollisionDetection({ isUnplacedPoolItem })}
				modifiers={[restrictTierDragToVerticalAxis]}
				// the docked pool sits where the page scrolls from: an item picked up there or brought back to it would run the page down
				// past the end of the tiers there is only the page footer to scroll to
				autoScroll={
					isUnplacedPoolItem || isOverPool || isPastTierListEnd
						? false
						: PAGE_ONLY_AUTO_SCROLL
				}
				onDragStart={handleDragStart}
				// also fires when the page scrolls
				onDragMove={(event) =>
					setIsPastTierListEnd(
						isPastEndOf(
							tierListRef.current,
							event.active.rect.current.translated,
						),
					)
				}
				onDragOver={handleDragOver}
				onDragEnd={(event) => {
					// the drop animation scrolls the page to an item's place when that is off screen, as is one let go back into the pool that slid away
					setIsDropAnimationSkipped(isItemOffScreen(String(event.active.id)));
					setIsPastTierListEnd(false);
					handleDragEnd(event);
				}}
				onDragCancel={() => {
					setIsPastTierListEnd(false);
					handleDragCancel();
				}}
			>
				<div className={styles.workspace}>
					<ListPane tierListRef={tierListRef} />
					<PoolPane />
				</div>

				{/* an empty overlay would hide the dropped tier row during its drop animation */}
				{isReorderingTiers ? null : (
					<DragOverlay
						dropAnimation={isDropAnimationSkipped ? null : undefined}
					>
						{activeItem ? <ItemDragPreview item={activeItem} /> : null}
					</DragOverlay>
				)}
			</DndContext>
		</Main>
	);
}

/** Everything about the picture: the tiers and what the export shows. */
function ListPane({
	tierListRef,
}: {
	tierListRef: RefObject<HTMLDivElement | null>;
}) {
	const { t } = useTranslation(["tier-list-maker"]);
	const {
		state,
		handleAddTier,
		handleReset,
		showTierHeaders,
		setShowTierHeaders,
	} = useTierListState();

	return (
		<section className={styles.listPane}>
			<div className={styles.toolbar}>
				<TierListExportDialog />
				<SendouSwitch
					isSelected={showTierHeaders}
					onChange={setShowTierHeaders}
				>
					{t("tier-list-maker:showTierHeaders")}
				</SendouSwitch>
				<div className={styles.reset}>
					<ResetPopover key={state.tierItems.size} handleReset={handleReset} />
				</div>
			</div>

			<div ref={tierListRef} className={styles.tierList}>
				<SortableContext
					items={state.tiers.map((tier) => DragIds.tierSortableId(tier.id))}
					strategy={verticalListSortingStrategy}
				>
					{state.tiers.map((tier) => (
						<TierRow key={tier.id} tier={tier} />
					))}
				</SortableContext>
				<button
					type="button"
					className={styles.addTier}
					onClick={handleAddTier}
				>
					<Plus className={styles.addTierIcon} />
					{t("tier-list-maker:addTier")}
				</button>
			</div>
		</section>
	);
}

function TierListExportDialog() {
	const { t } = useTranslation(["tier-list-maker", "common"]);
	const user = useUser();
	const { state, getItemsInTier, showTierHeaders, title, setTitle } =
		useTierListState();
	const [showUsername, setShowUsername] = useState(true);

	return (
		<ImageExportDialog
			trigger={
				<SendouButton size="small" icon={<HardDriveDownload />}>
					{t("common:imageExport.export")}
				</SendouButton>
			}
			heading={t("common:imageExport.export")}
			filename="tier-list"
			qrCodePath={tierListMakerSearchParams.href(TIER_LIST_MAKER_URL, {
				state,
				title,
				showTierHeaders,
			})}
			settings={
				<>
					<input
						type="text"
						value={title}
						onChange={(e) => setTitle(e.target.value)}
						placeholder={t("tier-list-maker:title")}
						aria-label={t("tier-list-maker:title")}
					/>
					{user ? (
						<SendouSwitch isSelected={showUsername} onChange={setShowUsername}>
							{t("tier-list-maker:showUsername")}
						</SendouSwitch>
					) : null}
				</>
			}
		>
			<TierListGraphic
				title={title}
				author={showUsername && user ? user : undefined}
				tiers={state.tiers.map((tier) => ({
					...tier,
					items: getItemsInTier(tier.id),
				}))}
				showTierHeaders={showTierHeaders}
			/>
		</ImageExportDialog>
	);
}

function ResetPopover({ handleReset }: { handleReset: () => void }) {
	const { t } = useTranslation(["tier-list-maker", "common"]);

	return (
		<SendouPopover
			trigger={
				<SendouButton
					size="small"
					icon={<RefreshCcw />}
					variant="minimal-destructive"
				>
					<span className={styles.resetText}>{t("common:actions.reset")}</span>
				</SendouButton>
			}
		>
			<div className="stack sm items-center">
				<div>{t("tier-list-maker:resetConfirmation")}</div>
				<div className="stack horizontal sm">
					<SendouButton
						size="miniscule"
						variant="destructive"
						onClick={() => {
							handleReset();
						}}
					>
						{t("common:actions.reset")}
					</SendouButton>
				</div>
			</div>
		</SendouPopover>
	);
}

function isRectCenterWithin(rect: ClientRect, container: ClientRect) {
	const centerX = rect.left + rect.width / 2;
	const centerY = rect.top + rect.height / 2;

	return (
		centerX >= container.left &&
		centerX <= container.right &&
		centerY >= container.top &&
		centerY <= container.bottom
	);
}

function itemsOnLineNearestTo(
	y: number,
	items: DroppableContainer[],
	rectOf: (container: DroppableContainer) => ClientRect,
) {
	const verticalDistance = (container: DroppableContainer) => {
		const rect = rectOf(container);
		return Math.max(rect.top - y, y - rect.bottom, 0);
	};
	const nearestRect = rectOf(R.firstBy(items, verticalDistance)!);
	const nearestLineCenterY = nearestRect.top + nearestRect.height / 2;

	return items.filter((container) => {
		const rect = rectOf(container);
		return rect.top <= nearestLineCenterY && nearestLineCenterY <= rect.bottom;
	});
}

/** Read live: the pool pane is sticky, so the rect measured when the drag started is off once the page scrolls. Docked over the tiers on a narrow screen it is also what the pointer is on, not the tier behind it, unless it slid out of the way: then it takes no pointer until the drop, even where the page scrolled it back into view. */
function isPointerOverPool({
	droppableContainers,
	pointerCoordinates,
}: Parameters<CollisionDetection>[0]) {
	const poolNode = droppableContainers.find(
		(container) => container.id === DragIds.POOL_ID,
	)?.node.current;
	if (!poolNode || !pointerCoordinates) return false;
	if (getComputedStyle(poolNode).pointerEvents === "none") return false;

	const rect = poolNode.getBoundingClientRect();

	return (
		pointerCoordinates.x >= rect.left &&
		pointerCoordinates.x <= rect.right &&
		pointerCoordinates.y >= rect.top &&
		pointerCoordinates.y <= rect.bottom
	);
}

function travelledPx({
	active,
	collisionRect,
}: Parameters<CollisionDetection>[0]) {
	const initial = active.rect.current.initial;
	if (!initial) return 0;

	return Math.hypot(
		collisionRect.left - initial.left,
		collisionRect.top - initial.top,
	);
}

/** In the lower half of the screen, below the end of the tiers (and their add button). */
function isPastEndOf(tierList: HTMLElement | null, dragged: ClientRect | null) {
	if (!tierList || !dragged) return false;

	const draggedCenterY = dragged.top + dragged.height / 2;

	return (
		draggedCenterY > tierList.getBoundingClientRect().bottom &&
		draggedCenterY > window.innerHeight / 2
	);
}

function isItemOffScreen(itemId: string) {
	const rect = document
		.querySelector(`[data-item-id="${CSS.escape(itemId)}"]`)
		?.getBoundingClientRect();

	return !rect || rect.top >= window.innerHeight || rect.bottom <= 0;
}
