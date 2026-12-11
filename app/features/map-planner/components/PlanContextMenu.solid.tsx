// twin-of: PlanContextMenu.tsx@f73109f15ea4
import { Match, Show, Switch } from "solid-js";
import {
	SendouContextMenu,
	SendouMenuItem,
	SendouMenuSection,
} from "~/components/elements/Menu";
import { SpecialWeaponImage, SubWeaponImage } from "~/components/Image";
import {
	ArrowLeftRight,
	BringToFront,
	ChevronsUp,
	Circle,
	CircleOff,
	Copy,
	Eye,
	EyeOff,
	type LucideIcon,
	Pencil,
	Radius,
	Repeat,
	SendToBack,
	Trash2,
	User,
	Waves,
	X,
} from "~/components/icons/lucide";
import { useExternalStore } from "~/hooks/useExternalStore";
import { useTranslation } from "~/modules/i18n/useTranslation";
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

const STATUS_ICONS: Record<PlayerStatus, LucideIcon> = {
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
export function PlanContextMenu(props: {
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
	const editor = props.editor;
	const plan = useExternalStore(
		editor.subscribe,
		editor.getPlan,
		editor.getPlan,
	);
	const document = useExternalStore(
		editor.subscribe,
		editor.getDocument,
		editor.getDocument,
	);
	const point = () => ({ x: props.clientPoint[0], y: props.clientPoint[1] });
	const target = () => props.target;

	return (
		<Switch>
			<Match when={narrow(target(), "tab")}>
				{(tab) => (
					<TabMenu
						editor={editor}
						plan={plan()}
						id={tab().id}
						clientPoint={point()}
						onClose={props.onClose}
						onRename={() => props.onRenameTab(tab().id)}
					/>
				)}
			</Match>
			<Match when={narrow(target(), "drawings")}>
				{(drawings) => (
					<DrawingsMenu
						editor={editor}
						document={document()}
						ids={drawings().ids}
						clientPoint={point()}
						onClose={props.onClose}
					/>
				)}
			</Match>
			<Match when={narrow(target(), "zone")}>
				{(zone) => (
					<ZoneMenu
						editor={editor}
						document={document()}
						id={zone().id}
						clientPoint={point()}
						onClose={props.onClose}
					/>
				)}
			</Match>
			<Match when={narrow(target(), "marker")}>
				{(marker) => (
					<MarkerMenu
						editor={editor}
						document={document()}
						id={marker().id}
						clientPoint={point()}
						onClose={props.onClose}
					/>
				)}
			</Match>
			<Match when={narrow(target(), "player")}>
				{(player) => (
					<PlayerMenu
						editor={editor}
						document={document()}
						slot={player().slot}
						clientPoint={point()}
						onClose={props.onClose}
						onSwitchWeapon={props.onSwitchWeapon}
						towerPoint={props.towerPoint}
					/>
				)}
			</Match>
		</Switch>
	);
}

function narrow<Type extends PlanContextMenuTarget["type"]>(
	target: PlanContextMenuTarget,
	type: Type,
) {
	return target.type === type
		? (target as Extract<PlanContextMenuTarget, { type: Type }>)
		: null;
}

function PlayerMenu(props: {
	editor: PlanEditor;
	document: PlanDocument;
	slot: SlotIndex;
	clientPoint: { x: number; y: number };
	onClose: () => void;
	onSwitchWeapon: (slot: SlotIndex) => void;
	towerPoint: () => Point | null;
}) {
	const { t } = useTranslation(["plans", "common", "weapons"]);
	const editor = props.editor;

	return (
		<Show when={props.document.slots[props.slot]}>
			{(player) => {
				const isOnMap = () => PlanCommands.isOnMap(props.document, props.slot);
				const carriesRainmaker = () =>
					rainmakerCarrier(props.document) === props.slot;
				const ridesTower = () =>
					towerRiders(props.document).includes(props.slot);
				const weaponName = () => t(`weapons:MAIN_${player().weaponId}`);
				const apply = (
					command: (document: PlanDocument, slot: SlotIndex) => PlanOperation[],
				) => editor.apply(command(editor.getDocument(), props.slot));

				return (
					<SendouContextMenu
						clientPoint={props.clientPoint}
						onClose={props.onClose}
						aria-label={weaponName()}
						data-testid="plan-context-menu"
					>
						<SendouMenuSection
							headerText={
								player().label
									? `${player().label} · ${weaponName()}`
									: weaponName()
							}
						>
							<SendouMenuItem
								icon={isOnMap() ? <EyeOff /> : <Eye />}
								onAction={() => apply(PlanCommands.toggleHidden)}
								data-testid="plan-menu-hide"
							>
								{isOnMap()
									? t("common:actions.hide")
									: t("plans:menu.showOnMap")}
							</SendouMenuItem>
							<SendouMenuItem
								icon={<Radius />}
								isActive={player().radiusShown}
								onAction={() =>
									editor.apply({
										type: "updatePlayer",
										slot: props.slot,
										patch: { radiusShown: !player().radiusShown },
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
								onAction={() => props.onSwitchWeapon(props.slot)}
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
										icon={<Icon />}
										isActive={player().status === status}
										onAction={() =>
											editor.apply(
												PlanCommands.setStatus(
													editor.getDocument(),
													props.slot,
													status,
												),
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
										specialWeaponId={PlanKit.specialOf(player().weaponId)}
										size={ITEM_IMAGE_SIZE}
									/>
								}
								isActive={player().specialActive}
								onAction={() => apply(PlanCommands.toggleSpecial)}
								data-testid="plan-menu-special"
							>
								{player().specialActive
									? t("plans:menu.endSpecial")
									: t("plans:menu.enableSpecial")}
							</SendouMenuItem>
							<SendouMenuItem
								icon={
									<SubWeaponImage
										subWeaponId={PlanKit.subOf(player().weaponId)}
										size={ITEM_IMAGE_SIZE}
									/>
								}
								isDisabled={!isOnMap()}
								onAction={() => apply(PlanCommands.throwSub)}
								data-testid="plan-menu-throw-sub"
							>
								{t("plans:menu.throwSub")}
							</SendouMenuItem>
							{props.document.objective.mode === "RM" ? (
								<SendouMenuItem
									icon={
										<img
											src={plannerRainmakerUrl()}
											alt=""
											width={ITEM_IMAGE_SIZE}
											height={ITEM_IMAGE_SIZE}
										/>
									}
									isActive={carriesRainmaker()}
									isDisabled={!isOnMap()}
									onAction={() => apply(PlanCommands.toggleRainmaker)}
									data-testid="plan-menu-rainmaker"
								>
									{carriesRainmaker()
										? t("plans:menu.dropRainmaker")
										: t("plans:menu.carryRainmaker")}
								</SendouMenuItem>
							) : null}
							{props.document.objective.mode === "TC" ? (
								<SendouMenuItem
									icon={<img src={anchorUrl} alt="" height={ITEM_IMAGE_SIZE} />}
									isActive={ridesTower()}
									isDisabled={!isOnMap()}
									onAction={() => {
										const tower = props.towerPoint();
										if (!tower) return;

										editor.apply(
											PlanCommands.toggleTowerRider(
												editor.getDocument(),
												props.slot,
												tower,
											),
										);
									}}
									data-testid="plan-menu-tower"
								>
									{ridesTower()
										? t("plans:menu.leaveTower")
										: t("plans:menu.rideTower")}
								</SendouMenuItem>
							) : null}
						</SendouMenuSection>
					</SendouContextMenu>
				);
			}}
		</Show>
	);
}

function MarkerMenu(props: {
	editor: PlanEditor;
	document: PlanDocument;
	id: string;
	clientPoint: { x: number; y: number };
	onClose: () => void;
}) {
	const { t } = useTranslation(["plans", "common", "weapons"]);
	const marker = () =>
		props.document.markers.find((candidate) => candidate.id === props.id);
	const owner = () => {
		const found = marker();
		return found ? props.document.slots[found.owner] : null;
	};
	const shown = () => {
		const found = marker();
		const foundOwner = owner();
		return found && foundOwner ? { marker: found, owner: foundOwner } : null;
	};

	return (
		<Show when={shown()}>
			{(menu) => {
				const name = () =>
					menu().marker.kind === "sub"
						? t(`weapons:SUB_${PlanKit.subOf(menu().owner.weaponId)}`)
						: t(`weapons:SPECIAL_${PlanKit.specialOf(menu().owner.weaponId)}`);

				return (
					<SendouContextMenu
						clientPoint={props.clientPoint}
						onClose={props.onClose}
						aria-label={name()}
						data-testid="plan-context-menu"
					>
						<SendouMenuSection headerText={name()}>
							<SendouMenuItem
								icon={<Trash2 />}
								isDestructive
								onAction={() =>
									props.editor.apply({ type: "removeMarker", id: props.id })
								}
								data-testid="plan-menu-remove-marker"
							>
								{t("common:actions.remove")}
							</SendouMenuItem>
						</SendouMenuSection>
					</SendouContextMenu>
				);
			}}
		</Show>
	);
}

function DrawingsMenu(props: {
	editor: PlanEditor;
	document: PlanDocument;
	ids: string[];
	clientPoint: { x: number; y: number };
	onClose: () => void;
}) {
	const { t } = useTranslation(["plans", "common"]);
	const editor = props.editor;
	const toFront = () =>
		PlanCommands.reorderDrawings(props.document, props.ids, "front");
	const toBack = () =>
		PlanCommands.reorderDrawings(props.document, props.ids, "back");

	return (
		<SendouContextMenu
			clientPoint={props.clientPoint}
			onClose={props.onClose}
			aria-label="Drawings"
			data-testid="plan-context-menu"
		>
			<SendouMenuSection>
				<SendouMenuItem
					icon={<BringToFront />}
					isDisabled={toFront().length === 0}
					onAction={() =>
						editor.apply(
							PlanCommands.reorderDrawings(
								editor.getDocument(),
								props.ids,
								"front",
							),
						)
					}
					data-testid="plan-menu-bring-to-front"
				>
					{t("plans:menu.bringToFront")}
				</SendouMenuItem>
				<SendouMenuItem
					icon={<SendToBack />}
					isDisabled={toBack().length === 0}
					onAction={() =>
						editor.apply(
							PlanCommands.reorderDrawings(
								editor.getDocument(),
								props.ids,
								"back",
							),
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
						editor.apply(
							PlanCommands.removeDrawings(editor.getDocument(), props.ids),
						)
					}
					data-testid="plan-menu-delete-drawings"
				>
					{t("common:actions.delete")}
				</SendouMenuItem>
			</SendouMenuSection>
		</SendouContextMenu>
	);
}

function TabMenu(props: {
	editor: PlanEditor;
	plan: Plan;
	id: string;
	clientPoint: { x: number; y: number };
	onClose: () => void;
	onRename: () => void;
}) {
	const { t } = useTranslation(["plans", "common"]);
	const editor = props.editor;

	return (
		<SendouContextMenu
			clientPoint={props.clientPoint}
			onClose={props.onClose}
			aria-label="Tab"
			data-testid="plan-context-menu"
		>
			<SendouMenuSection>
				<SendouMenuItem
					icon={<Pencil />}
					onAction={() => props.onRename()}
					data-testid="plan-menu-rename-tab"
				>
					{t("plans:tabs.rename")}
				</SendouMenuItem>
				<SendouMenuItem
					icon={<Copy />}
					isDisabled={props.plan.tabs.length >= MAX_TABS}
					onAction={() =>
						editor.applyToPlan(PlanTabs.addTab(editor.getPlan(), props.id))
					}
					data-testid="plan-menu-duplicate-tab"
				>
					{t("plans:tabs.duplicate")}
				</SendouMenuItem>
				<SendouMenuItem
					icon={<Trash2 />}
					isDestructive
					isDisabled={props.plan.tabs.length <= 1}
					onAction={() =>
						editor.applyToPlan(PlanTabs.removeTab(editor.getPlan(), props.id))
					}
					data-testid="plan-menu-delete-tab"
				>
					{t("plans:tabs.delete")}
				</SendouMenuItem>
			</SendouMenuSection>
		</SendouContextMenu>
	);
}

function ZoneMenu(props: {
	editor: PlanEditor;
	document: PlanDocument;
	id: string;
	clientPoint: { x: number; y: number };
	onClose: () => void;
}) {
	const { t } = useTranslation(["plans", "common"]);
	const editor = props.editor;
	const objective = () =>
		props.document.objective.mode === "SZ" ? props.document.objective : null;
	const teams = [
		{ team: 0, name: "teamA" },
		{ team: 1, name: "teamB" },
	] as const;

	return (
		<Show when={objective()}>
			{(zones) => {
				const owner = () => zones().zones[props.id] ?? null;
				const setOwner = (team: TeamIndex | null) =>
					editor.apply(
						PlanCommands.setZoneOwner(editor.getDocument(), props.id, team),
					);

				return (
					<SendouContextMenu
						clientPoint={props.clientPoint}
						onClose={props.onClose}
						aria-label={t("plans:zone.title")}
						data-testid="plan-context-menu"
					>
						<SendouMenuSection headerText={t("plans:zone.title")}>
							<SendouMenuItem
								icon={<CircleOff />}
								isActive={owner() === null}
								onAction={() => setOwner(null)}
								data-testid="plan-menu-zone-neutral"
							>
								{t("plans:zone.neutral")}
							</SendouMenuItem>
							{teams.map(({ team, name }) => {
								const color = () => props.document.teams[team].color;

								return (
									<SendouMenuItem
										icon={<Circle fill={color()} color={color()} />}
										isActive={owner() === team}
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
			}}
		</Show>
	);
}
