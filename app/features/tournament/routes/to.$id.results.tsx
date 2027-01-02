import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import { createMemo, For, Match, Show, Switch } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { SendouButton } from "~/components/elements/Button";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { Flag } from "~/components/Flag";
import { InfoPopover } from "~/components/InfoPopover";
import { ShieldMinus } from "~/components/icons/lucide";
import { Placement } from "~/components/Placement";
import { Table } from "~/components/Table";
import { useTournament } from "~/features/tournament/tournament-context";
import { useSpoilerFree } from "~/hooks/useSpoilerFree";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { timeAgo } from "~/utils/dates";
import {
	SPR_INFO_URL,
	tournamentMatchPage,
	tournamentTeamPage,
} from "~/utils/urls";
import * as queries from "../api/tournament-queries";
import { TOURNAMENT } from "../tournament-constants";
import styles from "./to.$id.results.module.css";

export const route = defineFileRoute("/to/:id/results", {
	preload: ({ params }) => void queries.tournamentResults(params.id),
});

type TournamentResultsData = Awaited<
	ReturnType<typeof queries.tournamentResults>
>;

type ResultsStanding =
	TournamentResultsData["standings"]["standings"] extends Array<infer T>
		? T extends { standings: Array<infer U> }
			? U
			: T
		: never;

type DivisionStandings = Exclude<
	TournamentResultsData["standings"],
	{ type: "single" }
>["standings"];

export default function TournamentResultsPage(
	props: RouteProps<"/to/:id/results">,
) {
	const { t } = useTranslation(["common", "tournament"]);
	const data = createMemo(() => queries.tournamentResults(props.params.id));
	const tournament = useTournament();
	const { isCensored, reveal } = useSpoilerFree();

	const censored = () => {
		const withinSpoilerWindow =
			Temporal.Instant.compare(
				tournament().ctx.startsAt,
				timeAgo({ days: TOURNAMENT.VOD_VISIBILITY_DAYS }),
			) > 0;

		return withinSpoilerWindow && isCensored(tournament().ctx.id);
	};

	const singleStandings = () =>
		data().standings.type === "single"
			? (data().standings.standings as ResultsStanding[])
			: null;

	return (
		<Switch>
			<Match when={censored()}>
				<div class={styles.spoilerRevealContainer}>
					<SendouButton
						variant="outlined"
						size="big"
						onClick={() => reveal(tournament().ctx.id)}
						icon={<ShieldMinus />}
					>
						{t("common:spoilerFree.showResults")}
					</SendouButton>
				</div>
			</Match>
			<Match when={singleStandings()}>
				{(standings) => (
					<Show
						when={standings().length > 0}
						fallback={
							<div class="text-center text-lg font-semi-bold text-lighter">
								{t("tournament:results.empty")}
							</div>
						}
					>
						<div>
							<ResultsTable standings={standings()} />
						</div>
					</Show>
				)}
			</Match>
			<Match when={data().standings.standings as DivisionStandings}>
				{(divisions) => (
					<SendouTabs>
						<SendouTabList>
							<For each={divisions()} keyed={(division) => division.div}>
								{(division) => (
									<SendouTab id={division().div}>{division().div}</SendouTab>
								)}
							</For>
						</SendouTabList>
						<For each={divisions()} keyed={(division) => division.div}>
							{(division) => (
								<SendouTabPanel id={division().div}>
									{division().standings.length === 0 ? (
										<div class="text-center text-lg font-semi-bold text-lighter">
											{t("tournament:results.empty")}
										</div>
									) : (
										<ResultsTable standings={division().standings} />
									)}
								</SendouTabPanel>
							)}
						</For>
					</SendouTabs>
				)}
			</Match>
		</Switch>
	);
}

