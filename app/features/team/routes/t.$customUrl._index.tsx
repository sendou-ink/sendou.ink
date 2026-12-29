import { type Accessor, createSignal, For, onFlush, Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { SendouMenu, SendouMenuItem } from "~/components/elements/Menu";
import { SendouPopover } from "~/components/elements/Popover";
import { SendouSelect, SendouSelectItem } from "~/components/elements/Select";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { WeaponImage } from "~/components/Image";
import {
	CalendarDays,
	Crown,
	LogOut,
	Menu,
	SquarePen,
	Star,
	Swords,
	Trash2,
	Users,
	Wrench,
} from "~/components/icons/lucide";
import { Placement } from "~/components/Placement";
import { useUser } from "~/features/auth/core/user";
import {
	UserCard,
	useUserCardData,
} from "~/features/user-card/components/UserCard";
import { useUserCards } from "~/features/user-card/user-card-hooks";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission } from "~/modules/permissions/hooks";
import { invariant } from "~/utils/invariant";
import {
	editTeamPage,
	manageTeamRosterPage,
	teamResultsPage,
	teamSchedulePage,
} from "~/utils/urls";
import * as mutations from "../api/team-mutations";
import type { TeamData } from "../api/team-queries";
import type * as TeamRepository from "../TeamRepository.server";
import { useTeamData } from "../team-hooks";
import {
	getMemberRoleType,
	isTeamMember,
	isTeamOwner,
	resolveNewOwner,
} from "../team-utils";
import styles from "./t.$customUrl._index.module.css";

type Member = TeamRepository.findByCustomUrl["members"][number];

export default function TeamIndexPage() {
	const { t } = useTranslation(["team"]);
	const layoutData = useTeamData();
	const teamMutations = useTeamMutations();

	const members = () => layoutData().team.members;
	useUserCards(() => members().map((member) => member.id));
	const playerMembers = () =>
		members().filter((member) => getMemberRoleType(member) !== "OTHER");
	const otherMembers = () =>
		members().filter((member) => getMemberRoleType(member) === "OTHER");
	const showSections = () =>
		playerMembers().length > 0 && otherMembers().length > 0;

	const memberList = (list: Accessor<Member[]>) => (
		<For each={list()} keyed={(member) => member.id}>
			{(member) => (
				<>
					<MemberRow
						member={member()}
						number={members().findIndex((m) => m.id === member().id)}
					/>
					<MobileMemberCard member={member()} />
				</>
			)}
		</For>
	);

	return (
		<div class="stack lg">
			<ActionButtons mutations={teamMutations} />
			{layoutData().results ? (
				<ResultsBanner
					customUrl={layoutData().team.customUrl}
					results={layoutData().results!}
				/>
			) : null}
			{layoutData().team.bio ? (
				<article data-testid="team-bio">{layoutData().team.bio}</article>
			) : null}
			<Show
				when={showSections()}
				fallback={<div class="stack lg">{memberList(members)}</div>}
			>
				<SendouTabs keepPanelsMounted>
					<SendouTabList>
						<SendouTab
							id="players"
							icon={<Swords />}
							number={playerMembers().length}
						>
							{t("team:roster.sections.players")}
						</SendouTab>
						<SendouTab
							id="other"
							icon={<Wrench />}
							number={otherMembers().length}
						>
							{t("team:roster.sections.other")}
						</SendouTab>
					</SendouTabList>
					<SendouTabPanel id="players">
						<div class="stack lg">{memberList(playerMembers)}</div>
					</SendouTabPanel>
					<SendouTabPanel id="other">
						<div class="stack lg">{memberList(otherMembers)}</div>
					</SendouTabPanel>
				</SendouTabs>
			</Show>
		</div>
	);
}

// created by the page: leaving or transferring the team can unmount the menu once the data lands
function useTeamMutations() {
	return {
		leaveTeam: useMutation(mutations.leaveTeam),
		makeMainTeam: useMutation(mutations.makeMainTeam),
		deleteTeam: useMutation(mutations.deleteTeam),
		transferOwnership: useMutation(mutations.transferOwnership),
	};
}

type TeamMutations = ReturnType<typeof useTeamMutations>;

