// twin-of: friends.tsx@a2d500e2f486

import * as R from "remeda";
import { createEffect, createMemo, createSignal, For } from "solid-js";
import { ActionButton } from "~/components/ActionButton";
import { Avatar } from "~/components/Avatar";
import { Divider } from "~/components/Divider";
import { SendouButton } from "~/components/elements/Button";
import { CalendarDays, Pin } from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import { SubNav, SubNavLink } from "~/components/SubNav";
import { ScheduleWeekDialog } from "~/features/availability/components/ScheduleWeekDialog";
import { SendouForm } from "~/form/SendouForm";
import { useLoaderData } from "~/glue/matches";
import { markFriendRequestsSeen } from "~/hooks/useUnseenFriendRequests";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParam } from "~/modules/search-params/hooks";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { FRIENDS_PAGE } from "~/utils/urls";
import { FriendMenu } from "../components/FriendMenu";
import { friendSectionSortValue } from "../friends-constants";
import {
	acceptFriendRequestSchema,
	cancelFriendRequestSchema,
	declineFriendRequestSchema,
	pinFriendSchema,
	sendFriendRequestBaseSchema,
	unpinFriendSchema,
} from "../friends-schemas";
import {
	friendsSearchParams,
	VIEW_FILTERS,
	type ViewFilter,
} from "../friends-search-params";
import type { FriendsLoaderData } from "../loaders/friends.server";
import styles from "./friends.module.css";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Friends",
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: ["friends", "schedule"],
};

export default function FriendsPage() {
	const data = useLoaderData<FriendsLoaderData>();

	const incomingRequestIds = createMemo(
		() => data.incomingRequests.map((request) => request.id),
		{ equals: (a, b) => a.join(",") === b.join(",") },
	);

	createEffect(incomingRequestIds, (ids) => {
		markFriendRequestsSeen(ids);
	});

	return (
		<Main halfWidth>
			<div class="stack lg">
				<SendFriendRequestSection />
				<Divider />
				{data.incomingRequests.length > 0 ? <IncomingRequestsSection /> : null}
				{data.pendingRequests.length > 0 ? <PendingRequestsSection /> : null}
				<FriendsListSection />
			</div>
		</Main>
	);
}

function SendFriendRequestSection() {
	const { t } = useTranslation(["common", "friends"]);

	return (
		<section>
			<h2 class="text-lg mb-2">{t("friends:sendRequest.title")}</h2>
			<SendouForm
				schema={sendFriendRequestBaseSchema}
				submitButtonText={t("friends:sendRequest.submit")}
			>
				{({ FormField }) => <FormField name="userId" />}
			</SendouForm>
		</section>
	);
}

function IncomingRequestsSection() {
	const { t } = useTranslation(["common", "friends"]);
	const data = useLoaderData<FriendsLoaderData>();

	return (
		<section>
			<h2 class="text-lg">{t("friends:incomingRequests.title")}</h2>
			<div class="stack sm">
				<For each={data.incomingRequests} keyed={(request) => request.id}>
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
								<ActionButton
									schema={acceptFriendRequestSchema}
									action="ACCEPT_REQUEST"
									fields={{ friendRequestId: request().id }}
									variant="outlined"
									size="miniscule"
								>
									{t("common:actions.accept")}
								</ActionButton>
								<ActionButton
									schema={declineFriendRequestSchema}
									action="DECLINE_REQUEST"
									fields={{ friendRequestId: request().id }}
									variant="minimal-destructive"
									size="miniscule"
								>
									{t("common:actions.decline")}
								</ActionButton>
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
	const data = useLoaderData<FriendsLoaderData>();

	return (
		<section>
			<h2 class="text-lg">{t("friends:pendingRequests.title")}</h2>
			<div class="stack sm">
				<For each={data.pendingRequests} keyed={(request) => request.id}>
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
							<ActionButton
								schema={cancelFriendRequestSchema}
								action="CANCEL_REQUEST"
								fields={{ friendRequestId: request().id }}
								variant="minimal-destructive"
								size="miniscule"
							>
								{t("common:actions.cancel")}
							</ActionButton>
						</div>
					)}
				</For>
			</div>
		</section>
	);
}

function FriendsListSection() {
	const { t } = useTranslation(["common", "friends"]);
	const data = useLoaderData<FriendsLoaderData>();
	const [viewParam] = useSearchParam(friendsSearchParams, "view");

	const filterCounts = (): Record<ViewFilter, number> => ({
		friends: data.friends.length,
		team: data.teamMembers.length,
		all: resolveShownItems("all", data).length,
	});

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

	const shownItems = createMemo(() => resolveShownItems(filter(), data));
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
							{(item) => <FriendRow item={item()} />}
						</For>
					</div>
				)}
			</div>
		</section>
	);
}

function FriendRow(props: { item: ShownItem }) {
	const friendshipId = () =>
		"friendshipId" in props.item && typeof props.item.friendshipId === "number"
			? props.item.friendshipId
			: null;

	return (
		<div class={styles.friendRow} data-testid={`friend-row-${props.item.id}`}>
			<FriendMenu name={props.item.username} {...props.item} />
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

	return (
		<ActionButton
			schema={props.isPinned ? unpinFriendSchema : pinFriendSchema}
			action={props.isPinned ? "UNPIN_FRIEND" : "PIN_FRIEND"}
			fields={{ friendshipId: props.friendshipId, revalidateRoot: true }}
			formClassName={styles.pinForm}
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

function resolveShownItems(
	filter: ViewFilter,
	data: Awaited<ReturnType<FriendsLoaderData>>,
) {
	if (filter === "friends") return data.friends;
	if (filter === "team") return data.teamMembers;

	const friendIds = new Set(data.friends.map((f) => f.id));
	const combined = [
		...data.friends,
		...data.teamMembers.filter((tm) => !friendIds.has(tm.id)),
	];

	// same order the loader sorted each group in: pinned and active first, then
	// the ones who shared a schedule
	return R.sortBy(
		combined,
		[(item) => friendSectionSortValue(item), "asc"],
		[(item) => (item.schedule ? 1 : 0), "desc"],
	);
}
