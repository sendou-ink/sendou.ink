// twin-of: q.looking.tsx@a7cb541c0d5b

import { isServer } from "@solidjs/web";
import type { MetaFunction } from "react-router";
import {
	type Accessor,
	createEffect,
	createMemo,
	For,
	Match,
	Switch,
} from "solid-js";
import { ActionButton } from "~/components/ActionButton";
import { Alert } from "~/components/Alert";
import { LinkButton } from "~/components/elements/Button";
import { Image } from "~/components/Image";
import { Main } from "~/components/Main";
import { useUser } from "~/features/auth/core/user";
import { useTopicRevalidation } from "~/features/chat/chat-hooks";
import { useGlobalStatus } from "~/features/global-status/GlobalStatusProvider";
import { useMarkSqLikesSeen } from "~/features/global-status/global-status-likes-seen";
import type { UserCardsById } from "~/features/user-card/user-card-types";
import { privateNoteSentimentScore } from "~/features/user-card/user-card-utils";
import { useLoaderData } from "~/glue/matches";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useHydrated } from "~/hooks/useHydrated";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParam } from "~/modules/search-params/hooks";
import { metaTags, ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	MATCH_PROFILE_PAGE,
	navIconUrl,
	SENDOUQ_LOOKING_PAGE,
	SENDOUQ_PAGE,
	SENDOUQ_STREAMS_PAGE,
} from "~/utils/urls";
import {
	GroupCard,
	type GroupCardAction,
	type GroupCardTrail,
} from "../components/GroupCard";
import { GroupLeaver } from "../components/GroupLeaver";
import { LookingColumns, SortedCard } from "../components/LookingColumns";
import { MemberAdder } from "../components/MemberAdder";
import {
	OtherActivities,
	useOtherActivitiesVisibility,
} from "../components/OtherActivities";
import { canSuggest, groupExpiryStatus } from "../core/groups";
import type { loader } from "../loaders/q.looking.server";
import { lookingSchema } from "../q-action-schemas";
import {
	FULL_GROUP_SIZE,
	SENDOUQ_LOOKING_CHANNEL,
	sqGroupChannel,
} from "../q-constants";
import { qLookingSearchParams } from "../q-search-params";

export const handle: SendouRouteHandle = {
	i18n: ["user", "q"],
	breadcrumb: () => ({
		imgPath: navIconUrl("sendouq"),
		href: SENDOUQ_LOOKING_PAGE,
		type: "IMAGE",
	}),
};

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "SendouQ - Matchmaking",
		image: ogPageImage("sendouq"),
		location: args.location,
	});
};

export default function QLookingPage() {
	const { t } = useTranslation(["q"]);
	const user = useUser();
	const data = useLoaderData<typeof loader>();
	const [joining] = useSearchParam(qLookingSearchParams, "joining");

	const { status } = useGlobalStatus();

	useMarkSqLikesSeen(() => ({
		groupId: data.ownGroup?.id,
		receivedLikesCount: data.likes.received.length,
		status: status(),
	}));

	// pool-shape changes (a group joining/leaving, a morph, a match starting)
	useTopicRevalidation(() => SENDOUQ_LOOKING_CHANNEL);
	// group-specific updates (e.g. a received like)
	useTopicRevalidation(
		() => (data.ownGroup ? sqGroupChannel(data.ownGroup.id) : ""),
		() => Boolean(data.ownGroup),
	);

	const wasTryingToJoinAnotherTeam = () => joining();

	const showGoToSettingPrompt = () => {
		if (!data.ownGroup) return false;

		const isAlone = data.ownGroup.members.length === 1;
		const hasWeaponPool = Boolean(
			data.ownGroup.members.find((m) => m.id === user()?.id)?.weapons,
		);
		const hasVCStatus =
			(data.ownGroup.members.find((m) => m.id === user()?.id)?.languages ?? [])
				.length > 0;

		return isAlone && (!hasWeaponPool || !hasVCStatus);
	};

	return (
		<Main class="stack md">
			<InfoText />
			{wasTryingToJoinAnotherTeam() ? (
				<div class="text-warning text-center">
					{t("q:looking.joiningGroupError")}
				</div>
			) : null}
			{showGoToSettingPrompt() ? (
				<Alert variation="INFO">{t("q:looking.goToSettingsPrompt")}</Alert>
			) : null}
			<Groups />
		</Main>
	);
}

