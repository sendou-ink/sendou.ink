import {
	tournamentInfoPage,
	tournamentPage,
	tournamentResultsPage,
} from "~/utils/urls";
import { tournamentBracketsPage } from "../tournament-bracket/tournament-bracket-urls";
import { tournamentJoinSearchParams } from "./tournament-search-params";

export const tournamentJoinPage = ({
	tournamentId,
	inviteCode,
}: {
	tournamentId: number;
	inviteCode: string;
}) =>
	tournamentJoinSearchParams.href(`/to/${tournamentId}/join`, {
		code: inviteCode,
	});

/** `ONGOING` from the first bracket's start until the tournament is finalized. */
export type TournamentStatus = "UPCOMING" | "ONGOING" | "FINISHED";

/**
 * The page a tournament opens on: info before the start, the brackets while it runs and the results after. Without a
 * status `/to/:id`, which redirects there. Links shared outside the site use `tournamentPage`, right at any time.
 */
export function tournamentLandingPage({
	tournamentId,
	status,
}: {
	tournamentId: number;
	status: TournamentStatus | null | undefined;
}) {
	switch (status) {
		case "UPCOMING":
			return tournamentInfoPage(tournamentId);
		case "ONGOING":
			return tournamentBracketsPage({ tournamentId });
		case "FINISHED":
			return tournamentResultsPage(tournamentId);
		default:
			return tournamentPage(tournamentId);
	}
}
