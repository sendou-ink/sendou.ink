import { LogIn, Trash } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { useLoaderData } from "react-router";
import { ActionButton } from "~/components/ActionButton";
import { Alert } from "~/components/Alert";
import { Avatar } from "~/components/Avatar";
import { EmptyState } from "~/components/EmptyState";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { SendouPopover } from "~/components/elements/Popover";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { FriendCodePopover } from "~/components/FriendCodePopover";
import { WeaponImage } from "~/components/Image";
import { LogInButtonContainer } from "~/components/layout/LogInButtonContainer";
import { NoteAvatar } from "~/components/NoteAvatar";
import { useUser } from "~/features/auth/core/user";
import { useTopicRevalidation } from "~/features/chat/chat-hooks";
import {
	MatchProfileSummary,
	VcStatus,
} from "~/features/match-profile/components/MatchProfileSummary";
import {
	LookingColumns,
	SortedCard,
} from "~/features/sendouq/components/LookingColumns";
import { useTournament } from "~/features/tournament/tournament-context";
import {
	UserCard,
	useUserCardData,
} from "~/features/user-card/components/UserCard";
import { privateNoteSentimentScore } from "~/features/user-card/user-card-utils";
import { SendouForm } from "~/form/SendouForm";
import { useHasPermission } from "~/modules/permissions/hooks";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { userEditProfilePage } from "~/utils/urls";
import { LFGGroupCard } from "../components/LFGGroupCard";
import * as TournamentLFG from "../core/TournamentLFG";
import {
	type LookingLoaderData,
	loader,
	type SubEntry,
} from "../loaders/to.$id.looking.server";
import {
	addSubFormSchema,
	joinQueueFormSchema,
	lookingSchema,
} from "../tournament-lfg-schemas";
import {
	tournamentLFGChannel,
	tournamentLFGGroupChannel,
} from "../tournament-lfg-utils";
import styles from "./to.$id.looking.module.css";

export { action } from "../actions/to.$id.looking.server";

export { loader };

export const handle: SendouRouteHandle = {
	i18n: ["q", "tournament", "forms", "common", "user"],
};

export default function TournamentLFGPage() {
	const data = useLoaderData<typeof loader>();
	const tournament = useTournament();

	// queue-shape changes (a group joining/leaving, a merge, a note edit, a sub post)
	useTopicRevalidation(tournamentLFGChannel(tournament.ctx.id));

	if (data.mode === "subs") {
		return <SubsView data={data} />;
	}

	return <GroupsView data={data} />;
}

function GroupsView({
	data,
}: {
	data: Extract<LookingLoaderData, { mode: "looking" }>;
}) {
	const { t } = useTranslation(["tournament"]);
	const user = useUser();
	const tournament = useTournament();
	const canStopLooking = useHasPermission(data.ownGroup, "STOP_LOOKING");

	// group-specific updates (e.g. a received invitation)
	useTopicRevalidation(
		data.ownGroup
			? tournamentLFGGroupChannel({
					tournamentId: tournament.ctx.id,
					groupId: data.ownGroup.id,
				})
			: "",
		Boolean(data.ownGroup),
	);

	const ownMemberCount =
		data.ownGroup?.members.length ?? data.ownTeam?.members.length ?? 0;
	const availableSlots = tournament.maxMembersPerTeam - ownMemberCount;

	const compatibleGroups = data.groups
		.filter((group) => group.members.length <= availableSlots)
		.toSorted(
			(a, b) =>
				privateNoteSentimentScore(b.members, data.userCards) -
				privateNoteSentimentScore(a.members, data.userCards),
		);
	const sortIndexes = new Map(
		compatibleGroups.map((group, index) => [group.id, index]),
	);

	const likedGroupIds = new Set(data.likes.given.map((like) => like.teamId));
	const receivedLikeGroupIds = new Set(
		data.likes.received.map((like) => like.teamId),
	);

	const neutralGroups = compatibleGroups.filter(
		(group) =>
			!likedGroupIds.has(group.id) && !receivedLikeGroupIds.has(group.id),
	);
	const likedGroups = compatibleGroups.filter(
		(group) =>
			likedGroupIds.has(group.id) && !receivedLikeGroupIds.has(group.id),
	);
	const groupsReceivedLikesFrom = compatibleGroups.filter((group) =>
		receivedLikeGroupIds.has(group.id),
	);

	const sortedGroupCard = (
		group: (typeof compatibleGroups)[number],
		action: "LIKE" | "UNLIKE",
	) => (
		<SortedCard key={group.id} sortIndex={sortIndexes.get(group.id)!}>
			<LFGGroupCard
				group={group}
				action={action}
				ownGroup={data.ownGroup ?? undefined}
			/>
		</SortedCard>
	);

	return (
		<LookingColumns
			flipKey={data}
			own={{
				memberCount: ownMemberCount,
				content: data.ownGroup ? (
					<div className="stack md">
						<LFGGroupCard group={data.ownGroup} ownGroup={data.ownGroup} />
						{canStopLooking ? <LFGGroupLeaver /> : null}
					</div>
				) : data.ownTeam ? (
					<TeamQueueSection />
				) : user ? (
					<JoinQueueForm ineligibleReason={data.joinQueueIneligibleReason} />
				) : (
					<LogInPrompt />
				),
			}}
			invited={
				data.ownGroup
					? likedGroups.map((group) => sortedGroupCard(group, "UNLIKE"))
					: null
			}
			available={
				neutralGroups.length === 0 && likedGroups.length === 0 ? (
					<EmptyState navItem="lfg">{t("tournament:lfg.noGroups")}</EmptyState>
				) : (
					neutralGroups.map((group) => sortedGroupCard(group, "LIKE"))
				)
			}
			availableCount={neutralGroups.length}
			received={
				user
					? groupsReceivedLikesFrom.map((group) => (
							<LFGGroupCard
								key={group.id}
								group={group}
								action="ACCEPT"
								ownGroup={data.ownGroup ?? undefined}
							/>
						))
					: null
			}
			receivedCount={groupsReceivedLikesFrom.length}
		/>
	);
}

