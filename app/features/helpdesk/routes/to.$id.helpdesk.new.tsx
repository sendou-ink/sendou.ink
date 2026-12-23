import type { RouteProps } from "@solidjs/router";
import { createMemo } from "solid-js";
import { containerClassName } from "~/components/Main";
import { useLiveQueries } from "~/features/chat/chat-hooks";
import { useTournament } from "~/features/tournament/tournament-context";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { createTournamentPost } from "../api/helpdesk-mutations";
import * as queries from "../api/tournament-helpdesk-queries";
import { HelpdeskNewPost } from "../components/HelpdeskNewPost";
import {
	tournamentHelpdeskNewPage,
	tournamentHelpdeskPage,
} from "../helpdesk-urls";

export const handle: SendouRouteHandle = {
	i18n: ["helpdesk"],
};

export default function TournamentHelpdeskNewPage(
	props: RouteProps<"/to/:id/helpdesk/new">,
) {
	useMetaTags(() => ({ title: "New helpdesk request" }));
	const { t } = useTranslation(["helpdesk"]);
	const newPost = createMemo(() =>
		queries.tournamentHelpdeskNewPost(props.params.id),
	);
	useLiveQueries([queries.tournamentHelpdeskNewPost.key]);
	const tournament = useTournament();
	const tournamentId = () => tournament().ctx.id;

	const note = () => {
		const settingsNote = newPost().note;

		return settingsNote
			? {
					...settingsNote,
					from: t("helpdesk:tournament.noteFrom", {
						tournament: tournament().ctx.name,
					}),
					readKey: String(tournamentId()),
				}
			: null;
	};
	const fieldOptions = () => ({
		member: newPost().teamMembers.map((member) => ({
			value: String(member.id),
			label: member.username,
		})),
		newCaptain: newPost()
			.teamMembers.filter((member) => member.id !== newPost().teamCaptainId)
			.map((member) => ({
				value: String(member.id),
				label: member.username,
			})),
	});

	return (
		<div class={containerClassName("normal")}>
			<HelpdeskNewPost
				mutation={createTournamentPost}
				tournamentId={tournamentId()}
				note={note()}
				blockReason={newPost().blockReason}
				entries={newPost().categories}
				newPage={(values) => tournamentHelpdeskNewPage(tournamentId(), values)}
				listPage={tournamentHelpdeskPage(tournamentId())}
				formNote={
					newPost().teamMembers.length > 0
						? t("helpdesk:tournament.teamSees")
						: undefined
				}
				fieldOptions={fieldOptions()}
			/>
		</div>
	);
}
