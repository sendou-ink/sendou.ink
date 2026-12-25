import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, For, Match, Show, Switch } from "solid-js";
import { Alert } from "~/components/Alert";
import { Avatar } from "~/components/Avatar";
import { EmptyState } from "~/components/EmptyState";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { SendouPopover } from "~/components/elements/Popover";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { FriendCodePopover } from "~/components/FriendCodePopover";
import { WeaponImage } from "~/components/Image";
import { LogIn, Trash } from "~/components/icons/lucide";
import { LogInButtonContainer } from "~/components/layout/LogInButtonContainer";
import { useUser } from "~/features/auth/core/user";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import { useEventsTopic } from "~/features/events/events-hooks";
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
	UserCardsContext,
	useUserCardData,
} from "~/features/user-card/components/UserCard";
import { privateNoteSentimentScore } from "~/features/user-card/user-card-utils";
import { SendouForm } from "~/form/SendouForm";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission } from "~/modules/permissions/hooks";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { userEditProfilePage } from "~/utils/urls";
import * as mutations from "../api/tournament-lfg-mutations";
import type {
	SubEntry,
	TournamentLfgData,
} from "../api/tournament-lfg-queries";
import * as queries from "../api/tournament-lfg-queries";
import { LFGGroupCard } from "../components/LFGGroupCard";
import * as TournamentLFG from "../core/TournamentLFG";
import {
	LfgPageContext,
	useLfgPage,
	useLfgPageMutations,
} from "../tournament-lfg-context";
import {
	addSubFormSchema,
	joinQueueFormSchema,
} from "../tournament-lfg-schemas";
import {
	tournamentLFGChannel,
	tournamentLFGGroupChannel,
} from "../tournament-lfg-utils";
import styles from "./to.$id.looking.module.css";

export const route = defineFileRoute("/to/:id/looking", {
	preload: ({ params }) => void queries.tournamentLfg(params.id),
});

type GroupsData = Extract<TournamentLfgData, { mode: "looking" }>;
type SubsData = Extract<TournamentLfgData, { mode: "subs" }>;

export const handle: SendouRouteHandle = {
	i18n: ["q", "tournament", "forms", "common", "user"],
};

export default function TournamentLFGPage(
	props: RouteProps<"/to/:id/looking">,
) {
	const data = createLiveData(queries.tournamentLfg, () => [props.params.id]);
	const tournament = useTournament();
	const pageMutations = useLfgPageMutations();

	useLiveQueries([queries.tournamentLfg.key]);
	// queue-shape changes (a group joining/leaving, a merge, a note edit, a sub post)
	useEventsTopic(() => tournamentLFGChannel(tournament().ctx.id));

	return (
		<LfgPageContext value={{ data, mutations: pageMutations }}>
			<UserCardsContext value={() => data().userCards}>
				<Show when={data().mode === "subs"} fallback={<GroupsView />}>
					<SubsView />
				</Show>
			</UserCardsContext>
		</LfgPageContext>
	);
}

