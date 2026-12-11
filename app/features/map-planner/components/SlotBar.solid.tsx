// twin-of: SlotBar.tsx@c10d59a9a900
import { dynamic } from "@solidjs/web";
import * as R from "remeda";
import { For, onSettled } from "solid-js";
import { SendouPopover } from "~/components/elements/Popover";
import { SpecialWeaponImage, WeaponImage } from "~/components/Image";
import {
	ChevronsUp,
	EyeOff,
	type LucideIcon,
	Plus,
	Waves,
	X,
} from "~/components/icons/lucide";
import { mainWeaponParams } from "~/features/build-analyzer/core/utils";
import { useExternalStore } from "~/hooks/useExternalStore";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import * as LongPress from "../canvas/LongPress";
import * as PlanChrome from "../core/PlanChrome";
import * as PlanCommands from "../core/PlanCommands";
import {
	PLAYER_LABEL_MAX_LENGTH,
	type PlayerStatus,
	type Point,
	SLOTS_PER_TEAM,
	type SlotIndex,
	type TeamIndex,
} from "../core/PlanDocument";
import type { PlanEditor } from "../core/PlanEditor";
import * as PlanSelection from "../core/PlanSelection";
import { useDerived } from "../hooks/useDerived";
import { plannerRainmakerUrl } from "../plans-urls";
import { isComposing } from "../plans-utils";
import anchorUrl from "../zone-anchor.png";
import styles from "./SlotBar.module.css";
import { WeaponPicker } from "./WeaponPicker";

const TEAMS: TeamIndex[] = [0, 1];
const BIG_IMAGE_SIZE = 36;

/** The house shape of a slot, in pixels of its 3.5rem × 4rem box, inset so the thickest outline fits. */
const SLOT_SHAPE = {
	width: 56,
	height: 64,
	inset: 1.5,
	cornerRadius: 5,
	/** Where the sloped roof meets the walls. */
	eavesY: 16,
};
/** Roof and eaves rounded, the bottom corners sharp where the team bar runs. */
const SLOT_OUTLINE_PATH = roundedPolygonPath([
	{
		corner: [SLOT_SHAPE.width / 2, SLOT_SHAPE.inset],
		radius: SLOT_SHAPE.cornerRadius,
	},
	{
		corner: [SLOT_SHAPE.width - SLOT_SHAPE.inset, SLOT_SHAPE.eavesY],
		radius: SLOT_SHAPE.cornerRadius,
	},
	{
		corner: [
			SLOT_SHAPE.width - SLOT_SHAPE.inset,
			SLOT_SHAPE.height - SLOT_SHAPE.inset,
		],
		radius: 0,
	},
	{
		corner: [SLOT_SHAPE.inset, SLOT_SHAPE.height - SLOT_SHAPE.inset],
		radius: 0,
	},
	{
		corner: [SLOT_SHAPE.inset, SLOT_SHAPE.eavesY],
		radius: SLOT_SHAPE.cornerRadius,
	},
]);
const SLOT_TEAM_BAR_PATH = `M 0 ${SLOT_SHAPE.height - SLOT_SHAPE.inset} H ${SLOT_SHAPE.width}`;

/** Statuses shown as a badge, dead players are greyed and crossed out instead. */
const STATUS_BADGE_ICONS: Record<
	Exclude<PlayerStatus, "normal" | "dead">,
	LucideIcon
> = {
	sharking: Waves,
	jumping: ChevronsUp,
};

/**
 * The eight player slots, team A's four on the left and team B's on the right. An empty slot
 * opens the weapon picker; a filled one shows the player, a click puts its token on the map, a
 * double click opens the picker to switch the weapon and a right click or long press opens the
 * player's context menu.
 */
