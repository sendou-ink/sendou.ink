import { defineFileRoute } from "@solidjs/router/fs";
import {
	type Accessor,
	createContext,
	createEffect,
	createMemo,
	createSignal,
	For,
	useContext,
} from "solid-js";
import { Avatar } from "~/components/Avatar";
import { Divider } from "~/components/Divider";
import { SendouButton } from "~/components/elements/Button";
import { CalendarDays, Pin } from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { SubNav, SubNavLink } from "~/components/SubNav";
import { ScheduleWeekDialog } from "~/features/availability/components/ScheduleWeekDialog";
import { SendouForm } from "~/form/SendouForm";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useKeyedMutation, useMutation } from "~/hooks/useMutation";
import { markFriendRequestsSeen } from "~/hooks/useUnseenFriendRequests";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParam } from "~/modules/search-params/hooks";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { FRIENDS_PAGE } from "~/utils/urls";
import * as mutations from "../api/friends-mutations";
import type { FriendsPageData } from "../api/friends-queries";
import * as queries from "../api/friends-queries";
import { FriendMenu } from "../components/FriendMenu";
import * as FriendOrder from "../core/FriendOrder";
import { useLiveFriendOrder } from "../friends-hooks";
import { sendFriendRequestFormSchema } from "../friends-schemas";
import {
	friendsSearchParams,
	VIEW_FILTERS,
	type ViewFilter,
} from "../friends-search-params";
import styles from "./friends.module.css";

export const route = defineFileRoute("/friends", {
	preload: () => void queries.friendsPage(),
});

const FriendsPageContext = createContext<Accessor<FriendsPageData>>();

export const handle: SendouRouteHandle = {
	i18n: ["friends", "schedule"],
};

export default function FriendsPage() {
	const data = createMemo(() => queries.friendsPage());

	useMetaTags(() => ({ title: "Friends" }));

	const incomingRequestIds = createMemo(
		() => data().incomingRequests.map((request) => request.id),
		{ equals: (a, b) => a.join(",") === b.join(",") },
	);

	createEffect(incomingRequestIds, (ids) => {
		markFriendRequestsSeen(ids);
	});

	return (
		<FriendsPageContext value={data}>
			<Main halfWidth>
				<div class="stack lg">
					<SendFriendRequestSection />
					<Divider />
					{data().incomingRequests.length > 0 ? (
						<IncomingRequestsSection />
					) : null}
					{data().pendingRequests.length > 0 ? (
						<PendingRequestsSection />
					) : null}
					<FriendsListSection />
				</div>
			</Main>
		</FriendsPageContext>
	);
}

function SendFriendRequestSection() {
	const { t } = useTranslation(["common", "friends"]);

	return (
		<section>
			<h2 class="text-lg mb-2">{t("friends:sendRequest.title")}</h2>
			<SendouForm
				schema={sendFriendRequestFormSchema}
				pageSearchParams={friendsSearchParams}
				mutation={mutations.sendFriendRequestForm}
				submitButtonText={t("friends:sendRequest.submit")}
			>
				{({ FormField }) => <FormField name="userId" />}
			</SendouForm>
		</section>
	);
}

function IncomingRequestsSection() {
	const { t } = useTranslation(["common", "friends"]);
	const data = useFriendsPageData();
	const acceptRequest = useKeyedMutation(mutations.acceptFriendRequest);
	const declineRequest = useKeyedMutation(mutations.declineFriendRequest);

	return (
		<section>
			<h2 class="text-lg">{t("friends:incomingRequests.title")}</h2>
			<div class="stack sm">
				<For each={data().incomingRequests} keyed={(request) => request.id}>
					{(request) => (
						<div class={styles.pendingRow}>
							<a href={request().sender.url} class={styles.pendingUser}>
								<Avatar
									user={{
										id: request().sender.id,
										avatar: request().sender.avatar,
									}}
									size="xxsm"
								/>
								<span class={[styles.userName, "truncate"]}>
									{request().sender.username}
								</span>
							</a>
							<div class="stack horizontal sm">
								<SendouButton
									variant="outlined"
									size="miniscule"
									isPending={acceptRequest.isPendingFor(request().id)}
									onClick={() => void acceptRequest(request().id, request().id)}
								>
									{t("common:actions.accept")}
								</SendouButton>
								<SendouButton
									variant="minimal-destructive"
									size="miniscule"
									isPending={declineRequest.isPendingFor(request().id)}
									onClick={() =>
										void declineRequest(request().id, request().id)
									}
								>
									{t("common:actions.decline")}
								</SendouButton>
							</div>
						</div>
					)}
				</For>
			</div>
		</section>
	);
}

function PendingRequestsSection() {
	const { t } = useTranslation(["common", "friends"]);
	const data = useFriendsPageData();
	const cancelRequest = useKeyedMutation(mutations.cancelFriendRequest);

	return (
		<section>
			<h2 class="text-lg">{t("friends:pendingRequests.title")}</h2>
			<div class="stack sm">
				<For each={data().pendingRequests} keyed={(request) => request.id}>
					{(request) => (
						<div class={styles.pendingRow}>
							<a href={request().receiver.url} class={styles.pendingUser}>
								<Avatar
									user={{
										id: request().receiver.id,
										avatar: request().receiver.avatar,
									}}
									size="xxsm"
								/>
								<span class={[styles.userName, "truncate"]}>
									{request().receiver.username}
								</span>
							</a>
							<SendouButton
								variant="minimal-destructive"
								size="miniscule"
								isPending={cancelRequest.isPendingFor(request().id)}
								onClick={() => void cancelRequest(request().id, request().id)}
							>
								{t("common:actions.cancel")}
							</SendouButton>
						</div>
					)}
				</For>
			</div>
		</section>
	);
}