function InfoText() {
	const { t } = useTranslation(["q"]);
	const isHydrated = useHydrated();
	const data = useLoaderData<typeof loader>();
	const { formatter: timeFormatter } = useDateTimeFormat({
		hour: "numeric",
		minute: "numeric",
	});

	const expiryStatus = () =>
		data.ownGroup ? groupExpiryStatus(data.ownGroup.latestActionAt) : null;

	return (
		<Switch
			fallback={
				<div
					class={[
						"text-xs text-lighter stack horizontal justify-between",
						{ invisible: !isHydrated() },
					]}
				>
					<div class="stack sm horizontal">
						<LinkButton
							to={MATCH_PROFILE_PAGE}
							size="small"
							variant="outlined"
							class="stack horizontal xs"
						>
							<Image path={navIconUrl("settings")} alt="" width={18} />
							{t("q:front.nav.settings.title")}
						</LinkButton>
						<StreamsLinkButton />
					</div>
					<span class="text-xxs">
						{isHydrated()
							? t("q:looking.lastUpdatedAt", {
									time:
										timeFormatter().format(new Date(data.lastUpdated)) ?? "",
								})
							: "Placeholder"}
					</span>
				</div>
			}
		>
			<Match when={expiryStatus() === "EXPIRED"}>
				<div class="text-xs text-lighter ml-auto text-error stack horizontal sm items-center">
					{t("q:looking.inactiveGroup")}{" "}
					<ActionButton
						schema={lookingSchema}
						action="REFRESH_GROUP"
						size="small"
						variant="minimal"
					>
						{t("q:looking.inactiveGroup.action")}
					</ActionButton>
				</div>
			</Match>
			<Match when={expiryStatus() === "EXPIRING_SOON"}>
				<div class="text-xs text-lighter ml-auto text-warning stack horizontal sm items-center">
					{t("q:looking.inactiveGroup.soon")}{" "}
					<ActionButton
						schema={lookingSchema}
						action="REFRESH_GROUP"
						size="small"
						variant="minimal"
					>
						{t("q:looking.inactiveGroup.action")}
					</ActionButton>
				</div>
			</Match>
		</Switch>
	);
}

function StreamsLinkButton() {
	const { t } = useTranslation(["q"]);
	const data = useLoaderData<typeof loader>();

	return (
		<LinkButton
			to={SENDOUQ_STREAMS_PAGE}
			size="small"
			variant="outlined"
			class="stack horizontal xs"
		>
			<Image path={navIconUrl("vods")} alt="" width={18} />
			{t("q:front.nav.streams.title")} ({data.streamsCount})
		</LinkButton>
	);
}

