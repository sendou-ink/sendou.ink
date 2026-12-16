import { Show } from "solid-js";
import { ActionButton } from "~/components/ActionButton";
import { SendouButton } from "~/components/elements/Button";
import { LifeBuoy } from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import * as TournamentHelpdesk from "~/features/helpdesk/core/TournamentHelpdesk";
import { useTournament } from "~/features/tournament/tournament-context";
import { matchSchema } from "~/features/tournament-bracket/tournament-bracket-schemas";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as ToRequest from "../core/ToRequest";
import type { TournamentMatchLoaderData } from "../loaders/to.$id.matches.$mid.server";
import { useMatch } from "../match-page-context";
import styles from "./TournamentMatchToRequest.module.css";

/** The match's open TO request on the admin tab, where an organizer takes it ("I'm on it"). */
export function TournamentMatchToRequest(props: {
	data: TournamentMatchLoaderData;
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const user = useUser();

	return (
		<Show when={props.data.toRequest}>
			{(request) => (
				<div class={styles.request} data-testid="to-request">
					<LifeBuoy class={styles.icon} />
					<RequestedText request={request()} />
					{tournament().isOrganizer(user()) ? (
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
			)}
		</Show>
	);
}

/** "Request TO" among the action tab's buttons for the teams, disabled as "TO requested" until an organizer takes it. */
export function RequestToButton(props: { data: TournamentMatchLoaderData }) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const match = useMatch();
	const requestTo = useActionSubmit(matchSchema);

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
				isPending={requestTo.state() !== "idle"}
				isDisabled={isRequested()}
				onClick={() => requestTo.submit("REQUEST_TO", {})}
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
	request: NonNullable<TournamentMatchLoaderData["toRequest"]>;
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
