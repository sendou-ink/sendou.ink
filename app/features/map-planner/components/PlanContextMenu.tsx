import {
	ArrowLeftRight,
	BringToFront,
	ChevronsUp,
	Circle,
	CircleOff,
	Copy,
	Eye,
	EyeOff,
	Pencil,
	Radius,
	Repeat,
	SendToBack,
	Trash2,
	User,
	Waves,
	X,
} from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import {
	SendouContextMenu,
	SendouMenuItem,
	SendouMenuSection,
} from "~/components/elements/Menu";
import { SpecialWeaponImage, SubWeaponImage } from "~/components/Image";
import type { ContextMenuTarget } from "../canvas/PlanCanvas";
import * as PlanCommands from "../core/PlanCommands";
import {
	MAX_TABS,
	PLAYER_STATUSES,
	type Plan,
	type PlanDocument,
	type PlayerStatus,
	type Point,
	rainmakerCarrier,
	type SlotIndex,
	type TeamIndex,
	towerRiders,
} from "../core/PlanDocument";
import type { PlanEditor } from "../core/PlanEditor";
import * as PlanKit from "../core/PlanKit";
import type { PlanOperation } from "../core/PlanOperation";
import * as PlanTabs from "../core/PlanTabs";
import { plannerRainmakerUrl } from "../plans-urls";
import anchorUrl from "../zone-anchor.png";

const ITEM_IMAGE_SIZE = 18;

const STATUS_ICONS: Record<PlayerStatus, React.ComponentType> = {
	normal: User,
	sharking: Waves,
	jumping: ChevronsUp,
	dead: X,
};

/** What a context menu of the planner is about: something on the map, or a tab of the tab bar. */
export type PlanContextMenuTarget =
	| ContextMenuTarget
	| { type: "tab"; id: string };

/** The menu of a player, a marker, drawings, a zone or a tab, opened by a right click or a long press on it or a player's slot. */
export function PlanContextMenu({
	editor,
	target,
	clientPoint,
	onClose,
	onSwitchWeapon,
	onRenameTab,
	towerPoint,
}: {
	editor: PlanEditor;
	target: PlanContextMenuTarget;
	clientPoint: Point;
	onClose: () => void;
	/** Opens the weapon picker of the slot. */
	onSwitchWeapon: (slot: SlotIndex) => void;
	/** Starts typing the name of the tab. */
	onRenameTab: (id: string) => void;
	/** Where the Tower Control tower stands on the map, `null` while it isn't shown. */
	towerPoint: () => Point | null;
}) {
	const plan = React.useSyncExternalStore(editor.subscribe, editor.getPlan);
	const document = React.useSyncExternalStore(
		editor.subscribe,
		editor.getDocument,
	);
	const point = { x: clientPoint[0], y: clientPoint[1] };

	if (target.type === "tab") {
		return (
			<TabMenu
				editor={editor}
				plan={plan}
				id={target.id}
				clientPoint={point}
				onClose={onClose}
				onRename={() => onRenameTab(target.id)}
			/>
		);
	}

	if (target.type === "drawings") {
		return (
			<DrawingsMenu
				editor={editor}
				document={document}
				ids={target.ids}
				clientPoint={point}
				onClose={onClose}
			/>
		);
	}

	if (target.type === "zone") {
		return (
			<ZoneMenu
				editor={editor}
				document={document}
				id={target.id}
				clientPoint={point}
				onClose={onClose}
			/>
		);
	}

	if (target.type === "marker") {
		return (
			<MarkerMenu
				editor={editor}
				document={document}
				id={target.id}
				clientPoint={point}
				onClose={onClose}
			/>
		);
	}

	return (
		<PlayerMenu
			editor={editor}
			document={document}
			slot={target.slot}
			clientPoint={point}
			onClose={onClose}
			onSwitchWeapon={onSwitchWeapon}
			towerPoint={towerPoint}
		/>
	);
}

