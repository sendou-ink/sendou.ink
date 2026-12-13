import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Avatar } from "~/components/Avatar";
import { useTournament } from "~/features/tournament/tournament-context";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import type { CommonUser } from "~/utils/kysely.server";
import { tournamentMatchPage } from "~/utils/urls";
import type { TeamMatch } from "../core/TournamentHelpdesk";
import { HelpdeskCategoryIcon } from "./HelpdeskCategoryIcon";
import styles from "./HelpdeskToRequestCard.module.css";

/** A match where a team asked for a TO, as a card among the inbox's open posts, linking to its match page. */
export function HelpdeskToRequestCard({
	request,
}: {
	request: {
		matchId: number;
		createdAt: number;
		requestedBy: CommonUser;
		teamName: string;
		match: TeamMatch | null;
	};
}) {
	const { t } = useTranslation(["helpdesk"]);
	const tournament = useTournament();
	const formatDistanceToNow = useFormatDistanceToNow();

	return (
		<Link
			to={tournamentMatchPage({
				tournamentId: tournament.ctx.id,
				matchId: request.matchId,
			})}
			className={styles.card}
			data-testid="helpdesk-to-request"
		>
			<div className={styles.header}>
				<HelpdeskCategoryIcon category="TO_REQUEST" size="sm" />
				<span className={styles.title}>{t("helpdesk:toRequest.title")}</span>
				<span className={styles.age}>
					{formatDistanceToNow(request.createdAt, { addSuffix: true })}
				</span>
			</div>
			<div className={styles.match}>
				{[
					request.match?.roundName,
					request.match
						? t("helpdesk:toRequest.teams", {
								team: request.teamName,
								opponent: request.match.opponentName,
							})
						: request.teamName,
				]
					.filter(Boolean)
					.join(" · ")}
			</div>
			<div className={styles.requester}>
				<Avatar user={request.requestedBy} size="xxxs" />
				<span className={styles.username}>
					{t("helpdesk:toRequest.requestedBy", {
						user: request.requestedBy.username,
						team: request.teamName,
					})}
				</span>
			</div>
		</Link>
	);
}