function ActionButtons(props: { mutations: TeamMutations }) {
	const { t } = useTranslation(["team"]);
	const user = useUser();
	const layoutData = useTeamData();
	const team = () => layoutData().team;
	const canManageRoster = useHasPermission(team, "MANAGE_ROSTER");
	const canEditTeam = useHasPermission(team, "EDIT");
	const isMember = () => isTeamMember({ user: user(), team: team() });

	return (
		<Show when={isMember() || canManageRoster() || canEditTeam()}>
			<div
				class={[
					styles.actionButtons,
					{ [styles.actionButtonsBesideAvatar]: Boolean(team().avatarUrl) },
				]}
			>
				{isMember() ? (
					<LinkButton
						size="small"
						to={teamSchedulePage(team().customUrl)}
						variant="outlined"
						prefetch="intent"
						preventScrollReset
						icon={<CalendarDays />}
						testId="team-schedule-button"
					>
						{t("team:actionButtons.schedule")}
					</LinkButton>
				) : null}
				{canManageRoster() ? (
					<LinkButton
						size="small"
						to={manageTeamRosterPage(team().customUrl)}
						variant="outlined"
						prefetch="intent"
						preventScrollReset
						icon={<Users />}
						testId="manage-roster-button"
					>
						{t("team:actionButtons.manageRoster")}
					</LinkButton>
				) : null}
				{canEditTeam() ? (
					<LinkButton
						size="small"
						to={editTeamPage(team().customUrl)}
						variant="outlined"
						prefetch="intent"
						preventScrollReset
						icon={<SquarePen />}
						testId="edit-team-button"
					>
						{t("team:actionButtons.editTeam")}
					</LinkButton>
				) : null}
				<TeamActionsMenu team={team()} mutations={props.mutations} />
			</div>
		</Show>
	);
}