function SubsView({
	data,
}: {
	data: Extract<LookingLoaderData, { mode: "subs" }>;
}) {
	const { t } = useTranslation(["tournament"]);
	const user = useUser();
	const tournament = useTournament();

	const isOnTeam = Boolean(tournament.teamMemberOfByUser(user));

	return (
		<div className={styles.subsContainer}>
			{tournament.canAddNewSubPost &&
			!data.hasOwnSubPost &&
			user &&
			!isOnTeam ? (
				<AddSubForm />
			) : null}
			{data.subs.length > 0 ? (
				data.subs.map((sub) => <SubCard key={sub.userId} sub={sub} />)
			) : (
				<EmptyState navItem="lfg">{t("tournament:subs.noPosts")}</EmptyState>
			)}
		</div>
	);
}

function AddSubForm() {
	const { t } = useTranslation(["tournament"]);

	return (
		<div className="stack items-end">
			<SendouDialog
				heading={t("tournament:subs.addPost")}
				showCloseButton
				trigger={
					<SendouButton size="small">
						{t("tournament:subs.addPost")}
					</SendouButton>
				}
			>
				<SendouForm schema={addSubFormSchema}>
					{({ FormField }) => (
						<>
							<OwnMatchProfileSummary />
							<FormField name="message" />
						</>
					)}
				</SendouForm>
			</SendouDialog>
		</div>
	);
}

function SubCard({ sub }: { sub: SubEntry }) {
	const { t } = useTranslation(["common", "tournament"]);
	const user = useUser();
	const tournament = useTournament();
	const cardData = useUserCardData(sub.userId);

	const infos = [<VcStatus key="vc" vc={sub.vc} />];
	if (sub.plusTier) {
		infos.push(
			<React.Fragment key="dot-1">{"\u00B7"}</React.Fragment>,
			<div key="plus">+{sub.plusTier}</div>,
		);
	}
	if (sub.languages.length > 0) {
		infos.push(
			<React.Fragment key="dot-2">{"\u00B7"}</React.Fragment>,
			<div key="languages">
				{sub.languages.map((lang) => lang.toUpperCase()).join(" / ")}
			</div>,
		);
	}

	return (
		<div>
			<section className={styles.subsSection}>
				<div className={styles.subsSectionAvatar}>
					<UserCard userId={sub.userId} withMutualFriends>
						<NoteAvatar sentiment={cardData?.privateNote?.sentiment} size="sm">
							<Avatar user={{ ...sub, id: sub.userId }} size="sm" />
						</NoteAvatar>
					</UserCard>
				</div>
				<div className={styles.subsSectionName}>
					<UserCard userId={sub.userId} withMutualFriends>
						<span>{sub.username}</span>
					</UserCard>
				</div>
				<div className={styles.subsSectionInfo}>{infos}</div>
				{sub.weapons ? (
					<div className={styles.subsSectionWeapons}>
						<div className={styles.subsSectionWeaponText}>
							{t("tournament:subs.prefersToPlay")}
						</div>
						<div className={styles.subsSectionWeaponImages}>
							{sub.weapons.map((wpn) => (
								<WeaponImage
									key={wpn.weaponSplId}
									weaponSplId={wpn.weaponSplId}
									size={32}
									variant="badge"
								/>
							))}
						</div>
					</div>
				) : null}
				{sub.message ? (
					<div className={styles.subsSectionMessage}>{sub.message}</div>
				) : null}
			</section>
			{user?.id === sub.userId || tournament.isOrganizer(user) ? (
				<div className="stack mt-1 items-end">
					<FormWithConfirm
						dialogHeading={
							user?.id === sub.userId
								? "Delete your sub post?"
								: `Delete sub post by ${sub.username}?`
						}
						fields={[
							["_action", "DELETE_SUB"],
							["userId", sub.userId],
						]}
					>
						<SendouButton
							variant="minimal-destructive"
							size="small"
							type="submit"
							icon={<Trash />}
						>
							{t("common:actions.delete")}
						</SendouButton>
					</FormWithConfirm>
				</div>
			) : null}
		</div>
	);
}