function PlayerMenu({
	editor,
	document,
	slot,
	clientPoint,
	onClose,
	onSwitchWeapon,
	towerPoint,
}: {
	editor: PlanEditor;
	document: PlanDocument;
	slot: SlotIndex;
	clientPoint: { x: number; y: number };
	onClose: () => void;
	onSwitchWeapon: (slot: SlotIndex) => void;
	towerPoint: () => Point | null;
}) {
	const { t } = useTranslation(["plans", "common", "weapons"]);
	const player = document.slots[slot];
	if (!player) return null;

	const isOnMap = PlanCommands.isOnMap(document, slot);
	const carriesRainmaker = rainmakerCarrier(document) === slot;
	const ridesTower = towerRiders(document).includes(slot);
	const weaponName = t(`weapons:MAIN_${player.weaponId}`);
	const apply = (
		command: (document: PlanDocument, slot: SlotIndex) => PlanOperation[],
	) => editor.apply(command(editor.getDocument(), slot));

	return (
		<SendouContextMenu
			clientPoint={clientPoint}
			onClose={onClose}
			aria-label={weaponName}
			data-testid="plan-context-menu"
		>
			<SendouMenuSection
				headerText={
					player.label ? `${player.label} · ${weaponName}` : weaponName
				}
			>
				<SendouMenuItem
					icon={isOnMap ? <EyeOff /> : <Eye />}
					onAction={() => apply(PlanCommands.toggleHidden)}
					data-testid="plan-menu-hide"
				>
					{isOnMap ? t("common:actions.hide") : t("plans:menu.showOnMap")}
				</SendouMenuItem>
				<SendouMenuItem
					icon={<Radius />}
					isActive={player.radiusShown}
					onAction={() =>
						editor.apply({
							type: "updatePlayer",
							slot,
							patch: { radiusShown: !player.radiusShown },
						})
					}
					data-testid="plan-menu-radius"
				>
					{t("plans:menu.showRadius")}
				</SendouMenuItem>
				<SendouMenuItem
					icon={<Repeat />}
					onAction={() => apply(PlanCommands.switchKit)}
					data-testid="plan-menu-switch-kit"
				>
					{t("plans:menu.switchKit")}
				</SendouMenuItem>
				<SendouMenuItem
					icon={<ArrowLeftRight />}
					onAction={() => onSwitchWeapon(slot)}
					data-testid="plan-menu-switch-weapon"
				>
					{t("plans:menu.switchWeapon")}
				</SendouMenuItem>
			</SendouMenuSection>
			<SendouMenuSection headerText={t("plans:menu.status")}>
				{PLAYER_STATUSES.map((status) => {
					const Icon = STATUS_ICONS[status];

					return (
						<SendouMenuItem
							key={status}
							icon={<Icon />}
							isActive={player.status === status}
							onAction={() =>
								editor.apply(
									PlanCommands.setStatus(editor.getDocument(), slot, status),
								)
							}
							data-testid={`plan-menu-status-${status}`}
						>
							{t(`plans:status.${status}`)}
						</SendouMenuItem>
					);
				})}
			</SendouMenuSection>
			<SendouMenuSection>
				<SendouMenuItem
					icon={
						<SpecialWeaponImage
							specialWeaponId={PlanKit.specialOf(player.weaponId)}
							size={ITEM_IMAGE_SIZE}
						/>
					}
					isActive={player.specialActive}
					onAction={() => apply(PlanCommands.toggleSpecial)}
					data-testid="plan-menu-special"
				>
					{player.specialActive
						? t("plans:menu.endSpecial")
						: t("plans:menu.enableSpecial")}
				</SendouMenuItem>
				<SendouMenuItem
					icon={
						<SubWeaponImage
							subWeaponId={PlanKit.subOf(player.weaponId)}
							size={ITEM_IMAGE_SIZE}
						/>
					}
					isDisabled={!isOnMap}
					onAction={() => apply(PlanCommands.throwSub)}
					data-testid="plan-menu-throw-sub"
				>
					{t("plans:menu.throwSub")}
				</SendouMenuItem>
				{document.objective.mode === "RM" ? (
					<SendouMenuItem
						icon={
							<img
								src={plannerRainmakerUrl()}
								alt=""
								width={ITEM_IMAGE_SIZE}
								height={ITEM_IMAGE_SIZE}
							/>
						}
						isActive={carriesRainmaker}
						isDisabled={!isOnMap}
						onAction={() => apply(PlanCommands.toggleRainmaker)}
						data-testid="plan-menu-rainmaker"
					>
						{carriesRainmaker
							? t("plans:menu.dropRainmaker")
							: t("plans:menu.carryRainmaker")}
					</SendouMenuItem>
				) : null}
				{document.objective.mode === "TC" ? (
					<SendouMenuItem
						icon={<img src={anchorUrl} alt="" height={ITEM_IMAGE_SIZE} />}
						isActive={ridesTower}
						isDisabled={!isOnMap}
						onAction={() => {
							const tower = towerPoint();
							if (!tower) return;

							editor.apply(
								PlanCommands.toggleTowerRider(
									editor.getDocument(),
									slot,
									tower,
								),
							);
						}}
						data-testid="plan-menu-tower"
					>
						{ridesTower
							? t("plans:menu.leaveTower")
							: t("plans:menu.rideTower")}
					</SendouMenuItem>
				) : null}
			</SendouMenuSection>
		</SendouContextMenu>
	);
}