function TeamActionsMenu(props: {
	team: TeamData["team"];
	mutations: TeamMutations;
}) {
	const { t } = useTranslation(["common", "team"]);
	const user = useUser();
	const [confirming, setConfirming] = createSignal<
		"LEAVE" | "DELETE" | "TRANSFER" | null
	>(null);

	const isMember = () => isTeamMember({ user: user(), team: props.team });
	const isMainTeam = () =>
		props.team.members.some(
			(member) => user()?.id === member.id && member.isMainTeam,
		);
	const showMainTeamIndicator = () => isMember() && isMainTeam();
	const canMakeMainTeam = () => isMember() && !isMainTeam();
	const canLeaveTeam = () => isMember() && props.team.members.length > 1;
	const canTransferOwnership = () =>
		isTeamOwner({ user: user(), team: props.team }) &&
		props.team.members.length > 1;
	const canDeleteTeam = useHasPermission(() => props.team, "DELETE");

	const submitAction = (
		mutation:
			| TeamMutations["leaveTeam"]
			| TeamMutations["makeMainTeam"]
			| TeamMutations["deleteTeam"],
	) => {
		onFlush(() => setConfirming(null));
		void mutation({ customUrl: props.team.customUrl });
	};

	return (
		<Show
			when={
				showMainTeamIndicator() ||
				canMakeMainTeam() ||
				canLeaveTeam() ||
				canDeleteTeam()
			}
		>
			<SendouMenu
				trigger={
					<SendouButton
						size="big"
						variant="minimal"
						icon={<Menu />}
						aria-label={t("team:actionButtons.teamActions")}
						testId="team-actions-menu-button"
					/>
				}
			>
				{showMainTeamIndicator() ? (
					<SendouMenuItem
						icon={<Star />}
						isActive
						isDisabled
						data-testid="main-team-indicator"
					>
						{t("team:actionButtons.mainTeam")}
					</SendouMenuItem>
				) : null}
				{canMakeMainTeam() ? (
					<SendouMenuItem
						icon={<Star />}
						onAction={() => submitAction(props.mutations.makeMainTeam)}
						data-testid="make-main-team-button"
					>
						{t("team:actionButtons.makeMainTeam")}
					</SendouMenuItem>
				) : null}
				{canLeaveTeam() ? (
					<SendouMenuItem
						icon={<LogOut />}
						onAction={() => setConfirming("LEAVE")}
						data-testid="leave-team-button"
					>
						{t("team:actionButtons.leaveTeam")}
					</SendouMenuItem>
				) : null}
				{canTransferOwnership() ? (
					<SendouMenuItem
						icon={<Crown />}
						onAction={() => setConfirming("TRANSFER")}
						data-testid="transfer-ownership-button"
					>
						{t("team:actionButtons.transferOwnership")}
					</SendouMenuItem>
				) : null}
				{canDeleteTeam() ? (
					<SendouMenuItem
						icon={<Trash2 />}
						isDestructive
						onAction={() => setConfirming("DELETE")}
						data-testid="delete-team-button"
					>
						{t("team:actionButtons.deleteTeam")}
					</SendouMenuItem>
				) : null}
			</SendouMenu>
			<SendouDialog
				isOpen={confirming() === "LEAVE"}
				onClose={() => setConfirming(null)}
				onOpenChange={() => setConfirming(null)}
				isDismissable
			>
				<ConfirmActionContent
					heading={t(
						isTeamOwner({ user: user(), team: props.team })
							? "team:leaveTeam.header.newOwner"
							: "team:leaveTeam.header",
						{
							teamName: props.team.name,
							newOwner: resolveNewOwner(props.team.members)?.username,
						},
					)}
					buttonText={t("team:actionButtons.leaveTeam.confirm")}
					onConfirm={() => submitAction(props.mutations.leaveTeam)}
				/>
			</SendouDialog>
			<SendouDialog
				isOpen={confirming() === "DELETE"}
				onClose={() => setConfirming(null)}
				onOpenChange={() => setConfirming(null)}
				isDismissable
			>
				<ConfirmActionContent
					heading={t("team:deleteTeam.header", { teamName: props.team.name })}
					buttonText={t("common:actions.delete")}
					onConfirm={() => submitAction(props.mutations.deleteTeam)}
				/>
			</SendouDialog>
			{canTransferOwnership() ? (
				<SendouDialog
					isOpen={confirming() === "TRANSFER"}
					onClose={() => setConfirming(null)}
					onOpenChange={() => setConfirming(null)}
					isDismissable
				>
					<TransferOwnershipContent
						team={props.team}
						mutations={props.mutations}
					/>
				</SendouDialog>
			) : null}
		</Show>
	);
}

function ConfirmActionContent(props: {
	heading: string;
	buttonText: string;
	onConfirm: () => void;
}) {
	return (
		<div class="stack md">
			<h2 class="text-md text-center">{props.heading}</h2>
			<div class="stack horizontal md justify-center mt-2">
				<SendouButton
					variant="destructive"
					onClick={() => props.onConfirm()}
					data-testid="confirm-button"
				>
					{props.buttonText}
				</SendouButton>
			</div>
		</div>
	);
}

function TransferOwnershipContent(props: {
	team: TeamData["team"];
	mutations: TeamMutations;
}) {
	const { t } = useTranslation(["team"]);
	const candidates = () =>
		props.team.members.filter((member) => !member.isOwner);
	const defaultNewOwnerId = () => {
		const defaultNewOwner = resolveNewOwner(props.team.members);
		invariant(defaultNewOwner, "Team has no member to transfer ownership to");
		return defaultNewOwner.id;
	};
	const [newOwnerUserId, setNewOwnerUserId] = createSignal(defaultNewOwnerId);

	return (
		<div class="stack md">
			<h2 class="text-md text-center">
				{t("team:transferOwnership.header", { teamName: props.team.name })}
			</h2>
			<p class="text-sm text-lighter">
				{t("team:transferOwnership.explanation")}
			</p>
			<SendouSelect
				label={t("team:transferOwnership.newOwner")}
				selectedKey={newOwnerUserId()}
				onSelectionChange={(key) => {
					if (key !== null) setNewOwnerUserId(Number(key));
				}}
				items={candidates()}
				data-testid="new-owner-select"
			>
				{(member: Member) => (
					<SendouSelectItem id={member.id} textValue={member.username}>
						{member.username}
					</SendouSelectItem>
				)}
			</SendouSelect>
			<div class="stack horizontal md justify-center mt-2">
				<SendouButton
					variant="destructive"
					onClick={() =>
						void props.mutations.transferOwnership({
							customUrl: props.team.customUrl,
							newOwnerUserId: newOwnerUserId(),
						})
					}
					isPending={props.mutations.transferOwnership.pending()}
					testId="confirm-transfer-ownership-button"
				>
					{t("team:transferOwnership.confirm")}
				</SendouButton>
			</div>
		</div>
	);
}

