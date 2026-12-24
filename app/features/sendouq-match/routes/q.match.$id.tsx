import type { RouteProps } from "@solidjs/router";
import { createMemo, createStore } from "solid-js";
import { Main } from "~/components/Main";
import { MatchPage } from "~/components/match-page/MatchPage";
import { useLiveQueries } from "~/features/chat/chat-hooks";
import { UserCardsContext } from "~/features/user-card/components/UserCard";
import { useUserCards } from "~/features/user-card/user-card-hooks";
import type { UserCardsById } from "~/features/user-card/user-card-types";
import { useMetaTags } from "~/hooks/useMetaTags";
import { ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { navIconUrl, SENDOUQ_PAGE } from "~/utils/urls";
import type { SendouQMatchData } from "../api/q-match-queries";
import * as queries from "../api/q-match-queries";
import { SendouQMatchBanner } from "../components/SendouQMatchBanner";
import { SendouQMatchHeader } from "../components/SendouQMatchHeader";
import { SendouQMatchTabs } from "../components/SendouQMatchTabs";
import {
	SendouQMatchContext,
	SendouQMatchReportedWeaponsContext,
} from "../q-match-hooks";

export const handle: SendouRouteHandle = {
	i18n: ["q", "user"],
	breadcrumb: () => ({
		imgPath: navIconUrl("sendouq"),
		href: SENDOUQ_PAGE,
		type: "IMAGE",
	}),
};

export default function SendouQMatchPage(props: RouteProps<"/q/match/:id">) {
	const [data] = createStore(() => queries.sqMatchDetails(props.params.id));
	const reportedWeapons = createMemo(() =>
		queries.sqMatchReportedWeapons(props.params.id),
	);
	// the page's updates are broadcast to its chat room, subscribed to by the chat
	// provider via the page's chatRooms rather than by a topic of our own
	useLiveQueries([
		queries.sqMatchDetails.key,
		queries.sqMatchReportedWeapons.key,
		queries.sqMatchChatRooms.key,
	]);
	const matchUserCards = useUserCards(() =>
		matchMembers(data.match).map((member) => member.id),
	);
	const userCards = () => withFriendCodes(matchUserCards(), data.match);

	useMetaTags(() => ({
		title: `SendouQ - Match #${data.match.id}`,
		description: `${new Intl.ListFormat("en-US").format(
			data.match.groupAlpha.members.map((m) => m.username),
		)} vs. ${new Intl.ListFormat("en-US").format(
			data.match.groupBravo.members.map((m) => m.username),
		)}`,
		image: ogPageImage("sendouq"),
	}));

	return (
		<SendouQMatchContext value={data}>
			<SendouQMatchReportedWeaponsContext value={reportedWeapons}>
				<UserCardsContext value={userCards}>
					<Main>
						<MatchPage>
							<SendouQMatchHeader />
							<SendouQMatchBanner />
							<SendouQMatchTabs />
						</MatchPage>
					</Main>
				</UserCardsContext>
			</SendouQMatchReportedWeaponsContext>
		</SendouQMatchContext>
	);
}

function matchMembers(match: SendouQMatchData["match"]) {
	return [...match.groupAlpha.members, ...match.groupBravo.members];
}

// the cards come without friend codes, the match has them for the viewers who may see them
function withFriendCodes(
	cards: UserCardsById,
	match: SendouQMatchData["match"],
): UserCardsById {
	const result: UserCardsById = {};
	for (const member of matchMembers(match)) {
		const card = cards[member.id];
		if (card)
			result[member.id] = { ...card, friendCode: member.friendCode ?? null };
	}

	return result;
}
