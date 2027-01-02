import { Avatar } from "~/components/Avatar";
import { useTournament } from "~/features/tournament/tournament-context";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { CommonUser } from "~/utils/kysely.server";
import { tournamentMatchPage } from "~/utils/urls";
import type { TeamMatch } from "../core/TournamentHelpdesk";
import { HelpdeskCategoryIcon } from "./HelpdeskCategoryIcon";
import styles from "./HelpdeskToRequestCard.module.css";

/** A match where a team asked for a TO, as a card among the inbox's open posts, linking to its match page. */
export function HelpdeskToRequestCard(props: {
	request: {
		matchId: number;
		createdAt: Temporal.Instant;
		requestedBy: CommonUser;
		teamName: string;
		match: TeamMatch | null;
	};
}) {
	const { t } = useTranslation(["helpdesk"]);
	const tournament = useTournament();
	const formatDistanceToNow = useFormatDistanceToNow();

	const matchText = () =>
		[
			props.request.match?.roundName,
			props.request.match
				? t("helpdesk:toRequest.teams", {
						team: props.request.teamName,
						opponent: props.request.match.opponentName,
					})
				: props.request.teamName,
		]
			.filter(Boolean)
			.join(" · ");

	return (
		<a
			href={tournamentMatchPage({
				tournamentId: tournament().ctx.id,
				matchId: props.request.matchId,
			})}
			class={styles.card}
			data-testid="helpdesk-to-request"
		>
			<div class={styles.header}>
				<HelpdeskCategoryIcon category="TO_REQUEST" size="sm" />
				<span class={styles.title}>{t("helpdesk:toRequest.title")}</span>
				<span class={styles.age}>
					{formatDistanceToNow(props.request.createdAt, { addSuffix: true })}
				</span>
			</div>
			<div class={styles.match}>{matchText()}</div>
			<div class={styles.requester}>
				<Avatar user={props.request.requestedBy} size="xxxs" />
				<span class={styles.username}>
					{t("helpdesk:toRequest.requestedBy", {
						user: props.request.requestedBy.username,
						team: props.request.teamName,
					})}
				</span>
			</div>
		</a>
	);
}
