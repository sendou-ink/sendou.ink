import { IdCard, Pin, Swords, Trash2, User } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Avatar } from "~/components/Avatar";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import {
	SendouMenu,
	SendouMenuItem,
	SendouMenuSection,
} from "~/components/elements/Menu";
import { ListButton } from "~/components/ListItem";
import {
	type FriendActivityBadge,
	type FriendActivityType,
	friendActivityBadge,
} from "~/features/friends/friends-constants";
import { deleteFriendSchema } from "~/features/friends/friends-schemas";
import type { FriendActivity } from "~/features/friends/friends-utils.server";
import { StreamPlatformIcon } from "~/features/live-streams/components/StreamPlatformIcon";
import { frontPageSchema } from "~/features/sendouq/q-action-schemas";
import { AnchoredUserCard } from "~/features/user-card/components/UserCard";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import {
	lobbyPage,
	SENDOUQ_PAGE,
	sendouQMatchPage,
	tournamentMatchPage,
	tournamentPage,
	tournamentSubsPage,
} from "~/utils/urls";

const ACTIVITY_BADGE_TRANSLATION_KEY = {
	MATCH: "friends:friendsList.inMatch",
	NEXT: "friends:friendsList.nextMatch",
	LOOKING: "friends:friendsList.lookingForMatch",
	IN_LOBBY: "friends:friendsList.inLobby",
} as const satisfies Record<FriendActivityBadge, string>;

export function FriendMenu({
	id,
	avatar,
	name,
	subtitle,
	badge,
	url,
	activityType,
	matchId,
	tournamentId,
	lobbyId,
	stream,
	friendshipId,
	friendshipCreatedAt,
	showPinBadge = false,
}: {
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
	friendshipCreatedAt?: number | null;
	/** Marks the friend as pinned with a pin in the row's top right corner, for lists without a pin button. */
	showPinBadge?: boolean;
}) {
	const { t } = useTranslation(["common", "friends"]);
	const { formatter: dateFormatter } = useDateTimeFormat({
		day: "numeric",
		month: "numeric",
		year: "numeric",
	});
	const joinQueue = useActionSubmit(frontPageSchema, { action: SENDOUQ_PAGE });
	const deleteFriend = useActionSubmit(deleteFriendSchema);
	const [confirmOpen, setConfirmOpen] = React.useState(false);
	const rowRef = React.useRef<HTMLButtonElement>(null);
	const [isUserCardMounted, setIsUserCardMounted] = React.useState(false);
	const [isUserCardOpen, setIsUserCardOpen] = React.useState(false);

	const friendSinceText = friendshipCreatedAt
		? t("friends:friendsList.friendSince", {
				date: dateFormatter.format(friendshipCreatedAt) ?? "",
			})
		: null;

	const activityBadge = friendActivityBadge(activityType);
	const activity = resolveActivity({
		activityType,
		matchId,
		tournamentId,
		lobbyId,
	});

	const pinnedLabel = t("friends:friendsList.pinned");

	return (
		<>
			<SendouMenu
				trigger={
					<ListButton
						ref={rowRef}
						icon={<Avatar user={{ id, avatar }} size="xxsm" withStatus />}
						cornerIcon={
							showPinBadge ? (
								<span role="img" aria-label={pinnedLabel} title={pinnedLabel}>
									<Pin />
								</span>
							) : null
						}
						subtitle={subtitle}
						badge={
							activityBadge
								? t(ACTIVITY_BADGE_TRANSLATION_KEY[activityBadge])
								: badge
						}
					>
						{name}
					</ListButton>
				}
			>
				<SendouMenuSection headerText={friendSinceText ?? undefined}>
					<SendouMenuItem
						icon={<IdCard />}
						onAction={() => {
							setIsUserCardMounted(true);
							setIsUserCardOpen(true);
						}}
					>
						{t("friends:friendsList.viewUserCard")}
					</SendouMenuItem>
					<SendouMenuItem href={url} icon={<User />}>
						{t("friends:friendsList.viewUserPage")}
					</SendouMenuItem>
					{stream ? (
						<SendouMenuItem
							href={stream.url}
							target="_blank"
							rel="noreferrer"
							icon={<StreamPlatformIcon platform={stream.platform} />}
						>
							{t("friends:friendsList.watchStream")}
						</SendouMenuItem>
					) : null}
					{activity?.type === "join-sendouq" ? (
						<SendouMenuItem
							icon={<Swords />}
							onAction={() =>
								joinQueue.submit("JOIN_QUEUE", { direct: "true" })
							}
						>
							{t("friends:friendsList.joinSendouQ")}
						</SendouMenuItem>
					) : null}
					{activity?.type === "view-match" ? (
						<SendouMenuItem href={activity.url} icon={<Swords />}>
							{t("friends:friendsList.viewMatch")}
						</SendouMenuItem>
					) : null}
					{activity?.type === "view-lobby" ? (
						<SendouMenuItem href={activity.url} icon={<Swords />}>
							{t("friends:friendsList.viewLobby")}
						</SendouMenuItem>
					) : null}
					{activity?.type === "view-tournament" ? (
						<SendouMenuItem href={activity.url} icon={<Swords />}>
							{t("friends:friendsList.viewTournament")}
						</SendouMenuItem>
					) : null}
					{friendshipId !== undefined ? (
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
			{isUserCardMounted ? (
				<AnchoredUserCard
					userId={id}
					isOpen={isUserCardOpen}
					onOpenChange={setIsUserCardOpen}
					triggerRef={rowRef}
				/>
			) : null}
			{friendshipId !== undefined ? (
				<SendouDialog
					isOpen={confirmOpen}
					onClose={() => setConfirmOpen(false)}
					onOpenChange={() => setConfirmOpen(false)}
					isDismissable
				>
					<div className="stack md">
						<h2 className="text-md text-center">
							{t("friends:friendsList.deleteConfirm", { name })}
						</h2>
						<div className="stack horizontal md justify-center mt-2">
							<SendouButton
								variant="destructive"
								onClick={() => {
									deleteFriend.submit("DELETE_FRIEND", { friendshipId });
									setConfirmOpen(false);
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
						url: tournamentPage(friend.tournamentId),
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
