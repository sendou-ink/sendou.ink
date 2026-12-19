import { Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { LifeBuoy } from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import * as TournamentHelpdesk from "~/features/helpdesk/core/TournamentHelpdesk";
import { useTournament } from "~/features/tournament/tournament-context";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as ToRequest from "../core/ToRequest";
import { type TournamentMatchData, useMatch } from "../match-page-context";
import styles from "./TournamentMatchToRequest.module.css";

/** The match's open TO request on the admin tab, where an organizer takes it ("I'm on it"). */
export function TournamentMatchToRequest(props: { data: TournamentMatchData }) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const user = useUser();
	const match = useMatch();

	return (
		<Show when={props.data.toRequest}>
			{(request) => (
				<div class={styles.request} data-testid="to-request">
					<LifeBuoy class={styles.icon} />
					<RequestedText request={request()} />
					{tournament().isOrganizer(user()) ? (
						<SendouButton
							size="small"
							variant="outlined-warning"
							isPending={match.mutations.clearToRequest.pending()}
							onClick={() => void match.mutations.clearToRequest(match.ref())}
							testId="clear-to-request-button"
						>
							{t("tournament:match.toRequest.onIt")}
						</SendouButton>
					) : null}
				</div>
			)}
		</Show>
	);
}

/** "Request TO" among the action tab's buttons for the teams, disabled as "TO requested" until an organizer takes it. */
export function RequestToButton(props: { data: TournamentMatchData }) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const match = useMatch();

	const canRequest = () =>
		ToRequest.canRequest({
			helpdeskEnabled: TournamentHelpdesk.settingsOf(tournament().ctx.settings)
				.enabled,
			isFinalized: Boolean(tournament().ctx.isFinalized),
			matchStatus: props.data.match.status,
			viewerTeamId: match.ownTeamId(),
		});
	const isRequested = () => Boolean(props.data.toRequest);

	return (
		<Show when={canRequest()}>
			<SendouButton
				variant="minimal"
				size="miniscule"
				icon={<LifeBuoy size={16} />}
				isPending={match.mutations.requestTo.pending()}
				isDisabled={isRequested()}
				onClick={() => void match.mutations.requestTo(match.ref())}
				testId="request-to-button"
			>
				{isRequested()
					? t("tournament:match.toRequest.buttonRequested")
					: t("tournament:match.toRequest.button")}
			</SendouButton>
		</Show>
	);
}

function RequestedText(props: {
	request: NonNullable<TournamentMatchData["toRequest"]>;
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const formatDistanceToNow = useFormatDistanceToNow();
	const tick = useAutoRerender("ten seconds");

	const requestedAgo = () => {
		tick();
		return formatDistanceToNow(props.request.createdAt, { addSuffix: true });
	};

	return (
		<span class={styles.text}>
			{t("tournament:match.toRequest.requested", {
				team: tournament().teamById(props.request.tournamentTeamId)?.name ?? "",
				time: requestedAgo(),
			})}
		</span>
	);
}
