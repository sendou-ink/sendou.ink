import { dynamic } from "@solidjs/web";
import {
	createEffect,
	createOptimistic,
	createSignal,
	For,
	Show,
} from "solid-js";
import { Avatar } from "~/components/Avatar";
import { Divider } from "~/components/Divider";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { SendouSwitch } from "~/components/elements/Switch";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Image, WeaponImage } from "~/components/Image";
import {
	Edit,
	Mic,
	Star,
	Trash,
	Volume2,
	VolumeX,
} from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import { useTournament } from "~/features/tournament/tournament-context";
import {
	UserCard,
	useUserCardData,
} from "~/features/user-card/components/UserCard";
import { SendouForm } from "~/form/SendouForm";
import { useMutation } from "~/hooks/useMutation";
import type { UnifiedLanguageCode } from "~/modules/i18n/config";
import { languagesUnified } from "~/modules/i18n/config";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { useHasPermission } from "~/modules/permissions/hooks";
import { navIconUrl } from "~/utils/urls";
import * as mutations from "../api/tournament-lfg-mutations";
import { useLfgPage } from "../tournament-lfg-context";
import { updateGroupFormSchema } from "../tournament-lfg-schemas";
import styles from "./LFGGroupCard.module.css";

export type LFGGroupMember = {
	id: number;
	username: string;
	avatar: string | null;
	customUrl: string | null;
	languages: UnifiedLanguageCode[];
	vc: "YES" | "NO" | "LISTEN_ONLY" | null;
	role: "OWNER" | "MANAGER" | "REGULAR";
	isStayAsSub: boolean;
	weapons: Array<{
		weaponSplId: MainWeaponId;
		isFavorite: boolean;
		isTenStar: boolean;
	}> | null;
	plusTier: number | null;
};

/** A group in the queue. */
export type LFGGroup = {
	id: number;
	isPlaceholder: boolean;
	teamName: string | null;
	teamAvatarUrl: string | null;
	note: string | null;
	members: LFGGroupMember[];
	permissions: {
		MANAGE_INVITATIONS: number[];
		MANAGE_ROLES: number[];
		EDIT_NOTE: number[];
		STOP_LOOKING: number[];
	};
};

/** The user's registered team while it isn't in the queue. */
export type LFGOwnTeam = Omit<LFGGroup, "permissions"> & {
	usersRole: LFGGroupMember["role"] | null;
};

export function LFGGroupCard(props: {
	group: LFGGroup | LFGOwnTeam;
	action?: "LIKE" | "UNLIKE" | "ACCEPT";
	ownGroup?: LFGGroup;
}) {
	const { t } = useTranslation(["common", "q"]);
	const user = useUser();
	const tournament = useTournament();
	const { mutations: pageMutations } = useLfgPage();

	const isOwnGroup = () => props.group.id === props.ownGroup?.id;
	const canManageInvitations = useHasPermission(
		() => props.ownGroup,
		"MANAGE_INVITATIONS",
	);
	const canManageRoles = useHasPermission(() => props.ownGroup, "MANAGE_ROLES");
	const canEditNote = useHasPermission(() => props.ownGroup, "EDIT_NOTE");
	const showActions = () => isOwnGroup() && canManageRoles();

	const currentMember = () => {
		const loggedInUser = user();
		return loggedInUser
			? props.group.members.find((m) => m.id === loggedInUser.id)
			: undefined;
	};

	const showOrganizerDelete = () =>
		!currentMember() && tournament().isOrganizer(user());

	return (
		<section
			class={styles.group}
			data-testid="lfg-group-card"
			data-flip-id={isOwnGroup() ? undefined : props.group.id}
		>
			{props.group.teamName ? (
				<Divider smallText class={styles.teamHeader}>
					{props.group.teamAvatarUrl ? (
						<Avatar size="xxs" url={props.group.teamAvatarUrl} />
					) : null}
					<div class={styles.teamName}>{props.group.teamName}</div>
				</Divider>
			) : null}
			<div class="stack md">
				<For each={props.group.members} keyed={(member) => member.id}>
					{(member) => (
						<LFGGroupMemberRow
							member={member()}
							showActions={showActions()}
							isOwnGroup={isOwnGroup()}
						/>
					)}
				</For>
			</div>
			{isOwnGroup() ? (
				<LFGOwnGroupControls
					note={props.group.note}
					editable={canEditNote()}
					isStayAsSub={currentMember()?.isStayAsSub ?? false}
					memberCount={props.group.members.length}
				/>
			) : props.group.note ? (
				<div class="text-lighter text-center text-xs mt-1">
					{props.group.note}
				</div>
			) : null}
			<Show when={canManageInvitations() ? props.action : undefined}>
				{(action) => {
					const mutation = () =>
						action() === "LIKE"
							? pageMutations.likeGroup
							: action() === "ACCEPT"
								? pageMutations.acceptGroup
								: pageMutations.unlikeGroup;

					return (
						<div class="stack items-center">
							<SendouButton
								size="small"
								variant={action() === "UNLIKE" ? "destructive" : "outlined"}
								isPending={mutation().isPendingFor(props.group.id)}
								onClick={() =>
									void mutation()(props.group.id, {
										tournamentId: tournament().ctx.id,
										targetTeamId: props.group.id,
									})
								}
							>
								{action() === "LIKE"
									? t("q:looking.groups.actions.invite")
									: action() === "ACCEPT"
										? t("common:actions.accept")
										: t("q:looking.groups.actions.undo")}
							</SendouButton>
						</div>
					);
				}}
			</Show>
			{showOrganizerDelete() ? (
				<LFGOrganizerGroupRemover group={props.group} />
			) : null}
		</section>
	);
}

