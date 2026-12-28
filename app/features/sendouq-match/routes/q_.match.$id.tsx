import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import * as R from "remeda";
import { createStore } from "solid-js";
import { Main } from "~/components/Main";
import { MatchPage } from "~/components/match-page/MatchPage";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import {
	useUserCardFriendCodes,
	useUserCards,
} from "~/features/user-card/user-card-hooks";
import { useMetaTags } from "~/hooks/useMetaTags";
import { ogPageImage } from "~/utils/meta-tags";
import type { SendouRouteHandle } from "~/utils/route-handle";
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

export const route = defineFileRoute("/q/match/:id", {
	preload: ({ params }) => {
		void queries.sqMatchDetails(params.id);
		void queries.sqMatchReportedWeapons(params.id);
	},
	info: { chatRooms: (params) => queries.sqMatchChatRooms(params.id) },
});

export const handle: SendouRouteHandle = {
	i18n: ["q", "user"],
	breadcrumb: () => ({
		imgPath: navIconUrl("sendouq"),
		href: SENDOUQ_PAGE,
		type: "IMAGE",
	}),
};

export default function SendouQMatchPage(props: RouteProps<"/q/match/:id">) {
	const details = createLiveData(queries.sqMatchDetails, () => [
		props.params.id,
	]);
	const [data] = createStore(() => details());
	const reportedWeapons = createLiveData(queries.sqMatchReportedWeapons, () => [
		props.params.id,
	]);
	// the page's updates are broadcast to its chat room, subscribed to by the chat
	// provider via the page's chatRooms rather than by a topic of our own
	useLiveQueries([
		queries.sqMatchDetails.key,
		queries.sqMatchReportedWeapons.key,
		queries.sqScannedTimelines.key,
		queries.sqMatchChatRooms.key,
	]);
	useUserCards(() => matchMembers(data.match).map((member) => member.id));
	useUserCardFriendCodes(() =>
		R.indexBy(matchMembers(data.match), (member) => member.id),
	);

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
				<Main>
					<MatchPage>
						<SendouQMatchHeader />
						<SendouQMatchBanner />
						<SendouQMatchTabs />
					</MatchPage>
				</Main>
			</SendouQMatchReportedWeaponsContext>
		</SendouQMatchContext>
	);
}

function matchMembers(match: SendouQMatchData["match"]) {
	return [...match.groupAlpha.members, ...match.groupBravo.members];
}