function ResultsTable(props: { standings: ResultsStanding[] }) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();

	const darkerBgByRow = createMemo(() =>
		alternatingPlacementGroups(props.standings),
	);

	return (
		<Table noRowHover>
			<thead>
				<tr>
					<th>{t("tournament:results.column.standing")}</th>
					<th>{t("tournament:team.label")}</th>
					<th>{t("tournament:results.column.roster")}</th>
					<th>{t("tournament:team.seed")}</th>
					{tournament().ctx.isFinalized ? (
						<th
							class="stack horizontal sm items-center"
							data-testid="spr-header"
						>
							{t("tournament:results.column.spr")}{" "}
							<InfoPopover tiny>
								<a
									href={SPR_INFO_URL}
									target="_blank"
									rel="noopener noreferrer"
								>
									{t("tournament:results.spr.full")}
								</a>
							</InfoPopover>
						</th>
					) : null}
					<th>{t("tournament:results.column.matches")}</th>
				</tr>
			</thead>
			<tbody>
				<For each={props.standings} keyed={(standing) => standing.team.id}>
					{(standing, i) => {
						const placement = () =>
							standing().placement === props.standings[i() - 1]?.placement
								? null
								: standing().placement;

						return (
							<tr
								class={
									darkerBgByRow()[i()] ? styles.standingsRowAlt : undefined
								}
							>
								<td class="text-md">
									{typeof placement() === "number" ? (
										<Placement placement={placement()!} size={36} />
									) : null}{" "}
								</td>
								<td>
									<a
										href={tournamentTeamPage({
											tournamentId: tournament().ctx.id,
											tournamentTeamId: standing().team.id,
										})}
										class={styles.standingsTeamName}
										data-testid="result-team-name"
										title={standing().team.name}
									>
										<Avatar
											size="xs"
											url={standing().team.logoUrl}
											identiconInput={standing().team.name}
										/>
										<span class={styles.standingsTeamNameText}>
											{standing().team.name}
										</span>
									</a>
								</td>
								<td>
									<For
										each={standing().roster}
										keyed={(player) => player.userId}
									>
										{(player) => (
											<div class="stack xxs horizontal items-center">
												{player().country ? (
													<Flag countryCode={player().country!} tiny />
												) : null}
												{player().username}
											</div>
										)}
									</For>
								</td>
								<td class="text-sm">{standing().team.seed}</td>
								{tournament().ctx.isFinalized ? (
									<td class="text-sm">
										{standing().spr > 0 ? "+" : ""}
										{standing().spr}
									</td>
								) : null}
								<td>
									<MatchHistoryRow matches={standing().matches} />
								</td>
							</tr>
						);
					}}
				</For>
			</tbody>
		</Table>
	);
}

function MatchHistoryRow(props: { matches: ResultsStanding["matches"] }) {
	return (
		<div class="stack horizontal xs">
			<For each={props.matches} keyed={(match) => match.id}>
				{(match, i) => (
					<>
						{i() !== 0 &&
						props.matches[i() - 1].bracketIdx !== match().bracketIdx ? (
							<div class={styles.standingsDivider} />
						) : null}
						<MatchResultSquare result={match().result} matchId={match().id}>
							{match().vsSeed}
						</MatchResultSquare>
					</>
				)}
			</For>
		</div>
	);
}

function MatchResultSquare(props: {
	result: "win" | "loss";
	matchId: number;
	children: JSX.Element;
}) {
	const tournament = useTournament();

	return (
		<a
			href={tournamentMatchPage({
				matchId: props.matchId,
				tournamentId: tournament().ctx.id,
			})}
			class={[
				styles.standingsMatchResultSquare,
				{
					[styles.standingsMatchResultSquareWin]: props.result === "win",
					[styles.standingsMatchResultSquareLoss]: props.result === "loss",
				},
			]}
		>
			{props.children}
		</a>
	);
}

function alternatingPlacementGroups(standings: ResultsStanding[]) {
	const result: boolean[] = [];
	let darker = false;
	for (const [i, standing] of standings.entries()) {
		if (standing.placement !== standings[i - 1]?.placement) {
			darker = !darker;
		}
		result.push(darker);
	}
	return result;
}