function LFGOrganizerGroupRemover(props: { group: LFGGroup | LFGOwnTeam }) {
	const { t } = useTranslation(["common", "q"]);
	const tournament = useTournament();
	const { mutations: pageMutations } = useLfgPage();

	const targetUserId = () =>
		(
			props.group.members.find((m) => m.role === "OWNER") ??
			props.group.members[0]
		)?.id;

	return (
		<Show when={targetUserId()}>
			{(userId) => (
				<div class="stack items-center">
					<FormWithConfirm
						dialogHeading={t(
							"q:looking.groups.actions.organizerRemove.confirm",
							{
								name: props.group.teamName ?? props.group.members[0]?.username,
							},
						)}
						submitButtonText={t("common:actions.delete")}
						onConfirm={() =>
							void pageMutations.deleteGroup({
								tournamentId: tournament().ctx.id,
								userId: userId(),
							})
						}
					>
						<SendouButton
							variant="minimal-destructive"
							size="small"
							icon={<Trash />}
						>
							{t("common:actions.delete")}
						</SendouButton>
					</FormWithConfirm>
				</div>
			)}
		</Show>
	);
}

function LFGGroupMemberRow(props: {
	member: LFGGroupMember;
	showActions: boolean;
	isOwnGroup: boolean;
}) {
	const cardData = useUserCardData(() => props.member.id);

	return (
		<div class="stack xxs">
			<div class={styles.member}>
				<div class="text-main-forced stack xs horizontal items-center">
					<UserCard userId={props.member.id} withMutualFriends>
						<span class="stack xs horizontal items-center">
							<Avatar
								user={props.member}
								size="xs"
								sentiment={cardData()?.privateNote?.sentiment}
								withStatus
							/>
							<span class={`${styles.name} truncate`}>
								{props.member.username}
							</span>
						</span>
					</UserCard>
				</div>
				<div class="ml-auto stack horizontal sm items-center">
					<LFGMemberRoleManager
						member={props.member}
						showActions={props.showActions}
					/>
				</div>
			</div>
			<div class="stack horizontal justify-between">
				<div class="stack horizontal items-center xxs">
					{props.member.vc ? (
						<div class={styles.extraInfo}>
							<LFGVoiceChatInfo member={props.member} />
						</div>
					) : null}
					{props.member.plusTier ? (
						<div class={styles.extraInfo}>
							<Image path={navIconUrl("plus")} width={20} height={20} alt="" />
							{props.member.plusTier}
						</div>
					) : null}
				</div>
				<Show
					when={
						props.member.weapons && props.member.weapons.length > 0
							? props.member.weapons
							: null
					}
				>
					{(weapons) => (
						<div class={styles.extraInfo}>
							<For each={weapons()}>
								{(weapon) => <WeaponImage weapon={weapon} size={26} />}
							</For>
						</div>
					)}
				</Show>
			</div>
		</div>
	);
}

function LFGOwnGroupControls(props: {
	note: string | null;
	editable: boolean;
	isStayAsSub: boolean;
	memberCount: number;
}) {
	const { t } = useTranslation(["q"]);
	const [editing, setEditing] = createSignal(false);

	// a saved note remounts the controls in React (keyed by the note), closing the form
	createEffect(
		() => props.note,
		() => {
			setEditing(false);
		},
		{ defer: true },
	);

	return (
		<Show
			when={!editing()}
			fallback={
				<LFGEditGroupForm
					note={props.note}
					stopEditing={() => setEditing(false)}
				/>
			}
		>
			<div class="stack sm">
				{props.note ? (
					<div class="text-lighter text-center text-xs">{props.note}</div>
				) : null}
				<div class="stack horizontal sm items-center">
					{props.memberCount === 1 ? (
						<LFGStayAsSubSwitch isStayAsSub={props.isStayAsSub} />
					) : null}
					{props.editable ? (
						<SendouButton
							size="miniscule"
							variant="outlined"
							icon={<Edit />}
							onClick={() => setEditing(true)}
							class="ml-auto"
						>
							{props.note
								? t("q:looking.groups.editNote")
								: t("q:looking.groups.addNote")}
						</SendouButton>
					) : null}
				</div>
			</div>
		</Show>
	);
}