export function SlotBar(props: {
	editor: PlanEditor;
	selection: PlanSelection.PlanSelection;
	/** The slot whose weapon picker is open. */
	pickerSlot: SlotIndex | null;
	onPickerSlotChange: (slot: SlotIndex | null) => void;
	/** A filled slot was clicked: its token should go on the map and be selected. */
	onPlayerClick: (slot: SlotIndex) => void;
	/** A filled slot was right clicked or long pressed at a point of the page. */
	onPlayerContextMenu: (slot: SlotIndex, clientPoint: Point) => void;
	/** A weapon is being dragged out of the slot's weapon picker, to be carried onto the map. */
	onWeaponDragOut: (
		slot: SlotIndex,
		weaponId: MainWeaponId,
		clientPoint: Point,
	) => void;
	/** Filled with the label field of every filled slot, e.g. to focus one from a hotkey. */
	labelInputs: Map<SlotIndex, HTMLInputElement>;
	class?: string;
}) {
	const selection = props.selection;
	const editor = props.editor;
	const selectedSlot = useExternalStore(
		selection.subscribe,
		() => PlanSelection.selectedSlot(selection.get()),
		() => null,
	);
	const pickWeapon = (slot: SlotIndex, weaponId: MainWeaponId) => {
		editor.apply(PlanCommands.setWeapon(editor.getDocument(), slot, weaponId));
		props.onPickerSlotChange(null);
		selection.set({ type: "player", slot });
	};
	const slots = useDerived(() => PlanChrome.slots(editor));

	return (
		<div class={[styles.slotBar, props.class]}>
			{TEAMS.map((team) => (
				<div
					class={styles.team}
					style={{ "--team-color": slots().teamColors[team] }}
				>
					{R.range(0, SLOTS_PER_TEAM).map((index) => {
						const slot = (team * SLOTS_PER_TEAM + index) as SlotIndex;
						const player = () => slots().players[slot];

						return (
							<SendouPopover
								isOpen={props.pickerSlot === slot}
								onOpenChange={(isOpen) => {
									if (isOpen) props.onPickerSlotChange(slot);
									else if (props.pickerSlot === slot) {
										props.onPickerSlotChange(null);
									}
								}}
								placement="bottom"
								popoverClassName={styles.pickerPopover}
								trigger={
									<div class={styles.column}>
										{player() ? (
											<FilledSlot
												slot={slot}
												player={player()!}
												carriesRainmaker={slots().rainmakerCarrier === slot}
												ridesTower={slots().towerRiders.includes(slot)}
												isSelected={selectedSlot() === slot}
												onClick={() => props.onPlayerClick(slot)}
												onDoubleClick={() => props.onPickerSlotChange(slot)}
												onContextMenu={(clientPoint) =>
													props.onPlayerContextMenu(slot, clientPoint)
												}
												onRemove={() => {
													editor.apply(
														PlanCommands.emptySlot(editor.getDocument(), slot),
													);
													if (selectedSlot() === slot) selection.set(null);
												}}
												onLabelChange={(label) =>
													editor.apply({
														type: "updatePlayer",
														slot,
														patch: { label },
													})
												}
												labelInputs={props.labelInputs}
											/>
										) : (
											<EmptySlot
												slot={slot}
												onClick={() => props.onPickerSlotChange(slot)}
											/>
										)}
									</div>
								}
							>
								<WeaponPicker
									currentWeaponId={player()?.weaponId}
									onPick={(weaponId) => pickWeapon(slot, weaponId)}
									onWeaponDragStart={(weaponId, clientPoint) => {
										props.onWeaponDragOut(slot, weaponId, clientPoint);
										props.onPickerSlotChange(null);
									}}
								/>
							</SendouPopover>
						);
					})}
				</div>
			))}
		</div>
	);
}

function EmptySlot(props: { slot: SlotIndex; onClick: () => void }) {
	const { t } = useTranslation(["plans", "common"]);

	return (
		<>
			<div class={styles.frame}>
				<button
					type="button"
					class={styles.slot}
					onClick={() => props.onClick()}
					aria-label={t("plans:addPlayer")}
					title={t("plans:addPlayer")}
					data-testid={`plan-slot-${props.slot}`}
				>
					<SlotShape />
					<Plus class={styles.addIcon} />
				</button>
			</div>
			<span class={styles.label} />
		</>
	);
}

function FilledSlot(props: {
	slot: SlotIndex;
	player: PlanChrome.SlotPlayer;
	carriesRainmaker: boolean;
	ridesTower: boolean;
	isSelected: boolean;
	onClick: () => void;
	/** Opens the weapon picker to switch the weapon. */
	onDoubleClick: () => void;
	onContextMenu: (clientPoint: Point) => void;
	onRemove: () => void;
	onLabelChange: (label: string) => void;
	labelInputs: Map<SlotIndex, HTMLInputElement>;
}) {
	const { t } = useTranslation(["plans", "common", "game-misc"]);
	const longPress = LongPress.create((clientPoint) =>
		props.onContextMenu(clientPoint),
	);
	const badgeStatus = () =>
		props.player.status === "sharking" || props.player.status === "jumping"
			? props.player.status
			: null;

	return (
		<>
			<div class={styles.frame}>
				<button
					type="button"
					class={styles.slot}
					aria-pressed={props.isSelected ? "true" : "false"}
					data-status={props.player.status}
					data-on-map={String(props.player.isOnMap)}
					onClick={() => {
						if (!longPress.didFire()) props.onClick();
					}}
					onDblClick={() => props.onDoubleClick()}
					onContextMenu={(event) => {
						event.preventDefault();
						props.onContextMenu([event.clientX, event.clientY]);
					}}
					onPointerDown={(event) => longPress.pointerDown(event)}
					onPointerMove={(event) => longPress.pointerMove(event)}
					onPointerUp={() => longPress.cancel()}
					onPointerCancel={() => longPress.cancel()}
					data-testid={`plan-slot-${props.slot}`}
				>
					<SlotShape />
					{props.carriesRainmaker || props.player.specialActive ? (
						<span class={styles.inSpecial}>
							{props.carriesRainmaker ? (
								<img
									src={plannerRainmakerUrl()}
									alt={t("game-misc:MODE_LONG_RM")}
									title={t("game-misc:MODE_LONG_RM")}
									width={BIG_IMAGE_SIZE}
									height={BIG_IMAGE_SIZE}
									data-testid={`plan-slot-${props.slot}-rainmaker`}
								/>
							) : (
								<SpecialWeaponImage
									specialWeaponId={
										mainWeaponParams(props.player.weaponId).specialWeaponId
									}
									size={BIG_IMAGE_SIZE}
								/>
							)}
							<WeaponImage
								weaponSplId={props.player.weaponId}
								variant="badge"
								size={22}
								class={styles.specialWeaponBadge}
							/>
						</span>
					) : (
						<WeaponImage
							weaponSplId={props.player.weaponId}
							variant="badge"
							size={40}
						/>
					)}
					{props.player.status === "dead" ? (
						<X class={styles.deadCross} aria-label={t("plans:status.dead")} />
					) : null}
				</button>
				{badgeStatus() ? (
					<StatusBadge
						status={badgeStatus()!}
						title={t(`plans:status.${badgeStatus()!}`)}
					/>
				) : null}
				{props.ridesTower ? (
					<span
						class={`${styles.badge} ${styles.towerBadge}`}
						title={t("plans:ridesTower")}
						data-testid={`plan-slot-${props.slot}-tower`}
					>
						<img src={anchorUrl} alt="" class={styles.towerBadgeIcon} />
					</span>
				) : null}
				{props.player.hidden ? (
					<span
						class={`${styles.badge} ${styles.hiddenBadge}`}
						title={t("plans:hidden")}
					>
						<EyeOff class={styles.badgeIcon} />
					</span>
				) : null}
				<button
					type="button"
					class={styles.removeButton}
					onClick={() => props.onRemove()}
					aria-label={t("plans:removePlayer")}
					title={t("plans:removePlayer")}
					data-testid={`plan-slot-${props.slot}-remove`}
				>
					<X />
				</button>
			</div>
			{/* a label changed elsewhere (undo) gives a fresh field showing it */}
			<For each={[props.player.label]}>
				{(label) => (
					<LabelInput
						slot={props.slot}
						label={label}
						onLabelChange={props.onLabelChange}
						labelInputs={props.labelInputs}
					/>
				)}
			</For>
		</>
	);
}

