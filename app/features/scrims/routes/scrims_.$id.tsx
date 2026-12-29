import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { Main } from "~/components/Main";
import { MatchPage } from "~/components/match-page/MatchPage";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import { useUserCards } from "~/features/user-card/user-card-hooks";
import { useMetaTags } from "~/hooks/useMetaTags";
import type { RouteBreadcrumb } from "~/utils/breadcrumb";
import { ogPageImage } from "~/utils/meta-tags";
import { navIconUrl, scrimsPage } from "../../../utils/urls";
import * as queries from "../api/scrim-match-queries";
import { ScrimMatchBanner } from "../components/ScrimMatchBanner";
import { ScrimMatchHeader } from "../components/ScrimMatchHeader";
import { ScrimMatchTabs } from "../components/ScrimMatchTabs";
import * as Scrim from "../core/Scrim";
import { ScrimMapByMapContext, ScrimMatchContext } from "../scrims-hooks";

export const route = defineFileRoute("/scrims/:id", {
	preload: ({ params }) => {
		void queries.scrimMatch(params.id);
		void queries.scrimMapByMap(params.id);
	},
	info: { chatRooms: (params) => queries.scrimChatRooms(params.id) },
});

export const breadcrumb: RouteBreadcrumb = () => ({
	imgPath: navIconUrl("scrims"),
	href: scrimsPage(),
	type: "IMAGE",
});

export default function ScrimPage(props: RouteProps<"/scrims/:id">) {
	const scrim = createLiveData(queries.scrimMatch, () => [props.params.id]);
	const mapByMap = createLiveData(queries.scrimMapByMap, () => [
		props.params.id,
	]);
	useLiveQueries([queries.scrimMatch.key, queries.scrimMapByMap.key]);

	useUserCards(() => Scrim.participantIdsListFromAccepted(scrim().post));

	useMetaTags(() => ({
		title: "Scrim",
		image: ogPageImage("scrims"),
	}));

	return (
		<ScrimMatchContext value={scrim}>
			<ScrimMapByMapContext value={mapByMap}>
				<Main>
					<MatchPage>
						<ScrimMatchHeader />
						<ScrimMatchBanner />
						<ScrimMatchTabs />
					</MatchPage>
				</Main>
			</ScrimMapByMapContext>
		</ScrimMatchContext>
	);
}
