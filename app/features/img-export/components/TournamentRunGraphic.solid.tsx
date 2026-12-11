// twin-of: TournamentRunGraphic.tsx@5d8e929b7d97

import * as R from "remeda";
import { For } from "solid-js";
import { ArrowDown } from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { tournamentTeamPage } from "~/utils/urls";
import {
	GraphicBoxLabel,
	GraphicContainer,
	GraphicPlacementCell,
	GraphicScore,
	GraphicSectionDivider,
	GraphicStat,
	GraphicStatsRow,
	type GraphicTeam,
	GraphicTeamRow,
	GraphicTeamsList,
	GraphicWonLost,
} from "./Graphic";
import {
	TournamentGraphicFooter,
	TournamentGraphicHeader,
	type TournamentResultsGraphicTeam,
} from "./TournamentResultsGraphic";
import styles from "./TournamentRunGraphic.module.css";

const ROUND_NAME_ONE_LINE_MAX_LENGTH = 9;

const SERIES_WIN_DATE_FORMAT_OPTIONS: Intl.DateTimeFormatOptions = {
	day: "numeric",
	month: "short",
	year: "numeric",
};

export interface TournamentRunGraphicSeriesWin {
	name: string;
	startTime: Date;
}

export interface TournamentRunGraphicMatch {
	opponent: GraphicTeam;
	ownScore: number;
	opponentScore: number;
	roundName: string;
	bracketName: string;
}

export function TournamentRunGraphic(props: {
	tournamentId: number;
	tournamentTeamId: number;
	tournamentName: string;
	startTime: Date;
	logoUrl?: string;
	tier?: number;
	organization?: { name: string; avatarUrl?: string };
	team: TournamentResultsGraphicTeam;
	seed?: number;
	matches: TournamentRunGraphicMatch[];
	teamsCount: number;
	playersCount: number;
	seriesWins?: {
		totalCount: number;
		first: TournamentRunGraphicSeriesWin;
		latest?: TournamentRunGraphicSeriesWin;
	};
}) {
	const { t } = useTranslation(["tournament"]);

	const setsWon = () =>
		props.matches.filter((match) => match.ownScore > match.opponentScore)
			.length;
	const setsLost = () => props.matches.length - setsWon();
	const mapsWon = () => R.sumBy(props.matches, (match) => match.ownScore);
	const mapsLost = () => R.sumBy(props.matches, (match) => match.opponentScore);

	return (
		<GraphicContainer>
			<TournamentGraphicHeader
				tournamentName={props.tournamentName}
				startTime={props.startTime}
				logoUrl={props.logoUrl}
				tier={props.tier}
				organization={props.organization}
			/>
			<GraphicTeamRow as="div" team={props.team} class={styles.ownTeamRow} />
			<GraphicStatsRow>
				<GraphicStat label={t("tournament:team.placement")}>
					<GraphicPlacementCell placement={props.team.placement} />
				</GraphicStat>
				{typeof props.seed === "number" ? (
					<GraphicStat label={t("tournament:team.seed")}>
						{props.seed}
					</GraphicStat>
				) : null}
				<GraphicStat label={t("tournament:run.sets")}>
					<GraphicWonLost won={setsWon()} lost={setsLost()} />
				</GraphicStat>
				<GraphicStat label={t("tournament:run.maps")}>
					<GraphicWonLost won={mapsWon()} lost={mapsLost()} />
				</GraphicStat>
			</GraphicStatsRow>
			{props.team.placement === 1 && props.seriesWins ? (
				<GraphicStatsRow>
					<SeriesWinStat
						label={t("tournament:run.firstTitle")}
						win={props.seriesWins.first}
					/>
					{props.seriesWins.latest ? (
						<SeriesWinStat
							label={t("tournament:run.latestTitle")}
							win={props.seriesWins.latest}
						/>
					) : null}
					<GraphicStat label={t("tournament:run.seriesTitles")}>
						<span class={styles.seriesTitlesCount}>
							{props.seriesWins.totalCount}
						</span>
					</GraphicStat>
				</GraphicStatsRow>
			) : null}
			<GraphicTeamsList>
				<For each={props.matches}>
					{(match, index) => (
						<>
							{index() > 0 &&
							props.matches[index() - 1].bracketName !== match.bracketName ? (
								<GraphicSectionDivider as="li">
									<ArrowDown size={14} />
									{t("tournament:run.qualifiedFor", {
										bracket: match.bracketName,
									})}
								</GraphicSectionDivider>
							) : null}
							<GraphicTeamRow
								class={styles.matchRow}
								team={match.opponent}
								leading={
									<div class={styles.matchLeading}>
										<GraphicBoxLabel class={styles.roundName}>
											{roundNameLines(match.roundName).map((line) => (
												<div>{line}</div>
											))}
										</GraphicBoxLabel>
										<GraphicScore
											ownScore={match.ownScore}
											opponentScore={match.opponentScore}
										/>
									</div>
								}
							/>
						</>
					)}
				</For>
			</GraphicTeamsList>
			<TournamentGraphicFooter
				teamsCount={props.teamsCount}
				playersCount={props.playersCount}
				path={tournamentTeamPage({
					tournamentId: props.tournamentId,
					tournamentTeamId: props.tournamentTeamId,
				})}
			/>
		</GraphicContainer>
	);
}

function roundNameLines(roundName: string) {
	const words = roundName.split(" ");

	if (
		roundName.length <= ROUND_NAME_ONE_LINE_MAX_LENGTH ||
		words.length === 1
	) {
		return [roundName];
	}

	const splitIndex =
		R.firstBy(R.range(1, words.length), (index) =>
			longestLineLength(words, index),
		) ?? 1;

	return [
		words.slice(0, splitIndex).join(" "),
		words.slice(splitIndex).join(" "),
	];
}

function longestLineLength(words: string[], splitIndex: number) {
	return Math.max(
		words.slice(0, splitIndex).join(" ").length,
		words.slice(splitIndex).join(" ").length,
	);
}

function SeriesWinStat(props: {
	label: string;
	win: TournamentRunGraphicSeriesWin;
}) {
	return (
		<GraphicStat label={props.label}>
			<div class={styles.seriesWin}>
				<div class={[styles.seriesWinName, "truncate"]}>{props.win.name}</div>
				<LocaleTime
					date={props.win.startTime}
					options={SERIES_WIN_DATE_FORMAT_OPTIONS}
					class={styles.seriesWinDate}
				/>
			</div>
		</GraphicStat>
	);
}