function ResultsBanner(props: {
	customUrl: string;
	results: NonNullable<TeamData["results"]>;
}) {
	const { t } = useTranslation(["team"]);

	return (
		<a class={styles.results} href={teamResultsPage(props.customUrl)} noscroll>
			<div>{t("team:results.view", { count: props.results.count })}</div>
			<ul class={styles.resultsPlacements}>
				<For
					each={props.results.placements}
					keyed={(result) => result.placement}
				>
					{(result) => (
						<li>
							<Placement placement={result().placement} />×{result().count}
						</li>
					)}
				</For>
			</ul>
		</a>
	);
}

function MemberRow(props: { member: Member; number: number }) {
	const cardData = useUserCardData(() => props.member.id);

	return (
		<div
			class={styles.member}
			data-testid={
				props.member.isOwner ? `member-owner-${props.member.id}` : undefined
			}
		>
			<MemberRoleLine
				member={props.member}
				class={styles.memberRole}
				roleTestId={`member-row-role-${props.number}`}
			/>
			<div class={styles.memberSection}>
				<UserCard userId={props.member.id}>
					<span class={styles.memberAvatarNameContainer}>
						<Avatar
							user={props.member}
							size="md"
							class={styles.memberAvatar}
							sentiment={cardData()?.privateNote?.sentiment}
							withStatus
						/>
						<span class="truncate">{props.member.username}</span>
					</span>
				</UserCard>
				<div class="stack horizontal md">
					<For
						each={props.member.weapons}
						keyed={(weapon) => weapon.weaponSplId}
					>
						{(weapon) => (
							<WeaponImage weapon={weapon()} width={48} height={48} />
						)}
					</For>
				</div>
			</div>
		</div>
	);
}

function MobileMemberCard(props: { member: Member }) {
	const cardData = useUserCardData(() => props.member.id);

	return (
		<div class={styles.memberCardContainer}>
			<div class={styles.memberCard}>
				<UserCard userId={props.member.id}>
					<span class={styles.memberCardUser}>
						<Avatar
							user={props.member}
							size="md"
							sentiment={cardData()?.privateNote?.sentiment}
							withStatus
						/>
						<span class={styles.memberCardName}>{props.member.username}</span>
					</span>
				</UserCard>
				{props.member.weapons.length > 0 ? (
					<div class="stack horizontal md">
						<For
							each={props.member.weapons}
							keyed={(weapon) => weapon.weaponSplId}
						>
							{(weapon) => (
								<WeaponImage weapon={weapon()} width={32} height={32} />
							)}
						</For>
					</div>
				) : null}
			</div>
			<MemberRoleLine member={props.member} class={styles.memberRoleMobile} />
		</div>
	);
}

function MemberRoleLine(props: {
	member: Member;
	class: string;
	roleTestId?: string;
}) {
	const { t } = useTranslation(["team"]);

	const roleText = () =>
		props.member.customRole ||
		(props.member.role ? t(`team:roles.${props.member.role}`) : null);

	return (
		<Show when={props.member.isOwner || roleText()}>
			<span class={props.class}>
				{props.member.isOwner ? (
					<SendouPopover
						trigger={
							<SendouButton
								size="miniscule"
								variant="minimal"
								icon={<Crown class="text-theme" />}
								aria-label={t("team:owner")}
								testId="owner-crown-button"
							/>
						}
					>
						<span class="text-xs">{t("team:owner.explanation")}</span>
					</SendouPopover>
				) : null}
				{roleText() ? (
					<span data-testid={props.roleTestId}>{roleText()}</span>
				) : null}
			</span>
		</Show>
	);
}