function GroupsView() {
	const { t } = useTranslation(["tournament"]);
	const page = useLfgPage();
	const data = () => page.data() as GroupsData;
	const user = useUser();
	const tournament = useTournament();
	const canStopLooking = useHasPermission(
		() => data().ownGroup,
		"STOP_LOOKING",
	);

	// group-specific updates (e.g. a received invitation)
	useEventsTopic(
		() => {
			const ownGroup = data().ownGroup;
			return ownGroup
				? tournamentLFGGroupChannel({
						tournamentId: tournament().ctx.id,
						groupId: ownGroup.id,
					})
				: "";
		},
		() => Boolean(data().ownGroup),
	);

	const ownMemberCount = () =>
		data().ownGroup?.members.length ?? data().ownTeam?.members.length ?? 0;

	const compatibleGroups = createMemo(() => {
		const availableSlots = tournament().maxMembersPerTeam - ownMemberCount();

		return data()
			.groups.filter((group) => group.members.length <= availableSlots)
			.toSorted(
				(a, b) =>
					privateNoteSentimentScore(b.members, data().userCards) -
					privateNoteSentimentScore(a.members, data().userCards),
			);
	});
	const sortIndexes = createMemo(
		() => new Map(compatibleGroups().map((group, index) => [group.id, index])),
	);

	const likedGroupIds = createMemo(
		() => new Set(data().likes.given.map((like) => like.teamId)),
	);
	const receivedLikeGroupIds = createMemo(
		() => new Set(data().likes.received.map((like) => like.teamId)),
	);

	const neutralGroups = () =>
		compatibleGroups().filter(
			(group) =>
				!likedGroupIds().has(group.id) && !receivedLikeGroupIds().has(group.id),
		);
	const likedGroups = () =>
		compatibleGroups().filter(
			(group) =>
				likedGroupIds().has(group.id) && !receivedLikeGroupIds().has(group.id),
		);
	const groupsReceivedLikesFrom = () =>
		compatibleGroups().filter((group) => receivedLikeGroupIds().has(group.id));

	type Group = ReturnType<typeof compatibleGroups>[number];

	const sortedGroupCards = (
		groups: () => Group[],
		action: "LIKE" | "UNLIKE",
	) => (
		<For each={groups()} keyed={(group) => group.id}>
			{(group) => (
				<SortedCard sortIndex={sortIndexes().get(group().id)!}>
					<LFGGroupCard
						group={group()}
						action={action}
						ownGroup={data().ownGroup ?? undefined}
					/>
				</SortedCard>
			)}
		</For>
	);

	const ownKind = createMemo(() =>
		data().ownGroup
			? "group"
			: data().ownTeam
				? "team"
				: user()
					? "none"
					: "loggedOut",
	);
	const ownContent = createMemo(() => {
		switch (ownKind()) {
			case "group":
				return (
					<div class="stack md">
						<LFGGroupCard
							group={data().ownGroup!}
							ownGroup={data().ownGroup!}
						/>
						{canStopLooking() ? <LFGGroupLeaver /> : null}
					</div>
				);
			case "team":
				return <TeamQueueSection />;
			case "none":
				return <JoinQueueForm />;
			default:
				return <LogInPrompt />;
		}
	});
	const invited = createMemo(() =>
		ownKind() === "group" ? sortedGroupCards(likedGroups, "UNLIKE") : null,
	);
	const hasNoGroups = () =>
		neutralGroups().length === 0 && likedGroups().length === 0;

	return (
		<LookingColumns
			flipKey={data().groups}
			own={{
				memberCount: ownMemberCount(),
				content: ownContent(),
			}}
			invited={invited()}
			available={
				<Show
					when={!hasNoGroups()}
					fallback={
						<EmptyState navItem="lfg">
							{t("tournament:lfg.noGroups")}
						</EmptyState>
					}
				>
					{sortedGroupCards(neutralGroups, "LIKE")}
				</Show>
			}
			availableCount={neutralGroups().length}
			received={
				<Show when={user()}>
					<For each={groupsReceivedLikesFrom()} keyed={(group) => group.id}>
						{(group) => (
							<LFGGroupCard
								group={group()}
								action="ACCEPT"
								ownGroup={data().ownGroup ?? undefined}
							/>
						)}
					</For>
				</Show>
			}
			receivedCount={groupsReceivedLikesFrom().length}
		/>
	);
}

function SubsView() {
	const { t } = useTranslation(["tournament"]);
	const page = useLfgPage();
	const data = () => page.data() as SubsData;
	const user = useUser();
	const tournament = useTournament();

	const isOnTeam = () => Boolean(tournament().teamMemberOfByUser(user()));

	return (
		<div class={styles.subsContainer}>
			{tournament().canAddNewSubPost &&
			!data().hasOwnSubPost &&
			user() &&
			!isOnTeam() ? (
				<AddSubForm />
			) : null}
			<For
				each={data().subs}
				keyed={(sub) => sub.userId}
				fallback={
					<EmptyState navItem="lfg">{t("tournament:subs.noPosts")}</EmptyState>
				}
			>
				{(sub) => <SubCard sub={sub()} />}
			</For>
		</div>
	);
}

