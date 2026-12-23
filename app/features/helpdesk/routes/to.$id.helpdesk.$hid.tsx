import type { RouteProps } from "@solidjs/router";
import { createMemo } from "solid-js";
import { BackLink } from "~/components/BackLink";
import { containerClassName } from "~/components/Main";
import { PageHeader } from "~/components/PageHeader";
import { useLiveQueries } from "~/features/chat/chat-hooks";
import { useTournament } from "~/features/tournament/tournament-context";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { SendouRouteHandle } from "~/utils/remix.server";
import * as queries from "../api/tournament-helpdesk-queries";
import { HelpdeskPostDetail } from "../components/HelpdeskPostDetail";
import { tournamentHelpdeskPage } from "../helpdesk-urls";

export const handle: SendouRouteHandle = {
	i18n: ["helpdesk"],
};

export default function TournamentHelpdeskPostPage(
	props: RouteProps<"/to/:id/helpdesk/:hid">,
) {
	useMetaTags(() => ({ title: "Helpdesk request" }));
	const { t } = useTranslation(["helpdesk"]);
	const detail = createMemo(() =>
		queries.tournamentHelpdeskPost(props.params.id, props.params.hid),
	);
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
