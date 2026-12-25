import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { BackLink } from "~/components/BackLink";
import { containerClassName } from "~/components/Main";
import { PageHeader } from "~/components/PageHeader";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import { useTournament } from "~/features/tournament/tournament-context";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { SendouRouteHandle } from "~/utils/remix.server";
import * as queries from "../api/tournament-helpdesk-queries";
import { HelpdeskPostDetail } from "../components/HelpdeskPostDetail";
import { tournamentHelpdeskPage } from "../helpdesk-urls";

export const route = defineFileRoute("/to/:id/helpdesk/:hid", {
	preload: ({ params }) => {
		void queries.tournamentHelpdeskPost(params.id, params.hid);
	},
	info: {
		chatRooms: (params) =>
			queries.tournamentHelpdeskChatRooms(params.id, params.hid),
	},
});

export const handle: SendouRouteHandle = {
	i18n: ["helpdesk"],
};

export default function TournamentHelpdeskPostPage(
	props: RouteProps<"/to/:id/helpdesk/:hid">,
) {
	useMetaTags(() => ({ title: "Helpdesk request" }));
	const { t } = useTranslation(["helpdesk"]);
	const detail = createLiveData(queries.tournamentHelpdeskPost, () => [
		props.params.id,
		props.params.hid,
	]);
	useLiveQueries([
		queries.tournamentHelpdeskPost.key,
		queries.tournamentHelpdeskChatRooms.key,
	]);
	const tournament = useTournament();

	return (
		<div class={["stack lg", containerClassName("normal")]}>
			<PageHeader
				title={t("helpdesk:title")}
				back={<BackLink to={tournamentHelpdeskPage(tournament().ctx.id)} />}
			/>
			<HelpdeskPostDetail detail={detail()} />
		</div>
	);
}