function MarkerMenu({
	editor,
	document,
	id,
	clientPoint,
	onClose,
}: {
	editor: PlanEditor;
	document: PlanDocument;
	id: string;
	clientPoint: { x: number; y: number };
	onClose: () => void;
}) {
	const { t } = useTranslation(["plans", "common", "weapons"]);
	const marker = document.markers.find((candidate) => candidate.id === id);
	const owner = marker ? document.slots[marker.owner] : null;
	if (!marker || !owner) return null;

	const name =
		marker.kind === "sub"
			? t(`weapons:SUB_${PlanKit.subOf(owner.weaponId)}`)
			: t(`weapons:SPECIAL_${PlanKit.specialOf(owner.weaponId)}`);

	return (
		<SendouContextMenu
			clientPoint={clientPoint}
			onClose={onClose}
			aria-label={name}
			data-testid="plan-context-menu"
		>
			<SendouMenuSection headerText={name}>
				<SendouMenuItem
					icon={<Trash2 />}
					isDestructive
					onAction={() => editor.apply({ type: "removeMarker", id })}
					data-testid="plan-menu-remove-marker"
				>
					{t("common:actions.remove")}
				</SendouMenuItem>
			</SendouMenuSection>
		</SendouContextMenu>
	);
}

function DrawingsMenu({
	editor,
	document,
	ids,
	clientPoint,
	onClose,
}: {
	editor: PlanEditor;
	document: PlanDocument;
	ids: string[];
	clientPoint: { x: number; y: number };
	onClose: () => void;
}) {
	const { t } = useTranslation(["plans", "common"]);
	const toFront = PlanCommands.reorderDrawings(document, ids, "front");
	const toBack = PlanCommands.reorderDrawings(document, ids, "back");

	return (
		<SendouContextMenu
			clientPoint={clientPoint}
			onClose={onClose}
			aria-label="Drawings"
			data-testid="plan-context-menu"
		>
			<SendouMenuSection>
				<SendouMenuItem
					icon={<BringToFront />}
					isDisabled={toFront.length === 0}
					onAction={() =>
						editor.apply(
							PlanCommands.reorderDrawings(editor.getDocument(), ids, "front"),
						)
					}
					data-testid="plan-menu-bring-to-front"
				>
					{t("plans:menu.bringToFront")}
				</SendouMenuItem>
				<SendouMenuItem
					icon={<SendToBack />}
					isDisabled={toBack.length === 0}
					onAction={() =>
						editor.apply(
							PlanCommands.reorderDrawings(editor.getDocument(), ids, "back"),
						)
					}
					data-testid="plan-menu-send-to-back"
				>
					{t("plans:menu.sendToBack")}
				</SendouMenuItem>
				<SendouMenuItem
					icon={<Trash2 />}
					isDestructive
					onAction={() =>
						editor.apply(PlanCommands.removeDrawings(editor.getDocument(), ids))
					}
					data-testid="plan-menu-delete-drawings"
				>
					{t("common:actions.delete")}
				</SendouMenuItem>
			</SendouMenuSection>
		</SendouContextMenu>
	);
}