function AddSubForm() {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();

	return (
		<div class="stack items-end">
			<SendouDialog
				heading={t("tournament:subs.addPost")}
				showCloseButton
				trigger={
					<SendouButton size="small">
						{t("tournament:subs.addPost")}
					</SendouButton>
				}
			>
				<SendouForm
					schema={addSubFormSchema}
					mutation={mutations.addSub}
					defaultValues={{ tournamentId: tournament().ctx.id }}
				>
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

function SubCard(props: { sub: SubEntry }) {
	const { t } = useTranslation(["common", "tournament"]);
	const user = useUser();
	const tournament = useTournament();
	const cardData = useUserCardData(() => props.sub.userId);
	const { mutations: pageMutations } = useLfgPage();

	const isOwnPost = () => user()?.id === props.sub.userId;

	return (
		<div>
			<section class={styles.subsSection}>
				<div class={styles.subsSectionAvatar}>
					<UserCard userId={props.sub.userId} withMutualFriends>
						<Avatar
							user={{ ...props.sub, id: props.sub.userId }}
							size="sm"
							sentiment={cardData()?.privateNote?.sentiment}
							withStatus
						/>
					</UserCard>
				</div>
				<div class={styles.subsSectionName}>
					<UserCard userId={props.sub.userId} withMutualFriends>
						<span>{props.sub.username}</span>
					</UserCard>
				</div>
				<div class={styles.subsSectionInfo}>
					<VcStatus vc={props.sub.vc} />
					{props.sub.plusTier ? (
						<>
							{"·"}
							<div>+{props.sub.plusTier}</div>
						</>
					) : null}
					{props.sub.languages.length > 0 ? (
						<>
							{"·"}
							<div>
								{props.sub.languages
									.map((lang) => lang.toUpperCase())
									.join(" / ")}
							</div>
						</>
					) : null}
				</div>
				<Show when={props.sub.weapons}>
					{(weapons) => (
						<div class={styles.subsSectionWeapons}>
							<div class={styles.subsSectionWeaponText}>
								{t("tournament:subs.prefersToPlay")}
							</div>
							<div class={styles.subsSectionWeaponImages}>
								<For each={weapons()} keyed={(wpn) => wpn.weaponSplId}>
									{(wpn) => (
										<WeaponImage
											weaponSplId={wpn().weaponSplId}
											size={32}
											variant="badge"
										/>
									)}
								</For>
							</div>
						</div>
					)}
				</Show>
				{props.sub.message ? (
					<div class={styles.subsSectionMessage}>{props.sub.message}</div>
				) : null}
			</section>
			{isOwnPost() || tournament().isOrganizer(user()) ? (
				<div class="stack mt-1 items-end">
					<FormWithConfirm
						dialogHeading={
							isOwnPost()
								? "Delete your sub post?"
								: `Delete sub post by ${props.sub.username}?`
						}
						onConfirm={() =>
							void pageMutations.deleteSub({
								tournamentId: tournament().ctx.id,
								userId: props.sub.userId,
							})
						}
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

function JoinQueueForm() {
	const { t } = useTranslation(["q", "tournament"]);
	const page = useLfgPage();
	const data = () => page.data() as GroupsData;
	const user = useUser();
	const tournament = useTournament();

	return (
		<Switch
			fallback={
				<SendouForm
					schema={joinQueueFormSchema}
					mutation={mutations.joinQueue}
					defaultValues={{ tournamentId: tournament().ctx.id }}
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
			}
		>
			<Match when={data().joinQueueIneligibleReason === "NO_FRIEND_CODE"}>
				<Alert variation="WARNING" action={<FriendCodePopover size="small" />}>
					{t("tournament:pre.friendCode.needed")}
				</Alert>
			</Match>
			<Match
				when={
					data().joinQueueIneligibleReason === "NO_IN_GAME_NAME" ? user() : null
				}
			>
				{(loggedInUser) => (
					<Alert
						variation="WARNING"
						action={
							<LinkButton to={userEditProfilePage(loggedInUser())} size="small">
								{t("tournament:ign.editProfile")}
							</LinkButton>
						}
					>
						{t("tournament:ign.required")}
					</Alert>
				)}
			</Match>
		</Switch>
	);
}

function LogInPrompt() {
	const { t } = useTranslation(["common"]);

	return (
		<div class="stack sm items-center">
			<div class="text-lighter text-sm">{t("common:logInPrompt")}</div>
			<LogInButtonContainer>
				<SendouButton type="submit" icon={<LogIn />}>
					{t("common:header.login.discord")}
				</SendouButton>
			</LogInButtonContainer>
		</div>
	);
}

function OwnMatchProfileSummary() {
	const { data } = useLfgPage();

	return (
		<Show when={data().matchProfile}>
			{(matchProfile) => (
				<MatchProfileSummary
					vc={matchProfile().vc}
					languages={matchProfile().languages}
					weaponPool={matchProfile().weaponPool}
				/>
			)}
		</Show>
	);
}

function TeamQueueSection() {
	const { t } = useTranslation(["q", "tournament"]);
	const page = useLfgPage();
	const data = () => page.data() as GroupsData;
	const tournament = useTournament();

	return (
		<Show when={data().ownTeam}>
			{(ownTeam) => (
				<div class="stack md">
					<LFGGroupCard group={ownTeam()} />
					{ownTeam().members.length < tournament().maxMembersPerTeam ? (
						TournamentLFG.canPutTeamInQueue(ownTeam().usersRole) ? (
							<div class="stack items-center">
								<SendouButton
									variant="outlined"
									isPending={page.mutations.joinQueue.pending()}
									onClick={() =>
										void page.mutations.joinQueue({
											tournamentId: tournament().ctx.id,
											note: null,
											stayAsSub: false,
										})
									}
								>
									{t("q:looking.joinQPromptMembers")}
								</SendouButton>
							</div>
						) : (
							<div class="stack items-center">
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
			)}
		</Show>
	);
}

function LFGGroupLeaver() {
	const { t } = useTranslation(["q"]);
	const { mutations: pageMutations } = useLfgPage();
	const tournament = useTournament();

	return (
		<FormWithConfirm
			dialogHeading={t("q:looking.groups.actions.stopLooking.confirm")}
			onConfirm={() =>
				void pageMutations.leaveGroup({ tournamentId: tournament().ctx.id })
			}
			submitButtonText={t("q:looking.groups.actions.stopLooking")}
		>
			<SendouButton variant="minimal-destructive" size="small">
				{t("q:looking.groups.actions.stopLooking")}
			</SendouButton>
		</FormWithConfirm>
	);
}