function LabelInput(props: {
	slot: SlotIndex;
	label: string;
	onLabelChange: (label: string) => void;
	labelInputs: Map<SlotIndex, HTMLInputElement>;
}) {
	const { t } = useTranslation(["plans", "common"]);
	let input!: HTMLInputElement;

	onSettled(() => {
		const registered = input;
		const slot = props.slot;
		props.labelInputs.set(slot, registered);

		return () => {
			if (props.labelInputs.get(slot) === registered) {
				props.labelInputs.delete(slot);
			}
		};
	});

	return (
		<input
			ref={input}
			class={styles.label}
			defaultValue={props.label}
			maxlength={PLAYER_LABEL_MAX_LENGTH}
			placeholder={t("plans:playerLabel")}
			aria-label={t("plans:playerLabel")}
			onBlur={(event) => {
				const label = event.currentTarget.value.trim();
				if (label !== props.label) props.onLabelChange(label);
			}}
			onKeyDown={(event) => {
				if (isComposing(event)) return;

				if (event.key === "Escape") {
					event.currentTarget.value = props.label;
				}
				if (event.key === "Enter" || event.key === "Escape") {
					event.currentTarget.blur();
				}
			}}
			data-testid={`plan-slot-${props.slot}-label`}
		/>
	);
}

function StatusBadge(props: {
	status: keyof typeof STATUS_BADGE_ICONS;
	title: string;
}) {
	const Icon = dynamic(() => STATUS_BADGE_ICONS[props.status]);

	return (
		<span class={styles.badge} title={props.title}>
			<Icon class={styles.badgeIcon} />
		</span>
	);
}

function SlotShape() {
	return (
		<svg
			class={styles.slotShape}
			viewBox={`0 0 ${SLOT_SHAPE.width} ${SLOT_SHAPE.height}`}
			aria-hidden="true"
		>
			<path class={styles.slotOutline} d={SLOT_OUTLINE_PATH} />
			<path class={styles.slotTeamBar} d={SLOT_TEAM_BAR_PATH} />
		</svg>
	);
}

/** An SVG path around the corners, each rounded off by a curve starting `radius` before it. */
function roundedPolygonPath(
	corners: Array<{ corner: [number, number]; radius: number }>,
) {
	const segments = corners.map(({ corner, radius }, index) => {
		const previous = corners.at(index - 1)!.corner;
		const next = corners[(index + 1) % corners.length].corner;
		const from = towards(corner, previous, radius);
		const to = towards(corner, next, radius);
		return `${index === 0 ? "M" : "L"} ${from} Q ${corner.join(" ")} ${to}`;
	});

	return `${segments.join(" ")} Z`;
}

function towards(
	[x, y]: [number, number],
	[targetX, targetY]: [number, number],
	distance: number,
) {
	const length = Math.hypot(targetX - x, targetY - y);
	const round = (value: number) => Number(value.toFixed(2));

	return `${round(x + ((targetX - x) / length) * distance)} ${round(y + ((targetY - y) / length) * distance)}`;
}