function FriendsListSection() {
	const { t } = useTranslation(["common", "friends"]);
	const data = useFriendsPageData();
	const [viewParam] = useSearchParam(friendsSearchParams, "view");

	const filterCounts = createMemo(
		(): Record<ViewFilter, number> => ({
			friends: data().friends.length,
			team: data().teamMembers.length,
			all: resolveShownItems("all", data()).length,
		}),
	);

	const filter = () =>
		viewParam() ??
		VIEW_FILTERS.find((key) => filterCounts()[key] > 0) ??
		"friends";

	const viewLabel = (value: ViewFilter) => {
		switch (value) {
			case "friends":
				return `${t("friends:view.friends")} (${filterCounts().friends})`;
			case "team":
				return `${t("friends:view.teamMembers")} (${filterCounts().team})`;
			case "all":
				return `${t("friends:view.all")} (${filterCounts().all})`;
		}
	};

	const deleteFriend = useMutation(mutations.deleteFriend);

	const shownItems = useLiveFriendOrder(
		() => resolveShownItems(filter(), data()),
		FriendOrder.friendsPage,
	);
	const emptyKey = () =>
		filter() === "team"
			? "friends:teamMembers.empty"
			: "friends:friendsList.empty";

	return (
		<section class="stack md">
			<div class={styles.friendsListHeader}>
				<h2 class="text-lg">{t("friends:friendsList.title")}</h2>
				<SubNav secondary>
					{VIEW_FILTERS.map((value) => (
						<SubNavLink
							to={friendsSearchParams.href(FRIENDS_PAGE, { view: value })}
							secondary
							controlled
							active={filter() === value}
							preventScrollReset
						>
							{viewLabel(value)}
						</SubNavLink>
					))}
				</SubNav>
			</div>
			<div>
				{shownItems().length === 0 ? (
					<p class="no-results">{t(emptyKey())}</p>
				) : (
					<div class="stack xs">
						<For each={shownItems()} keyed={(item) => item.id}>
							{(item) => (
								<FriendRow
									item={item()}
									onDeleteFriend={(friendshipId) =>
										void deleteFriend(friendshipId)
									}
								/>
							)}
						</For>
					</div>
				)}
			</div>
		</section>
	);
}

function FriendRow(props: {
	item: ShownItem;
	onDeleteFriend: (friendshipId: number) => void;
}) {
	const friendshipId = () =>
		"friendshipId" in props.item && typeof props.item.friendshipId === "number"
			? props.item.friendshipId
			: null;

	return (
		<div class={styles.friendRow} data-testid={`friend-row-${props.item.id}`}>
			<FriendMenu
				name={props.item.username}
				{...props.item}
				onDeleteFriend={props.onDeleteFriend}
			/>
			<div class={styles.rowActions}>
				<div class={styles.actionSlot}>
					{props.item.schedule ? (
						<ScheduleButton
							userId={props.item.id}
							username={props.item.username}
							weeks={props.item.schedule}
						/>
					) : null}
				</div>
				<div class={styles.actionSlot}>
					{typeof friendshipId() === "number" ? (
						<PinButton
							userId={props.item.id}
							username={props.item.username}
							friendshipId={friendshipId()!}
							isPinned={props.item.isPinned}
						/>
					) : null}
				</div>
			</div>
		</div>
	);
}

function PinButton(props: {
	userId: number;
	username: string;
	friendshipId: number;
	isPinned: boolean;
}) {
	const { t } = useTranslation(["friends"]);
	const setPinned = useMutation(mutations.setFriendPinned);

	return (
		<SendouButton
			onClick={() =>
				void setPinned({
					friendshipId: props.friendshipId,
					isPinned: !props.isPinned,
				})
			}
			isPending={setPinned.pending()}
			variant="minimal"
			size="small"
			icon={<Pin size={18} fill={props.isPinned ? "currentColor" : "none"} />}
			aria-label={t(
				props.isPinned
					? "friends:friendsList.unpin"
					: "friends:friendsList.pin",
				{ name: props.username },
			)}
			aria-pressed={props.isPinned ? "true" : "false"}
			testId={`friend-pin-button-${props.userId}`}
		/>
	);
}

function ScheduleButton(props: {
	userId: number;
	username: string;
	weeks: NonNullable<ShownItem["schedule"]>;
}) {
	const { t } = useTranslation(["schedule"]);
	const [dialogOpen, setDialogOpen] = createSignal(false);

	return (
		<>
			<SendouButton
				variant="minimal"
				size="small"
				icon={<CalendarDays size={18} />}
				aria-label={t("schedule:friends.availabilityOf", {
					name: props.username,
				})}
				testId={`friend-schedule-button-${props.userId}`}
				onClick={() => setDialogOpen(true)}
			/>
			{dialogOpen() ? (
				<ScheduleWeekDialog
					username={props.username}
					weeks={props.weeks}
					onClose={() => setDialogOpen(false)}
				/>
			) : null}
		</>
	);
}

type ShownItem = ReturnType<typeof resolveShownItems>[number];

function useFriendsPageData() {
	return useContext(FriendsPageContext)!;
}

function resolveShownItems(filter: ViewFilter, data: FriendsPageData) {
	if (filter === "friends") return data.friends;
	if (filter === "team") return data.teamMembers;

	const friendIds = new Set(data.friends.map((f) => f.id));
	return [
		...data.friends,
		...data.teamMembers.filter((tm) => !friendIds.has(tm.id)),
	];
}