function JoinQueueForm({
	ineligibleReason,
}: {
	ineligibleReason: Extract<
		LookingLoaderData,
		{ mode: "looking" }
	>["joinQueueIneligibleReason"];
}) {
	const { t } = useTranslation(["q", "tournament"]);
	const user = useUser();

	if (ineligibleReason === "NO_FRIEND_CODE") {
		return (
			<Alert variation="WARNING" action={<FriendCodePopover size="small" />}>
				{t("tournament:pre.friendCode.needed")}
			</Alert>
		);
	}

	if (ineligibleReason === "NO_IN_GAME_NAME" && user) {
		return (
			<Alert
				variation="WARNING"
				action={
					<LinkButton to={userEditProfilePage(user)} size="small">
						{t("tournament:ign.editProfile")}
					</LinkButton>
				}
			>
				{t("tournament:ign.required")}
			</Alert>
		);
	}

	return (
		<SendouForm
			schema={joinQueueFormSchema}
			submitButtonText={t("q:looking.joinQPromptTeam")}
		>
			{({ FormField }) => (
				<>
					<OwnMatchProfileSummary />
					<FormField name="note" />
					<FormField name="stayAsSub" />
				</>
			)}
		</SendouForm>
	);
}

function LogInPrompt() {
	const { t } = useTranslation(["common"]);

	return (
		<div className="stack sm items-center">
			<div className="text-lighter text-sm">{t("common:logInPrompt")}</div>
			<LogInButtonContainer>
				<SendouButton type="submit" icon={<LogIn />}>
					{t("common:header.login.discord")}
				</SendouButton>
			</LogInButtonContainer>
		</div>
	);
}

function OwnMatchProfileSummary() {
	const data = useLoaderData<typeof loader>();

	if (!data.matchProfile) return null;

	return <MatchProfileSummary {...data.matchProfile} />;
}

function TeamQueueSection() {
	const { t } = useTranslation(["q", "tournament"]);
	const data = useLoaderData<typeof loader>() as Extract<
		LookingLoaderData,
		{ mode: "looking" }
	>;
	const tournament = useTournament();

	if (!data.ownTeam) return null;

	const isAtMaxMembers =
		data.ownTeam.members.length >= tournament.maxMembersPerTeam;
	const canJoinQueue = TournamentLFG.canPutTeamInQueue(data.ownTeam.usersRole);

	return (
		<div className="stack md">
			<LFGGroupCard group={data.ownTeam} />
			{!isAtMaxMembers ? (
				canJoinQueue ? (
					<ActionButton
						schema={lookingSchema}
						action="JOIN_QUEUE"
						formClassName="stack items-center"
						variant="outlined"
					>
						{t("q:looking.joinQPromptMembers")}
					</ActionButton>
				) : (
					<div className="stack items-center">
						<SendouPopover
							trigger={
								<SendouButton variant="outlined">
									{t("q:looking.joinQPromptMembers")}
								</SendouButton>
							}
						>
							{t("tournament:lfg.askCaptainToJoinQueue")}
						</SendouPopover>
					</div>
				)
			) : null}
		</div>
	);
}

function LFGGroupLeaver() {
	const { t } = useTranslation(["q"]);

	return (
		<FormWithConfirm
			dialogHeading={t("q:looking.groups.actions.stopLooking.confirm")}
			fields={[["_action", "LEAVE_GROUP"]]}
			submitButtonText={t("q:looking.groups.actions.stopLooking")}
		>
			<SendouButton variant="minimal-destructive" size="small">
				{t("q:looking.groups.actions.stopLooking")}
			</SendouButton>
		</FormWithConfirm>
	);
}
