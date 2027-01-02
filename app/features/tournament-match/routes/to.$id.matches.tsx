import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import * as R from "remeda";
import { children, For, Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { SendouSelect, SendouSelectItem } from "~/components/elements/Select";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { Tv } from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import { useTournament } from "~/features/tournament/tournament-context";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	useLocationSearchParams,
	useSearchParamsTyped,
} from "~/modules/search-params/hooks";
import { tournamentMatchPage } from "~/utils/urls";
import type { TournamentMatchesMatch } from "../api/tournament-match-queries";
import * as queries from "../api/tournament-match-queries";
import {
	ALL_DIVISIONS,
	TOURNAMENT_MATCHES_TABS,
	type TournamentMatchesTab,
	tournamentMatchesSearchParams,
} from "../tournament-matches-search-params";
import styles from "./to.$id.matches.module.css";

export const route = defineFileRoute("/to/:id/matches", {
	preload: ({ params, location }) =>
		void queries.tournamentMatches(
			params.id,
			tournamentMatchesSearchParams.parse(new URLSearchParams(location.search))
				.division,
		),
});

const TIME_FORMAT: Intl.DateTimeFormatOptions = {
	weekday: "short",
	month: "short",
	day: "numeric",
	hour: "numeric",
	minute: "2-digit",
};

export default function TournamentMatchesPage(
	props: RouteProps<"/to/:id/matches">,
) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const [params, setParams] = useSearchParamsTyped(
		tournamentMatchesSearchParams,
	);
	const locationParams = useLocationSearchParams(tournamentMatchesSearchParams);
	const data = createLiveData(queries.tournamentMatches, () => [
		props.params.id,
		locationParams().division,
	]);

	useLiveQueries([queries.tournamentMatches.key]);

	const isTab = (value: unknown): value is TournamentMatchesTab =>
		TOURNAMENT_MATCHES_TABS.some((candidate) => candidate === value);

	const divisionItems = () => [
		{
			id: ALL_DIVISIONS,
			name: t("tournament:matches.allDivisions"),
		},
		...tournament().leagueDivisions.map((division) => ({
			id: String(division.idx),
			name: division.name,
		})),
	];

	return (
		<div class="stack md">
			{tournament().leagueDivisions.length > 1 ? (
				<SendouSelect
					aria-label={t("tournament:matches.division")}
					items={divisionItems()}
					selectedKey={
						data().divisionIdx === null
							? ALL_DIVISIONS
							: String(data().divisionIdx)
					}
					onSelectionChange={(key) =>
						setParams({
							division: key === ALL_DIVISIONS ? ALL_DIVISIONS : Number(key),
						})
					}
					class={styles.divisionSelect}
					data-testid="matches-division-select"
				>
					{(item: { id: string; name: string }) => (
						<SendouSelectItem id={item.id}>{item.name}</SendouSelectItem>
					)}
				</SendouSelect>
			) : null}
			<SendouTabs
				selectedKey={params().tab}
				onSelectionChange={(key) => {
					if (isTab(key)) setParams({ tab: key });
				}}
			>
				<SendouTabList>
					{TOURNAMENT_MATCHES_TABS.map((key) => (
						<SendouTab id={key} data-testid={`matches-tab-${key}`}>
							{t(`tournament:matches.tabs.${key}`)}
						</SendouTab>
					))}
				</SendouTabList>
				<SendouTabPanel id="scheduled">
					<ScheduledSets matches={data().matches} />
				</SendouTabPanel>
				<SendouTabPanel id="unscheduled">
					<UnscheduledSets matches={data().matches} />
				</SendouTabPanel>
				<SendouTabPanel id="past">
					<PastSets matches={data().matches} />
				</SendouTabPanel>
			</SendouTabs>
		</div>
	);
}

function ScheduledSets(props: { matches: Array<TournamentMatchesMatch> }) {
	const { t } = useTranslation(["tournament"]);

	const scheduled = () =>
		R.sortBy(
			props.matches.filter(
				(match) => match.scheduledAt !== null && match.winnerTeamId === null,
			),
			(match) => match.scheduledAt?.epochMilliseconds ?? 0,
		);

	return (
		<Show
			when={scheduled().length > 0}
			fallback={
				<EmptyState>{t("tournament:matches.empty.scheduled")}</EmptyState>
			}
		>
			<ul class={styles.list} data-testid="scheduled-sets">
				<For each={scheduled()} keyed={(match) => match.id}>
					{(match) => (
						<SetRow match={match()} badges={<SetBadges match={match()} />}>
							<Show when={match().scheduledAt}>
								{(scheduledAt) => (
									<LocaleTime
										date={scheduledAt()}
										options={TIME_FORMAT}
										class={styles.time}
										inline
									/>
								)}
							</Show>
						</SetRow>
					)}
				</For>
			</ul>
		</Show>
	);
}

