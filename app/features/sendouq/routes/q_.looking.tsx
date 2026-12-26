import { defineFileRoute } from "@solidjs/router/fs";
import { isServer } from "@solidjs/web";
import {
	type Accessor,
	createEffect,
	createMemo,
	For,
	Match,
	Switch,
} from "solid-js";
import { Alert } from "~/components/Alert";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { Image } from "~/components/Image";
import { Main } from "~/components/Main";
import { useUser } from "~/features/auth/core/user";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import { useEventsTopic } from "~/features/events/events-hooks";
import { useGlobalStatus } from "~/features/global-status/GlobalStatusProvider";
import { useMarkSqLikesSeen } from "~/features/global-status/global-status-likes-seen";
import { UserCardsContext } from "~/features/user-card/components/UserCard";
import type { UserCardsById } from "~/features/user-card/user-card-types";
import { privateNoteSentimentScore } from "~/features/user-card/user-card-utils";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useHydrated } from "~/hooks/useHydrated";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	useLocationSearchParams,
	useSearchParam,
} from "~/modules/search-params/hooks";
import { ogPageImage } from "~/utils/meta-tags";
import type { SendouRouteHandle } from "~/utils/route-handle";
import {
	MATCH_PROFILE_PAGE,
	navIconUrl,
	SENDOUQ_LOOKING_PAGE,
	SENDOUQ_PAGE,
	SENDOUQ_STREAMS_PAGE,
} from "~/utils/urls";
import * as mutations from "../api/q-mutations";
import * as queries from "../api/q-queries";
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
import {
	FULL_GROUP_SIZE,
	SENDOUQ_LOOKING_CHANNEL,
	sqGroupChannel,
} from "../q-constants";
import { qLookingSearchParams } from "../q-search-params";

export const route = defineFileRoute("/q/looking", {
	preload: ({ location }) => {
		const { preview } = qLookingSearchParams.parse(
			new URLSearchParams(location.search),
		);
		void queries.sqLookingGroups(preview);
	},
	info: { chatRooms: () => queries.sqLookingChatRooms() },
});

export const handle: SendouRouteHandle = {
	i18n: ["user", "q"],
	breadcrumb: () => ({
		imgPath: navIconUrl("sendouq"),
		href: SENDOUQ_LOOKING_PAGE,
		type: "IMAGE",
	}),
};

type LookingData = queries.SendouQLookingData;

export default function QLookingPage() {
	const { t } = useTranslation(["q"]);
	const user = useUser();
	const searchParams = useLocationSearchParams(qLookingSearchParams);
	const data = createLiveData(queries.sqLookingGroups, () => [
		searchParams().preview,
	]);
	const [joining] = useSearchParam(qLookingSearchParams, "joining");

	const { status } = useGlobalStatus();

	useMetaTags(() => ({
		title: "SendouQ - Matchmaking",
		image: ogPageImage("sendouq"),
	}));

	useMarkSqLikesSeen(() => ({
		groupId: data().ownGroup?.id,
		receivedLikesCount: data().likes.received.length,
		status: status(),
	}));

	// pool-shape changes (a group joining/leaving, a morph, a match starting)
	useEventsTopic(() => SENDOUQ_LOOKING_CHANNEL);
	// group-specific updates (e.g. a received like)
	useEventsTopic(
		() => {
			const ownGroup = data().ownGroup;
			return ownGroup ? sqGroupChannel(ownGroup.id) : "";
		},
		() => Boolean(data().ownGroup),
	);
	useLiveQueries([queries.sqLookingGroups.key, queries.sqLookingChatRooms.key]);

	const wasTryingToJoinAnotherTeam = () => joining();

	const showGoToSettingPrompt = () => {
		const ownGroup = data().ownGroup;
		if (!ownGroup) return false;

		const isAlone = ownGroup.members.length === 1;
		const hasWeaponPool = Boolean(
			ownGroup.members.find((m) => m.id === user()?.id)?.weapons,
		);
		const hasVCStatus =
			(ownGroup.members.find((m) => m.id === user()?.id)?.languages ?? [])
				.length > 0;

		return isAlone && (!hasWeaponPool || !hasVCStatus);
	};

	return (
		<UserCardsContext value={() => data().userCards}>
			<Main class="stack md">
				<InfoText data={data()} />
				{wasTryingToJoinAnotherTeam() ? (
					<div class="text-warning text-center">
						{t("q:looking.joiningGroupError")}
					</div>
				) : null}
				{showGoToSettingPrompt() ? (
					<Alert variation="INFO">{t("q:looking.goToSettingsPrompt")}</Alert>
				) : null}
				<Groups data={data()} />
			</Main>
		</UserCardsContext>
	);
}

function InfoText(props: { data: LookingData }) {
	const { t } = useTranslation(["q"]);
	const isHydrated = useHydrated();
	const refreshGroup = useMutation(mutations.refreshGroup);
	const { formatter: timeFormatter } = useDateTimeFormat({
		hour: "numeric",
		minute: "numeric",
	});

	const expiryStatus = () =>
		props.data.ownGroup
			? groupExpiryStatus(props.data.ownGroup.latestActionAt)
			: null;

	const refreshButton = () => (
		<SendouButton
			size="small"
			variant="minimal"
			isPending={refreshGroup.pending()}
			onClick={() => void refreshGroup()}
		>
			{t("q:looking.inactiveGroup.action")}
		</SendouButton>
	);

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
						<StreamsLinkButton streamsCount={props.data.streamsCount} />
					</div>
					<span class="text-xxs">
						{isHydrated()
							? t("q:looking.lastUpdatedAt", {
									time:
										timeFormatter().format(new Date(props.data.lastUpdated)) ??
										"",
								})
							: "Placeholder"}
					</span>
				</div>
			}
		>
			<Match when={expiryStatus() === "EXPIRED"}>
				<div class="text-xs text-lighter ml-auto text-error stack horizontal sm items-center">
					{t("q:looking.inactiveGroup")} {refreshButton()}
				</div>
			</Match>
			<Match when={expiryStatus() === "EXPIRING_SOON"}>
				<div class="text-xs text-lighter ml-auto text-warning stack horizontal sm items-center">
					{t("q:looking.inactiveGroup.soon")} {refreshButton()}
				</div>
			</Match>
		</Switch>
	);
}

