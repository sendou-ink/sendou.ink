import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { Main } from "~/components/Main";
import { MatchPage } from "~/components/match-page/MatchPage";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import { UserCardsContext } from "~/features/user-card/components/UserCard";
import { useMetaTags } from "~/hooks/useMetaTags";
import { ogPageImage } from "~/utils/meta-tags";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { navIconUrl, scrimsPage } from "../../../utils/urls";
import * as queries from "../api/scrim-match-queries";
import { ScrimMatchBanner } from "../components/ScrimMatchBanner";
import { ScrimMatchHeader } from "../components/ScrimMatchHeader";
import { ScrimMatchTabs } from "../components/ScrimMatchTabs";
import { ScrimMapByMapContext, ScrimMatchContext } from "../scrims-hooks";

export const route = defineFileRoute("/scrims/:id", {
	preload: ({ params }) => {
		void queries.scrimMatch(params.id);
		void queries.scrimMapByMap(params.id);
	},
	info: { chatRooms: (params) => queries.scrimChatRooms(params.id) },
});

export const handle: SendouRouteHandle = {
	i18n: ["scrims", "q", "user"],
	breadcrumb: () => ({
		imgPath: navIconUrl("scrims"),
		href: scrimsPage(),
		type: "IMAGE",
	}),
};

export default function ScrimPage(props: RouteProps<"/scrims/:id">) {
	const scrim = createLiveData(queries.scrimMatch, () => [props.params.id]);
	const mapByMap = createLiveData(queries.scrimMapByMap, () => [
		props.params.id,
	]);
	useLiveQueries([queries.scrimMatch.key, queries.scrimMapByMap.key]);

	useMetaTags(() => ({
		title: "Scrim",
		image: ogPageImage("scrims"),
	}));

	return (
		<ScrimMatchContext value={scrim}>
			<ScrimMapByMapContext value={mapByMap}>
				<UserCardsContext value={() => scrim().userCards}>
					<Main>
						<MatchPage>
							<ScrimMatchHeader />
							<ScrimMatchBanner />
							<ScrimMatchTabs />
						</MatchPage>
					</Main>
				</UserCardsContext>
			</ScrimMapByMapContext>
		</ScrimMatchContext>
	);
}
