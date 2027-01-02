import { createSignal, onFlush } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import {
	SendouMenu,
	SendouMenuItem,
	SendouMenuSection,
} from "~/components/elements/Menu";
import { IdCard, Pin, Swords, Trash2, User } from "~/components/icons/lucide";
import { ListButton } from "~/components/ListItem";
import {
	type FriendActivityBadge,
	type FriendActivityType,
	friendActivityBadge,
} from "~/features/friends/friends-constants";
import type { FriendActivity } from "~/features/friends/friends-utils.server";
import { StreamPlatformIcon } from "~/features/live-streams/components/StreamPlatformIcon";
import * as sendouqMutations from "~/features/sendouq/api/q-mutations";
import { tournamentLandingPage } from "~/features/tournament/tournament-urls";
import { AnchoredUserCard } from "~/features/user-card/components/UserCard";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	lobbyPage,
	sendouQMatchPage,
	tournamentMatchPage,
	tournamentSubsPage,
} from "~/utils/urls";

const ACTIVITY_BADGE_TRANSLATION_KEY = {
	MATCH: "friends:friendsList.inMatch",
	NEXT: "friends:friendsList.nextMatch",
	LOOKING: "friends:friendsList.lookingForMatch",
	IN_LOBBY: "friends:friendsList.inLobby",
} as const satisfies Record<FriendActivityBadge, string>;

export function FriendMenu(props: {
	id: number;
	avatar: string | null;
	name: string;
	subtitle: string | null;
	badge: string | null;
	url: string;
	activityType: FriendActivityType | null;
	matchId: number | null;
	tournamentId: number | null;
	lobbyId: number | null;
	stream: FriendActivity["stream"];
	friendshipId?: number;
	friendshipCreatedAt?: Temporal.Instant | null;
	/** Marks the friend as pinned with a pin in the row's top right corner, for lists without a pin button. */
	showPinBadge?: boolean;
	/** Ends the friendship, called by the list (which outlives the row that goes with it). */
	onDeleteFriend?: (friendshipId: number) => void;
}) {
	const { t } = useTranslation(["common", "friends"]);
	const { formatter: dateFormatter } = useDateTimeFormat({
		day: "numeric",
		month: "numeric",
		year: "numeric",
	});
	const joinQueue = useMutation(sendouqMutations.joinQueue);
	const [confirmOpen, setConfirmOpen] = createSignal(false);
	let row: HTMLButtonElement | undefined;
	const [isUserCardMounted, setIsUserCardMounted] = createSignal(false);
	const [isUserCardOpen, setIsUserCardOpen] = createSignal(false);

	const friendSinceText = () =>
		props.friendshipCreatedAt
			? t("friends:friendsList.friendSince", {
					date: dateFormatter().format(props.friendshipCreatedAt) ?? "",
				})
			: null;

	const badge = () => {
		const activityBadge = friendActivityBadge(props.activityType);

		return activityBadge
			? t(ACTIVITY_BADGE_TRANSLATION_KEY[activityBadge])
			: props.badge;
	};
	const activity = () =>
		resolveActivity({
			activityType: props.activityType,
			matchId: props.matchId,
			tournamentId: props.tournamentId,
			lobbyId: props.lobbyId,
		});

	return (
		<>
			<SendouMenu
				trigger={
					<ListButton
						ref={(element) => {
							row = element;
						}}
						icon={
							<Avatar
								user={{ id: props.id, avatar: props.avatar }}
								size="xxsm"
								withStatus
							/>
						}
						cornerIcon={
							props.showPinBadge ? (
								<span
									role="img"
									aria-label={t("friends:friendsList.pinned")}
									title={t("friends:friendsList.pinned")}
								>
									<Pin />
								</span>
							) : null
						}
						subtitle={props.subtitle}
						badge={badge()}
					>
						{props.name}
					</ListButton>
				}
			>
				<SendouMenuSection headerText={friendSinceText() ?? undefined}>
					<SendouMenuItem
						icon={<IdCard />}
						onAction={() => {
							setIsUserCardMounted(true);
							setIsUserCardOpen(true);
						}}
					>
						{t("friends:friendsList.viewUserCard")}
					</SendouMenuItem>
					<SendouMenuItem href={props.url} icon={<User />}>
						{t("friends:friendsList.viewUserPage")}
					</SendouMenuItem>
					{props.stream ? (
						<SendouMenuItem
							href={props.stream.url}
							target="_blank"
							rel="noreferrer"
							icon={<StreamPlatformIcon platform={props.stream.platform} />}
						>
							{t("friends:friendsList.watchStream")}
						</SendouMenuItem>
					) : null}
					{activity()?.type === "join-sendouq" ? (
						<SendouMenuItem
							icon={<Swords />}
							onAction={() => void joinQueue({ direct: true })}
						>
							{t("friends:friendsList.joinSendouQ")}
						</SendouMenuItem>
					) : null}
					{activity()?.type === "view-match" ? (
						<SendouMenuItem href={activityUrl(activity())} icon={<Swords />}>
							{t("friends:friendsList.viewMatch")}
						</SendouMenuItem>
					) : null}
					{activity()?.type === "view-lobby" ? (
						<SendouMenuItem href={activityUrl(activity())} icon={<Swords />}>
							{t("friends:friendsList.viewLobby")}
						</SendouMenuItem>
					) : null}
					{activity()?.type === "view-tournament" ? (
						<SendouMenuItem href={activityUrl(activity())} icon={<Swords />}>
							{t("friends:friendsList.viewTournament")}
						</SendouMenuItem>
					) : null}
					{props.friendshipId !== undefined ? (
						<SendouMenuItem
							icon={<Trash2 />}
							isDestructive
							onAction={() => setConfirmOpen(true)}
						>
							{t("friends:friendsList.deleteFriend")}
						</SendouMenuItem>
					) : null}
				</SendouMenuSection>
			</SendouMenu>
			{isUserCardMounted() ? (
				<AnchoredUserCard
					userId={props.id}
					isOpen={isUserCardOpen()}
					onOpenChange={setIsUserCardOpen}
					triggerRef={() => row}
				/>
			) : null}
			{props.friendshipId !== undefined ? (
				<SendouDialog
					isOpen={confirmOpen()}
					onClose={() => setConfirmOpen(false)}
					onOpenChange={() => setConfirmOpen(false)}
					isDismissable
				>
					<div class="stack md">
						<h2 class="text-md text-center">
							{t("friends:friendsList.deleteConfirm", { name: props.name })}
						</h2>
						<div class="stack horizontal md justify-center mt-2">
							<SendouButton
								variant="destructive"
								onClick={() => {
									// closes now, not once the deletion has landed
									onFlush(() => setConfirmOpen(false));
									if (props.friendshipId !== undefined) {
										props.onDeleteFriend?.(props.friendshipId);
									}
								}}
							>
								{t("common:actions.delete")}
							</SendouButton>
						</div>
					</div>
				</SendouDialog>
			) : null}
		</>
	);
}