function TabMenu({
	editor,
	plan,
	id,
	clientPoint,
	onClose,
	onRename,
}: {
	editor: PlanEditor;
	plan: Plan;
	id: string;
	clientPoint: { x: number; y: number };
	onClose: () => void;
	onRename: () => void;
}) {
	const { t } = useTranslation(["plans", "common"]);

	return (
		<SendouContextMenu
			clientPoint={clientPoint}
			onClose={onClose}
			aria-label="Tab"
			data-testid="plan-context-menu"
		>
			<SendouMenuSection>
				<SendouMenuItem
					icon={<Pencil />}
					onAction={onRename}
					data-testid="plan-menu-rename-tab"
				>
					{t("plans:tabs.rename")}
				</SendouMenuItem>
				<SendouMenuItem
					icon={<Copy />}
					isDisabled={plan.tabs.length >= MAX_TABS}
					onAction={() =>
						editor.applyToPlan(PlanTabs.addTab(editor.getPlan(), id))
					}
					data-testid="plan-menu-duplicate-tab"
				>
					{t("plans:tabs.duplicate")}
				</SendouMenuItem>
				<SendouMenuItem
					icon={<Trash2 />}
					isDestructive
					isDisabled={plan.tabs.length <= 1}
					onAction={() =>
						editor.applyToPlan(PlanTabs.removeTab(editor.getPlan(), id))
					}
					data-testid="plan-menu-delete-tab"
				>
					{t("plans:tabs.delete")}
				</SendouMenuItem>
			</SendouMenuSection>
		</SendouContextMenu>
	);
}

function ZoneMenu({
	editor,
	document,
	id,
	clientPoint,
	onClose,
}: {
	editor: PlanEditor;
	document: PlanDocument;
	id: string;
	clientPoint: { x: number; y: number };
	onClose: () => void;
}) {
	const { t } = useTranslation(["plans", "common"]);
	if (document.objective.mode !== "SZ") return null;

	const owner = document.objective.zones[id] ?? null;
	const setOwner = (team: TeamIndex | null) =>
		editor.apply(PlanCommands.setZoneOwner(editor.getDocument(), id, team));
	const teams = [
		{ team: 0, name: "teamA" },
		{ team: 1, name: "teamB" },
	] as const;

	return (
		<SendouContextMenu
			clientPoint={clientPoint}
			onClose={onClose}
			aria-label={t("plans:zone.title")}
			data-testid="plan-context-menu"
		>
			<SendouMenuSection headerText={t("plans:zone.title")}>
				<SendouMenuItem
					icon={<CircleOff />}
					isActive={owner === null}
					onAction={() => setOwner(null)}
					data-testid="plan-menu-zone-neutral"
				>
					{t("plans:zone.neutral")}
				</SendouMenuItem>
				{teams.map(({ team, name }) => {
					const color = document.teams[team].color;

					return (
						<SendouMenuItem
							key={team}
							icon={<Circle fill={color} color={color} />}
							isActive={owner === team}
							onAction={() => setOwner(team)}
							data-testid={`plan-menu-zone-${name}`}
						>
							{t(`plans:zone.${name}`)}
						</SendouMenuItem>
					);
				})}
			</SendouMenuSection>
		</SendouContextMenu>
	);
}