function UnscheduledSets(props: { matches: Array<TournamentMatchesMatch> }) {
	const { t } = useTranslation(["tournament"]);

	const sorted = () =>
		R.sortBy(
			props.matches.filter((match) => match.isSchedulable),
			(match) => match.bracketIdx,
			(match) => match.roundNumber,
			(match) => match.roundName,
		);

	return (
		<Show
			when={sorted().length > 0}
			fallback={
				<EmptyState>{t("tournament:matches.empty.unscheduled")}</EmptyState>
			}
		>
			<ul class={styles.list} data-testid="unscheduled-sets">
				<For each={sorted()} keyed={(match) => match.id}>
					{(match) => <SetRow match={match()} />}
				</For>
			</ul>
		</Show>
	);
}

function PastSets(props: { matches: Array<TournamentMatchesMatch> }) {
	const { t } = useTranslation(["tournament"]);

	const past = () =>
		R.sortBy(
			props.matches.filter((match) => match.winnerTeamId !== null),
			[
				(match) =>
					(match.lastResultAt ?? match.scheduledAt)?.epochMilliseconds ?? 0,
				"desc",
			],
		);

	return (
		<Show
			when={past().length > 0}
			fallback={<EmptyState>{t("tournament:matches.empty.past")}</EmptyState>}
		>
			<ul class={styles.list} data-testid="past-sets">
				<For each={past()} keyed={(match) => match.id}>
					{(match) => (
						<SetRow match={match()} showScore>
							<Show when={match().lastResultAt}>
								{(lastResultAt) => (
									<LocaleTime
										date={lastResultAt()}
										options={TIME_FORMAT}
										class={styles.muted}
										inline
									/>
								)}
							</Show>
						</SetRow>
					)}
				</For>
			</ul>
		</Show>
	);
}

function SetRow(props: {
	match: TournamentMatchesMatch;
	showScore?: boolean;
	badges?: JSX.Element;
	children?: JSX.Element;
}) {
	const tournament = useTournament();
	const showScore = () => props.showScore ?? false;
	const badges = children(() => props.badges);

	return (
		<li
			class={[styles.row, { [styles.ownRow]: props.match.isOwn }]}
			data-testid={`set-row-${props.match.id}`}
		>
			<a
				href={tournamentMatchPage({
					tournamentId: tournament().ctx.id,
					matchId: props.match.id,
				})}
				class={styles.rowLink}
			>
				<span class={styles.round}>
					{tournament().leagueDivisions.length > 1 && !showScore()
						? `${props.match.bracketName} · `
						: null}
					{props.match.roundName}
				</span>
				<span class={styles.badges}>{badges()}</span>
				<span class={styles.teams}>
					<For each={props.match.teams} keyed={(team) => team.id}>
						{(team, index) => (
							<span
								class={[
									styles.team,
									{
										[styles.loser]:
											showScore() && props.match.winnerTeamId !== team().id,
									},
								]}
							>
								{index() === 1 ? <span class={styles.vs}>vs.</span> : null}
								<Avatar
									size="xxs"
									url={team().logoUrl ?? undefined}
									identiconInput={team().name}
								/>
								<span class="truncate">{team().name}</span>
								{showScore() ? (
									<span class={styles.score}>{team().score}</span>
								) : null}
							</span>
						)}
					</For>
				</span>
				<span class={styles.meta}>{props.children}</span>
			</a>
		</li>
	);
}

function SetBadges(props: { match: TournamentMatchesMatch }) {
	const { t } = useTranslation(["tournament"]);

	return (
		<>
			{props.match.isLive ? (
				<span class={[styles.badge, styles.liveBadge]} data-testid="live-badge">
					{t("tournament:matches.live")}
				</span>
			) : null}
			{props.match.isCasted ? (
				<span class={styles.badge} data-testid="cast-badge">
					<Tv size={12} /> {t("tournament:matches.cast")}
				</span>
			) : null}
		</>
	);
}

function EmptyState(props: { children: JSX.Element }) {
	return (
		<div class="text-center text-lighter font-semi-bold py-4">
			{props.children}
		</div>
	);
}