function Groups() {
	const data = useLoaderData<typeof loader>();

	const isFullGroup = () => data.ownGroup?.members.length === FULL_GROUP_SIZE;

	const suggestedByUsernames = createMemo(
		() =>
			new Map(
				data.suggestions.map((suggestion) => [
					suggestion.groupId,
					suggestion.createdByUsername,
				]),
			),
	);
	const invitedByUsernames = createMemo(
		() =>
			new Map(
				data.likes.given.map((like) => [like.groupId, like.createdByUsername]),
			),
	);
	const receivedLikes = createMemo(
		() => new Map(data.likes.received.map((like) => [like.groupId, like])),
	);

	const suggestedGroupIds = createMemo(
		() => new Set(suggestedByUsernames().keys()),
	);

	const groups = createMemo(() =>
		sortGroups(data.groups, {
			userCards: data.userCards,
			suggestedGroupIds: suggestedGroupIds(),
		}),
	);
	const sortIndexes = createMemo(
		() => new Map(groups().map((group, index) => [group.id, index])),
	);

	const isSoloGroup = () => data.ownGroup?.members.length === 1;
	const otherActivitiesVisibility = useOtherActivitiesVisibility(
		() => data.otherActivities,
	);
	const isOtherActivitiesShown = createMemo(() =>
		otherActivitiesVisibility.isShown(),
	);

	const trailOf = (groupId: number): GroupCardTrail | undefined => {
		if (isSoloGroup()) return undefined;

		const invitedBy = invitedByUsernames().get(groupId);
		if (invitedBy) return { type: "INVITED", username: invitedBy };

		const suggestedBy = suggestedByUsernames().get(groupId);
		if (suggestedBy) return { type: "SUGGESTED", username: suggestedBy };

		return undefined;
	};

	const canSuggestGroups = () =>
		Boolean(data.ownGroup && canSuggest(data.ownGroup));
	// a group already invited or suggested has nothing left to point out
	const isSuggestable = (groupId: number) =>
		canSuggestGroups() &&
		!invitedByUsernames().has(groupId) &&
		!suggestedByUsernames().has(groupId);

	const receivedLikeAction = (groupId: number): GroupCardAction => {
		if (!isFullGroup()) return "GROUP_UP";

		if (receivedLikes().get(groupId)?.isRechallenge) {
			return "MATCH_UP_RECHALLENGE";
		}
		return "MATCH_UP";
	};

	const groupsReceivedLikesFrom = () =>
		groups().filter((group) => receivedLikes().has(group.id));
	const invitedGroups = () =>
		groups().filter(
			(group) =>
				invitedByUsernames().has(group.id) && !receivedLikes().has(group.id),
		);
	const neutralGroups = () =>
		groups().filter(
			(group) =>
				!invitedByUsernames().has(group.id) && !receivedLikes().has(group.id),
		);

	type Group = ReturnType<typeof groups>[number];

	const groupCard = (
		group: Accessor<Group>,
		cardAction: Accessor<GroupCardAction>,
	) => (
		<GroupCard
			group={group()}
			action={cardAction()}
			suggestable={isSuggestable(group().id)}
			trail={trailOf(group().id)}
			isSuggested={suggestedGroupIds().has(group().id)}
			ownGroup={data.ownGroup}
		/>
	);

	const sortedGroupCards = (
		list: Accessor<Group[]>,
		cardAction: GroupCardAction,
	) => (
		<For each={list()} keyed={(group) => group.id}>
			{(group) => (
				<SortedCard sortIndex={sortIndexes().get(group().id)!}>
					{groupCard(group, () => cardAction)}
				</SortedCard>
			)}
		</For>
	);

	useKeepScrollWhenCardsFloatUp(() => [
		invitedGroups(),
		neutralGroups(),
		groupsReceivedLikesFrom(),
	]);

	const hasOwnGroup = createMemo(() => Boolean(data.ownGroup));

	const ownContent = createMemo(() =>
		hasOwnGroup() ? <OwnGroupContent /> : null,
	);
	const invited = createMemo(() =>
		hasOwnGroup() ? sortedGroupCards(invitedGroups, "UNLIKE") : null,
	);

	return (
		<LookingColumns
			flipKey={data.lastUpdated}
			isFullGroup={isFullGroup()}
			own={
				hasOwnGroup()
					? {
							memberCount: data.ownGroup?.members.length ?? 0,
							content: ownContent(),
						}
					: null
			}
			invited={invited()}
			available={sortedGroupCards(neutralGroups, "LIKE")}
			availableCount={neutralGroups().length}
			pinned={
				isOtherActivitiesShown() ? (
					<OtherActivities
						activities={data.otherActivities}
						now={Math.floor(data.lastUpdated / 1000)}
						onDismiss={otherActivitiesVisibility.dismiss}
					/>
				) : null
			}
			received={
				<>
					{!hasOwnGroup() ? <JoinQueuePrompt /> : null}
					<For each={groupsReceivedLikesFrom()} keyed={(group) => group.id}>
						{(group) => groupCard(group, () => receivedLikeAction(group().id))}
					</For>
				</>
			}
			receivedCount={groupsReceivedLikesFrom().length}
		/>
	);
}

function OwnGroupContent() {
	const data = useLoaderData<typeof loader>();

	return (
		<>
			<GroupCard
				group={data.ownGroup!}
				ownGroup={data.ownGroup!}
				kickableUserIds={data.kickableUserIds}
			/>
			{data.ownGroup?.inviteCode ? (
				<MemberAdder
					inviteCode={data.ownGroup.inviteCode}
					groupMemberIds={data.ownGroup.members.map((m) => m.id)}
				/>
			) : null}
			<GroupLeaver
				type={data.ownGroup?.members.length === 1 ? "LEAVE_Q" : "LEAVE_GROUP"}
			/>
		</>
	);
}

