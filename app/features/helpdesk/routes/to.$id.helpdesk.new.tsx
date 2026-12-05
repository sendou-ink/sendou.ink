import { useTranslation } from "react-i18next";
import { type MetaFunction, useLoaderData } from "react-router";
import { useTournament } from "~/features/tournament/tournament-context";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { action } from "../actions/to.$id.helpdesk.new.server";
import { HelpdeskNewPost } from "../components/HelpdeskNewPost";
import { helpdeskNewSearchParams } from "../helpdesk-search-params";
import {
	tournamentHelpdeskNewPage,
	tournamentHelpdeskPage,
} from "../helpdesk-urls";
import { loader } from "../loaders/to.$id.helpdesk.new.server";

export { action, loader };

export const meta: MetaFunction = (args) => {
	return metaTags({ title: "New helpdesk request", location: args.location });
};

export const handle: SendouRouteHandle = {
	i18n: ["helpdesk"],
};

export const shouldRevalidate = helpdeskNewSearchParams.shouldRevalidate;

export default function TournamentHelpdeskNewPage() {
	const { t } = useTranslation(["helpdesk"]);
	const data = useLoaderData<typeof loader>();
	const tournament = useTournament();
	const tournamentId = tournament.ctx.id;

	return (
		<div className="half-width">
			<HelpdeskNewPost
				note={
					data.note
						? {
								...data.note,
								from: t("helpdesk:tournament.noteFrom", {
									tournament: tournament.ctx.name,
								}),
								readKey: String(tournamentId),
							}
						: null
				}
				blockReason={data.blockReason}
				entries={data.categories}
				newPage={(values) => tournamentHelpdeskNewPage(tournamentId, values)}
				listPage={tournamentHelpdeskPage(tournamentId)}
				fieldOptions={{
					member: data.teamMembers.map((member) => ({
						value: String(member.id),
						label: member.username,
					})),
					newCaptain: data.teamMembers
						.filter((member) => member.id !== data.teamCaptainId)
						.map((member) => ({
							value: String(member.id),
							label: member.username,
						})),
					match: data.teamMatches.map((match) => ({
						value: String(match.matchId),
						label: match.roundName
							? t("helpdesk:post.matchVs", {
									round: match.roundName,
									opponent: match.opponentName,
								})
							: t("helpdesk:post.matchVsNoRound", {
									opponent: match.opponentName,
								}),
					})),
				}}
			/>
		</div>
	);
}
