import { LifeBuoy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ActionButton } from "~/components/ActionButton";
import { SendouButton } from "~/components/elements/Button";
import { useUser } from "~/features/auth/core/user";
import * as TournamentHelpdesk from "~/features/helpdesk/core/TournamentHelpdesk";
import { useTournament } from "~/features/tournament/tournament-context";
import { matchSchema } from "~/features/tournament-bracket/tournament-bracket-schemas";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import * as ToRequest from "../core/ToRequest";
import type { TournamentMatchLoaderData } from "../loaders/to.$id.matches.$mid.server";
import { useMatch } from "../match-page-context";
import styles from "./TournamentMatchToRequest.module.css";

/** The match's open TO request on the admin tab, where an organizer takes it ("I'm on it"). */
export function TournamentMatchToRequest({
	data,
}: {
	data: TournamentMatchLoaderData;
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const user = useUser();

	const request = data.toRequest;
	if (!request) return null;

	return (
		<div className={styles.request} data-testid="to-request">
			<LifeBuoy className={styles.icon} />
			<RequestedText request={request} />
			{tournament.isOrganizer(user) ? (
				<ActionButton
					schema={matchSchema}
					action="CLEAR_TO_REQUEST"
					size="small"
					variant="outlined-warning"
					testId="clear-to-request-button"
				>
					{t("tournament:match.toRequest.onIt")}
				</ActionButton>
			) : null}
		</div>
	);
}

/** "Request TO" among the action tab's buttons for the teams, disabled as "TO requested" until an organizer takes it. */
export function RequestToButton({ data }: { data: TournamentMatchLoaderData }) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const { ownTeamId } = useMatch();
	const requestTo = useActionSubmit(matchSchema);

	if (
		!ToRequest.canRequest({
			helpdeskEnabled: TournamentHelpdesk.settingsOf(tournament.ctx.settings)
				.enabled,
			isFinalized: Boolean(tournament.ctx.isFinalized),
			matchStatus: data.match.status,
			viewerTeamId: ownTeamId,
		})
	) {
		return null;
	}

	const isRequested = Boolean(data.toRequest);

	return (
		<SendouButton
			variant="minimal"
			size="miniscule"
			icon={<LifeBuoy size={16} />}
			isPending={requestTo.state !== "idle"}
			isDisabled={isRequested}
			onClick={() => requestTo.submit("REQUEST_TO", {})}
			testId="request-to-button"
		>
			{isRequested
				? t("tournament:match.toRequest.buttonRequested")
				: t("tournament:match.toRequest.button")}
		</SendouButton>
	);
}

function RequestedText({
	request,
}: {
	request: NonNullable<TournamentMatchLoaderData["toRequest"]>;
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const formatDistanceToNow = useFormatDistanceToNow();
	useAutoRerender("ten seconds");

	return (
		<span
			className={styles.text}
			// the clock has moved on since the server rendered
			suppressHydrationWarning
		>
			{t("tournament:match.toRequest.requested", {
				team: tournament.teamById(request.tournamentTeamId)?.name ?? "",
				time: formatDistanceToNow(request.createdAt, { addSuffix: true }),
			})}
		</span>
	);
}