function StreamsLinkButton(props: { streamsCount: number }) {
	const { t } = useTranslation(["q"]);

	return (
		<LinkButton
			to={SENDOUQ_STREAMS_PAGE}
			size="small"
			variant="outlined"
			class="stack horizontal xs"
		>
			<Image path={navIconUrl("vods")} alt="" width={18} />
			{t("q:front.nav.streams.title")} ({props.streamsCount})
		</LinkButton>
	);
}

function Groups(props: { data: LookingData }) {
	const isFullGroup = () =>
		props.data.ownGroup?.members.length === FULL_GROUP_SIZE;

	const suggestedByUsernames = createMemo(
		() =>
			new Map(
				props.data.suggestions.map((suggestion) => [
					suggestion.groupId,
					suggestion.createdByUsername,
				]),
			),
	);
	const invitedByUsernames = createMemo(
		() =>
			new Map(
				props.data.likes.given.map((like) => [
					like.groupId,
					like.createdByUsername,
				]),
			),
	);
	const receivedLikes = createMemo(
		() =>
			new Map(props.data.likes.received.map((like) => [like.groupId, like])),
	);

	const suggestedGroupIds = createMemo(
		() => new Set(suggestedByUsernames().keys()),
	);

	const groups = createMemo(() =>
		sortGroups(props.data.groups, {
			userCards: props.data.userCards,
			suggestedGroupIds: suggestedGroupIds(),
		}),
	);
	const sortIndexes = createMemo(
		() => new Map(groups().map((group, index) => [group.id, index])),
	);

	const isSoloGroup = () => props.data.ownGroup?.members.length === 1;
	const otherActivitiesVisibility = useOtherActivitiesVisibility(
		() => props.data.otherActivities,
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
		Boolean(props.data.ownGroup && canSuggest(props.data.ownGroup));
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
			ownGroup={props.data.ownGroup}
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

	const hasOwnGroup = createMemo(() => Boolean(props.data.ownGroup));

	const ownContent = createMemo(() =>
		hasOwnGroup() ? <OwnGroupContent data={props.data} /> : null,
	);
	const invited = createMemo(() =>
		hasOwnGroup() ? sortedGroupCards(invitedGroups, "UNLIKE") : null,
	);

	return (
		<LookingColumns
			flipKey={props.data.lastUpdated}
			isFullGroup={isFullGroup()}
			own={
				hasOwnGroup()
					? {
							memberCount: props.data.ownGroup?.members.length ?? 0,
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
						activities={props.data.otherActivities}
						now={Math.floor(props.data.lastUpdated / 1000)}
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

function OwnGroupContent(props: { data: LookingData }) {
	return (
		<>
			<GroupCard
				group={props.data.ownGroup!}
				ownGroup={props.data.ownGroup!}
				kickableUserIds={props.data.kickableUserIds}
			/>
			{props.data.ownGroup?.inviteCode ? (
				<MemberAdder
					inviteCode={props.data.ownGroup.inviteCode}
					groupMemberIds={props.data.ownGroup.members.map((m) => m.id)}
				/>
			) : null}
			<GroupLeaver
				type={
					props.data.ownGroup?.members.length === 1 ? "LEAVE_Q" : "LEAVE_GROUP"
				}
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
 * Keeps the viewer's scroll position when a card floats up its list. Solid moves only the floating card, so the browser's
 * scroll anchoring would scroll along with the cards pushed down: anchoring is off for that update.
 */
function useKeepScrollWhenCardsFloatUp(
	lists: Accessor<Array<Array<{ id: number }>>>,
) {
	// the compute phase runs before the DOM is updated, the effect after
	createEffect(
		(previous: number[][] | undefined) => {
			const ids = lists().map((list) => list.map((group) => group.id));
			const aCardFloatsUp =
				previous !== undefined &&
				ids.some((listIds, index) =>
					floatsCardUp(previous[index] ?? [], listIds),
				);
			if (aCardFloatsUp && !isServer) {
				document.documentElement.style.overflowAnchor = "none";
				// WebKit only stops anchoring once a layout has seen the style
				document.documentElement.getBoundingClientRect();
			}

			return ids;
		},
		() => {
			if (isServer || !document.documentElement.style.overflowAnchor) return;

			// Chromium anchors at the next layout, WebKit when it renders the frame
			requestAnimationFrame(() =>
				requestAnimationFrame(() => {
					document.documentElement.style.overflowAnchor = "";
				}),
			);
		},
	);
}

/** Whether the first card out of its old place came from further down than the next place, i.e. jumped over others to get there. */
function floatsCardUp(previousIds: number[], ids: number[]) {
	const keptIds = ids.filter((id) => previousIds.includes(id));
	const previousKeptIds = previousIds.filter((id) => ids.includes(id));
	const firstMovedIndex = keptIds.findIndex(
		(id, index) => id !== previousKeptIds[index],
	);
	if (firstMovedIndex === -1) return false;

	return (
		previousKeptIds.indexOf(keptIds[firstMovedIndex]) - firstMovedIndex > 1
	);
}