/**
 * Floats teammate-suggested groups to the top, then positive private note groups up and negative
 * ones down, keeping the server's order within each bucket and full (censored) groups last. Note
 * sentiment comes from the already-loaded `userCards`.
 */
function sortGroups<T extends { id: number; members?: { id: number }[] }>(
	groups: T[],
	{
		userCards,
		suggestedGroupIds,
	}: {
		userCards: UserCardsById;
		suggestedGroupIds: Set<number>;
	},
): T[] {
	const sentimentScore = (group: T) =>
		group.members ? privateNoteSentimentScore(group.members, userCards) : 0;

	return groups.toSorted((a, b) => {
		const aIsSuggested = suggestedGroupIds.has(a.id);
		const bIsSuggested = suggestedGroupIds.has(b.id);
		if (aIsSuggested !== bIsSuggested) return aIsSuggested ? -1 : 1;

		const aIsFull = !a.members;
		const bIsFull = !b.members;
		if (aIsFull !== bIsFull) return aIsFull ? 1 : -1;

		return sentimentScore(b) - sentimentScore(a);
	});
}

function JoinQueuePrompt() {
	const { t } = useTranslation(["q"]);

	return (
		<LinkButton to={SENDOUQ_PAGE} variant="minimal" size="small">
			{t("q:looking.joinQPrompt")}
		</LinkButton>
	);
}

/**
 * Keeps the viewer's scroll position when a card floats up its list. React reinserts every card the floating card jumped
 * over, which stops the browser's scroll anchoring from following them, while Solid moves only the floating card and the
 * browser scrolls along with the cards that were pushed down.
 */
function useKeepScrollWhenCardsFloatUp(
	lists: Accessor<Array<Array<{ id: number }>>>,
) {
	createEffect(
		() => ({
			ids: lists().map((list) => list.map((group) => group.id)),
			scrollY: isServer ? 0 : window.scrollY,
		}),
		(current, previous) => {
			if (!previous) return;

			const reactReinsertsKeptCards = current.ids.some((ids, index) =>
				reinsertsCardsSolidKeeps(previous.ids[index] ?? [], ids),
			);
			if (reactReinsertsKeptCards && window.scrollY !== current.scrollY) {
				window.scrollTo({
					left: window.scrollX,
					top: current.scrollY,
					behavior: "instant",
				});
			}
		},
	);
}

/**
 * Whether React reinserts a card Solid leaves in place: React keeps the cards up to the first one out of order and
 * reinserts the rest of the out of order ones, Solid keeps the longest run still in order.
 */
function reinsertsCardsSolidKeeps(previousIds: number[], ids: number[]) {
	const previousIndexes = new Map(previousIds.map((id, index) => [id, index]));
	const order = ids
		.map((id) => previousIndexes.get(id))
		.filter((index) => index !== undefined);

	const reactReinserted: number[] = [];
	let lastPlacedIndex = 0;
	for (const [position, previousIndex] of order.entries()) {
		if (previousIndex < lastPlacedIndex) reactReinserted.push(position);
		else lastPlacedIndex = previousIndex;
	}
	if (reactReinserted.length === 0) return false;

	const keptBySolid = longestIncreasingRun(order);
	return reactReinserted.some((position) => keptBySolid.has(position));
}

function longestIncreasingRun(values: number[]) {
	const lengths = values.map(() => 1);
	const predecessors = values.map(() => -1);
	let end = 0;
	for (let i = 0; i < values.length; i++) {
		for (let j = 0; j < i; j++) {
			if (values[j] < values[i] && lengths[j] + 1 > lengths[i]) {
				lengths[i] = lengths[j] + 1;
				predecessors[i] = j;
			}
		}
		if (lengths[i] > lengths[end]) end = i;
	}

	const positions = new Set<number>();
	for (let i = values.length > 0 ? end : -1; i !== -1; i = predecessors[i]) {
		positions.add(i);
	}
	return positions;
}
