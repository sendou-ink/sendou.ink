import { containerClassName } from "~/components/Main";
import { useTournament } from "~/features/tournament/tournament-context";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { HelpdeskNewPost } from "../components/HelpdeskNewPost";
import {
	tournamentHelpdeskNewPage,
	tournamentHelpdeskPage,
} from "../helpdesk-urls";
import type { loader } from "../loaders/to.$id.helpdesk.new.server";

export const meta: MetaFunction = (args) => {
	return metaTags({ title: "New helpdesk request", location: args.location });
};

export const handle: SendouRouteHandle = {
	i18n: ["helpdesk"],
};

export default function TournamentHelpdeskNewPage() {
	const { t } = useTranslation(["helpdesk"]);
	const data = useLoaderData<typeof loader>();
	const tournament = useTournament();
	const tournamentId = () => tournament().ctx.id;

	const note = () =>
		data.note
			? {
					...data.note,
					from: t("helpdesk:tournament.noteFrom", {
						tournament: tournament().ctx.name,
					}),
					readKey: String(tournamentId()),
				}
			: null;
	const fieldOptions = () => ({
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
	});

	return (
		<div class={containerClassName("normal")}>
			<HelpdeskNewPost
				note={note()}
				blockReason={data.blockReason}
				entries={data.categories}
				newPage={(values) => tournamentHelpdeskNewPage(tournamentId(), values)}
				listPage={tournamentHelpdeskPage(tournamentId())}
				formNote={
					data.teamMembers.length > 0
						? t("helpdesk:tournament.teamSees")
						: undefined
				}
				fieldOptions={fieldOptions()}
			/>
		</div>
	);
}