function activityUrl(activity: ReturnType<typeof resolveActivity>) {
	return activity && "url" in activity ? activity.url : undefined;
}

function resolveActivity(friend: {
	activityType: FriendActivityType | null;
	matchId: number | null;
	tournamentId: number | null;
	lobbyId: number | null;
}) {
	switch (friend.activityType) {
		case "LOBBY":
		case "LOBBY_PLAYING":
		case "LOBBY_UPCOMING":
			return friend.lobbyId
				? ({ type: "view-lobby", url: lobbyPage(friend.lobbyId) } as const)
				: null;
		case "SENDOUQ_MATCH":
			return friend.matchId
				? ({
						type: "view-match",
						url: sendouQMatchPage(friend.matchId),
					} as const)
				: null;
		case "TOURNAMENT_MATCH":
			return friend.tournamentId && friend.matchId
				? ({
						type: "view-match",
						url: tournamentMatchPage({
							tournamentId: friend.tournamentId,
							matchId: friend.matchId,
						}),
					} as const)
				: null;
		case "TOURNAMENT_WAITING":
			return friend.tournamentId
				? ({
						type: "view-tournament",
						url: tournamentLandingPage({
							tournamentId: friend.tournamentId,
							status: "ONGOING",
						}),
					} as const)
				: null;
		case "SENDOUQ":
			return { type: "join-sendouq" } as const;
		case "TOURNAMENT_SUB":
			return friend.tournamentId
				? ({
						type: "view-tournament",
						url: tournamentSubsPage(friend.tournamentId),
					} as const)
				: null;
		default:
			return null;
	}
}
