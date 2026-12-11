// twin-of: RoundHeader.tsx@370e0cf2cc92
import { differenceInMinutes } from "date-fns";
import { type Accessor, createMemo } from "solid-js";
import { LocaleTime } from "~/components/LocaleTime";
import type { TournamentRoundMaps } from "~/db/tables-json";
import { useTournament } from "~/features/tournament/tournament-context";
import { leagueRoundPlayableAt } from "~/features/tournament/tournament-utils";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { databaseTimestampToDate } from "~/utils/dates";
import type { Unpacked } from "~/utils/types";
import * as Deadline from "../../core/Deadline";
import type { TournamentData } from "../../core/Tournament.server";
import styles from "./RoundHeader.module.css";

export function RoundHeader(props: {
	roundId: number;
	bracketIdx: number;
	name: string;
	bestOf?: number;
	showInfos?: boolean;
	maps?: TournamentRoundMaps | null;
	roundStartedAt?: number | null;
	matches?: Array<Unpacked<TournamentData["data"]["match"]>>;
}) {
	const tournament = useTournament();
	const leagueRoundStartDate = useLeagueRoundStartDate(
		() => props.bracketIdx,
		() => props.roundId,
	);

	const matches = () => props.matches ?? [];
	const countPrefix = () =>
		props.maps?.type === "PLAY_ALL" ? "Play all " : "Bo";

	const pickBanSuffix = () =>
		props.maps?.pickBan === "COUNTERPICK"
			? " (C)"
			: props.maps?.pickBan === "BAN_2"
				? " (B)"
				: "";

	return (
		<div class={styles.root}>
			<div class={styles.elimRoundHeader}>{props.name}</div>
			{props.showInfos && props.bestOf && !leagueRoundStartDate() ? (
				<div class={styles.elimRoundHeaderInfos}>
					<div>
						{countPrefix()}
						{props.bestOf}
						{pickBanSuffix()}
					</div>
					{props.roundStartedAt &&
					matches().length > 0 &&
					!tournament().isLan ? (
						<RoundTimer
							startedAt={props.roundStartedAt}
							bestOf={props.bestOf}
							matches={matches()}
						/>
					) : null}
				</div>
			) : leagueRoundStartDate() ? (
				<LeagueRoundStartDate date={leagueRoundStartDate()!} />
			) : (
				<div class={[styles.elimRoundHeaderInfos, "invisible"]}>Hidden</div>
			)}
		</div>
	);
}

function LeagueRoundStartDate(props: { date: Date }) {
	return (
		<div class={styles.elimRoundHeaderInfos}>
			<div>
				<LocaleTime
					date={props.date}
					options={{
						month: "numeric",
						day: "numeric",
					}}
					inline
					wallClock
				/>{" "}
				→
			</div>
		</div>
	);
}

function RoundTimer(props: {
	startedAt: number;
	bestOf: number;
	matches: Array<Unpacked<TournamentData["data"]["match"]>>;
}) {
	const now = useAutoRerender("minute", () => ({
		alignTo: databaseTimestampToDate(props.startedAt),
	}));

	const elapsedMinutes = () =>
		differenceInMinutes(now(), databaseTimestampToDate(props.startedAt));

	const worstStatus = () => {
		const matchStatuses = props.matches
			.filter((match) => match.startedAt)
			.map((match) => {
				const matchElapsedMinutes = differenceInMinutes(
					now(),
					databaseTimestampToDate(match.startedAt!),
				);
				const gamesCompleted =
					(match.opponent1?.score ?? 0) + (match.opponent2?.score ?? 0);

				return Deadline.matchStatus({
					elapsedMinutes: matchElapsedMinutes,
					gamesCompleted,
					maxGamesCount: props.bestOf,
				});
			});

		return matchStatuses.includes("error")
			? "error"
			: matchStatuses.includes("warning")
				? "warning"
				: "normal";
	};

	const displayText = () =>
		elapsedMinutes() >= 60 ? "1h+" : `${elapsedMinutes()}m`;

	return (
		<div
			class={[
				styles.roundTimer,
				{
					[styles.roundTimerWarning]: worstStatus() === "warning",
					[styles.roundTimerError]: worstStatus() === "error",
				},
			]}
		>
			{displayText()}
		</div>
	);
}

function useLeagueRoundStartDate(
	bracketIdx: Accessor<number>,
	roundId: Accessor<number>,
) {
	const tournament = useTournament();

	return createMemo(() => {
		if (!tournament().isLeague) return null;

		return leagueRoundPlayableAt(
			tournament(),
			tournament().bracketByIdx(bracketIdx()) ?? undefined,
			roundId(),
		);
	});
}