/** Changes the sub preference in place so the group keeps its spot in the list. */
function LFGStayAsSubSwitch(props: { isStayAsSub: boolean }) {
	const { t } = useTranslation(["forms"]);
	const tournament = useTournament();
	const [submittedStayAsSub, setSubmittedStayAsSub] = createOptimistic<
		boolean | null
	>(null);
	const saveStayAsSub = useMutation((stayAsSub: boolean) => {
		setSubmittedStayAsSub(stayAsSub);

		return mutations.setStayAsSub({
			tournamentId: tournament().ctx.id,
			stayAsSub,
		});
	});

	return (
		<SendouSwitch
			size="small"
			data-testid="stay-as-sub-switch"
			isSelected={submittedStayAsSub() ?? props.isStayAsSub}
			onChange={(stayAsSub) => void saveStayAsSub(stayAsSub)}
		>
			{t("forms:labels.stayAsSub")}
		</SendouSwitch>
	);
}

function LFGEditGroupForm(props: {
	note: string | null;
	stopEditing: () => void;
}) {
	const { t } = useTranslation(["common"]);
	const tournament = useTournament();

	return (
		<SendouForm
			schema={updateGroupFormSchema}
			mutation={mutations.updateGroupNote}
			defaultValues={{
				tournamentId: tournament().ctx.id,
				note: props.note ?? undefined,
			}}
			submitButtonText={t("common:actions.save")}
			secondarySubmit={
				<SendouButton
					variant="minimal-destructive"
					size="miniscule"
					onClick={props.stopEditing}
				>
					{t("common:actions.cancel")}
				</SendouButton>
			}
		>
			{({ FormField }) => <FormField name="note" />}
		</SendouForm>
	);
}

function LFGMemberRoleManager(props: {
	member: Pick<LFGGroupMember, "id" | "role">;
	showActions: boolean;
}) {
	const { t } = useTranslation(["q"]);
	const tournament = useTournament();
	const { mutations: pageMutations } = useLfgPage();
	const isFilled = () => props.member.role === "OWNER";

	return (
		<Show when={props.showActions || props.member.role === "OWNER"}>
			<SendouPopover
				trigger={
					<SendouButton
						variant="minimal"
						size="miniscule"
						icon={
							<Star
								class={
									props.member.role === "REGULAR"
										? `${styles.star} ${styles.starInactive}`
										: styles.star
								}
								fill={isFilled() ? "currentColor" : "none"}
							/>
						}
					/>
				}
			>
				<div class="stack sm items-center">
					<div>{t(`q:roles.${props.member.role}`)}</div>
					{props.member.role !== "OWNER" && props.showActions ? (
						<div class="stack md items-center">
							{props.member.role === "REGULAR" ? (
								<SendouButton
									variant="outlined"
									size="small"
									isPending={pageMutations.giveManager.isPendingFor(
										props.member.id,
									)}
									onClick={() =>
										void pageMutations.giveManager(props.member.id, {
											tournamentId: tournament().ctx.id,
											userId: props.member.id,
										})
									}
								>
									{t("q:looking.groups.actions.giveManager")}
								</SendouButton>
							) : null}
							{props.member.role === "MANAGER" ? (
								<SendouButton
									variant="destructive"
									size="small"
									isPending={pageMutations.removeManager.isPendingFor(
										props.member.id,
									)}
									onClick={() =>
										void pageMutations.removeManager(props.member.id, {
											tournamentId: tournament().ctx.id,
											userId: props.member.id,
										})
									}
								>
									{t("q:looking.groups.actions.removeManager")}
								</SendouButton>
							) : null}
						</div>
					) : null}
				</div>
			</SendouPopover>
		</Show>
	);
}

function LFGVoiceChatInfo(props: {
	member: Pick<LFGGroupMember, "id" | "vc" | "languages">;
}) {
	const user = useUser();
	const { t } = useTranslation(["q"]);

	const Icon = dynamic(() =>
		props.member.vc === "YES"
			? Mic
			: props.member.vc === "LISTEN_ONLY"
				? Volume2
				: VolumeX,
	);

	const color = () => {
		const languagesMatch =
			props.member.id === user()?.id ||
			props.member.languages?.some((l) => user()?.languages.includes(l));

		if (!languagesMatch) return "text-error";

		return props.member.vc === "YES"
			? "text-success"
			: props.member.vc === "LISTEN_ONLY"
				? "text-warning"
				: "text-error";
	};

	const languageToFull = (code: string) =>
		languagesUnified.find((l) => l.code === code)?.name ?? "";

	const languagesString = () =>
		props.member.languages.length > 0
			? `(${props.member.languages.map(languageToFull).join(", ")})`
			: null;

	return (
		<Show when={props.member.languages && props.member.vc}>
			{(vc) => (
				<SendouPopover
					trigger={
						<SendouButton
							variant="minimal"
							size="miniscule"
							aria-label={t(`q:vc.${vc()}`)}
							icon={<Icon class={`${styles.vcIcon} ${color()}`} />}
						/>
					}
				>
					{t(`q:vc.${vc()}`)} {languagesString()}
				</SendouPopover>
			)}
		</Show>
	);
}
