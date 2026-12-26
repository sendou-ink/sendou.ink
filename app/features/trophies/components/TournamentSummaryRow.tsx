import { Users } from "~/components/icons/lucide";
import { TierPill } from "~/components/TierPill";
import {
	type TournamentStatus,
	tournamentLandingPage,
} from "~/features/tournament/tournament-urls";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import { useHydrated } from "~/hooks/useHydrated";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import { smallImageUrl } from "~/utils/urls";
import styles from "./TournamentSummaryRow.module.css";

export function TournamentSummaryRow(props: {
	tournament: {
		tournamentId: number;
		tournamentStatus: TournamentStatus | null;
		name: string;
		logoUrl: string;
		teamsCount: number | null;
		tier?: number | null;
		tentativeTier?: number | null;
		startTime?: number | null;
	};
	class?: string;
}) {
	const { t } = useTranslation(["trophies"]);
	const isHydrated = useHydrated();
	const formatDistanceToNow = useFormatDistanceToNow();
	const { formatter } = useDateTimeFormat({
		day: "numeric",
		month: "short",
		year: "numeric",
	});

	const isUpcoming = () =>
		Boolean(
			props.tournament.startTime &&
				databaseTimestampToDate(props.tournament.startTime) > new Date(),
		);

	return (
		<a
			href={tournamentLandingPage({
				tournamentId: props.tournament.tournamentId,
				status: props.tournament.tournamentStatus,
			})}
			class={[styles.row, props.class]}
		>
			<img
				src={smallImageUrl(props.tournament.logoUrl)}
				alt=""
				width={32}
				height={32}
				class={styles.logo}
			/>
			<div class="stack xxs">
				<span class={styles.name}>
					<p>{props.tournament.name}</p>
					{props.tournament.tier ? (
						<TierPill tier={props.tournament.tier} />
					) : props.tournament.tentativeTier ? (
						<TierPill tier={props.tournament.tentativeTier} isTentative />
					) : null}
					{isUpcoming() ? (
						<span class={styles.upcomingPill}>
							{t("trophies:details.upcoming")}
						</span>
					) : null}
				</span>
				<div class={styles.meta}>
					<span class={styles.metaItem}>
						<Users class={styles.metaIcon} />
						{props.tournament.teamsCount}
					</span>
					{props.tournament.startTime ? (
						isUpcoming() ? (
							<time
								class={[styles.metaItem, { invisible: !isHydrated() }]}
								datetime={databaseTimestampToDate(
									props.tournament.startTime,
								).toISOString()}
							>
								{isHydrated()
									? formatDistanceToNow(props.tournament.startTime, {
											addSuffix: true,
										})
									: "Placeholder"}
							</time>
						) : (
							<span class={styles.metaItem}>
								{formatter().format(props.tournament.startTime)}
							</span>
						)
					) : null}
				</div>
			</div>
		</a>
	);
}
