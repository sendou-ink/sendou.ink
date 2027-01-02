import { type RouteProps, revalidate } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { useHead } from "@solidjs/web";
import {
	createEffect,
	createMemo,
	createSignal,
	For,
	onSettled,
	Show,
} from "solid-js";
import { Clock } from "~/components/icons/lucide";
import { scheduleBroadcastRevalidation } from "~/features/chat/revalidation-scope";
import { HEARTBEAT_INTERVAL_MS } from "~/features/events/events-types";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { useHydrated } from "~/hooks/useHydrated";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { earliest } from "~/utils/dates";
import { metaTitle } from "~/utils/meta-tags";
import { tournamentStationsDisplayPage } from "~/utils/urls";
import * as tournamentStationsQueries from "../api/tournament-stations-queries";
import {
	type TournamentStationsDisplayData,
	tournamentStationsDisplay,
} from "../api/tournament-stations-queries";
import type {
	StationsDisplayMatch,
	StationsDisplaySide,
	StationsDisplayStation,
} from "../core/StationsDisplay";
import { useStartsInText } from "../tournament-stations-hooks";
import type { StationsDisplayStreamMessage } from "../tournament-stations-types";
import styles from "./to.$id_.stations.display.module.css";

export const route = defineFileRoute("/to/:id/stations/display", {
	preload: ({ params }) =>
		void tournamentStationsQueries.tournamentStationsDisplay(params.id),
	info: { bare: true },
});

/** A connection that went this long without a heartbeat is dead without having errored, so it's opened again. */
const STREAM_SILENCE_LIMIT_MS = HEARTBEAT_INTERVAL_MS * 2.5;
const CATCH_UP_SPREAD_MS = 1_500;

export default function TournamentStationsDisplayPage(
	props: RouteProps<"/to/:id/stations/display">,
) {
	const data = createMemo(() => tournamentStationsDisplay(props.params.id));

	useHead(() => metaTitle({ title: `Stations · ${data().tournamentName}` }));

	useStationsDisplayStream(() => ({
		tournamentId: data().tournamentId,
		topicsKey: data().topicsKey,
	}));

	return (
		<div class={styles.screen} data-theme="dark">
			<header class={styles.header}>
				<img
					src={data().logoUrl}
					alt=""
					class={styles.logo}
					width={125}
					height={125}
				/>
				<h1 class={styles.tournamentName}>{data().tournamentName}</h1>
				<LastUpdated loadedAt={data().loadedAt} />
			</header>
			<DisplayContent data={data()} />
		</div>
	);
}

function DisplayContent(props: { data: TournamentStationsDisplayData }) {
	const { t } = useTranslation(["tournament"]);

	return (
		<Show
			when={!props.data.isFinalized}
			fallback={
				<p class={styles.notice}>
					{t("tournament:stations.display.finalized")}
				</p>
			}
		>
			<Show
				when={props.data.stations.length > 0}
				fallback={
					<p class={styles.notice}>
						{t("tournament:stations.display.noStations")}
					</p>
				}
			>
				{!props.data.hasStarted ? (
					<p class={styles.notice}>
						{t("tournament:stations.board.notStarted")}
					</p>
				) : null}
				<main class={styles.grid}>
					<For each={props.data.stations} keyed={(station) => station.id}>
						{(station) => <StationCard station={station()} />}
					</For>
				</main>
				{props.data.waiting.length > 0 ? (
					<WaitingStrip matches={props.data.waiting} />
				) : null}
			</Show>
		</Show>
	);
}

function StationCard(props: { station: StationsDisplayStation }) {
	const { t } = useTranslation(["tournament"]);

	return (
		<section
			class={styles.station}
			aria-label={props.station.name}
			data-testid={`display-station-${props.station.id}`}
		>
			<div class={styles.stationHeader}>
				<h2 class={styles.stationName}>{props.station.name}</h2>
				{props.station.locationNote ? (
					<span class={styles.locationNote}>{props.station.locationNote}</span>
				) : null}
			</div>
			<div
				class={styles.slot}
				data-testid={`display-station-${props.station.id}-now`}
			>
				<Show
					when={props.station.now}
					fallback={
						<span class={styles.free}>
							{t("tournament:stations.display.free")}
						</span>
					}
				>
					{(now) => (
						<>
							<span class={[styles.slotLabel, styles.slotLabelNow]}>
								{t("tournament:stations.board.now")}
							</span>
							<DisplayMatch match={now()} showScore />
						</>
					)}
				</Show>
			</div>
			<Show when={props.station.next}>
				{(next) => (
					<div
						class={[styles.slot, styles.slotNext]}
						data-testid={`display-station-${props.station.id}-next`}
					>
						<span class={styles.slotLabel}>
							{t("tournament:stations.board.next")}
						</span>
						<DisplayMatch match={next()} />
					</div>
				)}
			</Show>
		</section>
	);
}

function DisplayMatch(props: {
	match: StationsDisplayMatch;
	showScore?: boolean;
}) {
	const { t } = useTranslation(["common"]);
	const startsIn = useStartsInText(() => props.match.eta);
	const hasScore = () =>
		(props.showScore ?? false) && props.match.score.some((score) => score > 0);

	return (
		<div class={styles.match}>
			<span class={styles.matchMeta}>
				<span class={styles.matchName}>{props.match.name}</span>
				<Show when={startsIn()}>
					{(text) => (
						<span class={styles.eta}>
							{t("common:globalStatus.startsIn", { time: text() })}
						</span>
					)}
				</Show>
			</span>
			<For each={props.match.sides} keyed={false}>
				{(side, idx) => (
					<div class={styles.side}>
						<SideName side={side()} />
						{hasScore() ? (
							<span class={styles.score}>{props.match.score[idx]}</span>
						) : null}
					</div>
				)}
			</For>
		</div>
	);
}

function LastUpdated(props: { loadedAt: number }) {
	const { t } = useTranslation(["tournament"]);
	const formatDistanceToNow = useFormatDistanceToNow();
	const isHydrated = useHydrated();
	// consumed so the text moves on between refetches
	const now = useAutoRerender("ten seconds");

	return (
		<Show when={isHydrated()}>
			<span class={styles.lastUpdated} data-testid="display-last-updated">
				{t("tournament:stations.display.lastUpdated", {
					time: formatDistanceToNow(
						earliest(
							Temporal.Instant.fromEpochMilliseconds(props.loadedAt),
							now(),
						),
						{
							addSuffix: true,
						},
					),
				})}
			</span>
		</Show>
	);
}

function SideName(props: { side: StationsDisplaySide }) {
	const { t } = useTranslation(["tournament"]);

	return (
		<Show
			when={props.side?.type === "TEAM" ? props.side : null}
			fallback={
				<span class={[styles.teamName, styles.teamNameUnknown]}>
					{props.side?.type === "WINNER_OF"
						? t("tournament:stations.display.winnerOf", {
								match: props.side.matchName,
							})
						: props.side?.type === "LOSER_OF"
							? t("tournament:stations.display.loserOf", {
									match: props.side.matchName,
								})
							: t("tournament:match.tbd")}
				</span>
			}
		>
			{(team) => <span class={styles.teamName}>{team().name}</span>}
		</Show>
	);
}

/** The waiting matches in play order, as many as fit the screen's remaining space, the rest counted in a last cell. */
function WaitingStrip(props: { matches: StationsDisplayMatch[] }) {
	const { t } = useTranslation(["tournament"]);
	let listElement: HTMLOListElement | undefined;
	const cells = useVisibleGridCells(() => listElement);

	const shownCount = () =>
		cells() === null || props.matches.length <= cells()!
			? props.matches.length
			: Math.max(cells()! - 1, 0);
	const hiddenCount = () => props.matches.length - shownCount();

	return (
		<section class={styles.waiting} data-testid="display-waiting">
			<h2 class={styles.waitingTitle}>
				{t("tournament:stations.display.waiting")}
			</h2>
			<ol
				ref={(element) => {
					listElement = element;
				}}
				class={styles.waitingList}
			>
				<For
					each={props.matches.slice(0, shownCount())}
					keyed={(match) => match.id}
				>
					{(match) => <WaitingMatch match={match()} />}
				</For>
				{hiddenCount() > 0 ? (
					<li
						class={[styles.waitingMatch, styles.waitingMore]}
						data-testid="display-waiting-more"
					>
						{t("tournament:stations.display.moreWaiting", {
							number: hiddenCount(),
						})}
					</li>
				) : null}
			</ol>
		</section>
	);
}

function WaitingMatch(props: { match: StationsDisplayMatch }) {
	const { t } = useTranslation(["tournament", "common"]);
	const startsIn = useStartsInText(() => props.match.eta);

	return (
		<li class={styles.waitingMatch} data-testid="display-waiting-match">
			<span class={styles.waitingMeta}>
				<span class={styles.matchName}>{props.match.name}</span>
				<Show when={startsIn()}>
					{(text) => (
						<span
							class={[styles.eta, styles.waitingEta]}
							title={t("common:startsIn.explanation")}
						>
							<Clock class={styles.etaIcon} aria-hidden="true" />
							{text()}
						</span>
					)}
				</Show>
			</span>
			<span class={styles.waitingTeams}>
				<SideName side={props.match.sides[0]} />
				<span class={styles.vs}>{t("tournament:team.vs")}</span>
				<SideName side={props.match.sides[1]} />
			</span>
		</li>
	);
}

/** How many cells of the grid fit its height (its whole rows times its columns), `null` until measured. */
function useVisibleGridCells(element: () => HTMLElement | undefined) {
	const [cells, setCells] = createSignal<number | null>(null);

	onSettled(() => {
		const current = element();
		if (!current) return;

		const measure = () => {
			const style = getComputedStyle(current);
			const columns = style.gridTemplateColumns.split(" ").length;
			const rowHeight = Number.parseFloat(style.gridAutoRows);
			const rowGap = Number.parseFloat(style.rowGap) || 0;
			if (!rowHeight) return;

			const rows = Math.max(
				Math.floor((current.clientHeight + rowGap) / (rowHeight + rowGap)),
				1,
			);
			setCells(columns * rows);
		};

		const observer = new ResizeObserver(measure);
		observer.observe(current);

		return () => observer.disconnect();
	});

	return cells;
}

/**
 * Refetches the board whenever the display's stream says it may have changed and each time the stream opens. Reopens
 * the stream when it went silent or a started bracket brought new topics.
 */
function useStationsDisplayStream(
	stream: () => Pick<
		TournamentStationsDisplayData,
		"tournamentId" | "topicsKey"
	>,
) {
	const onChanged = (spreadMs: number) =>
		scheduleBroadcastRevalidation(
			() => revalidate(tournamentStationsDisplay.key),
			{ spreadMs },
		);

	const streamTournamentId = createMemo(() => stream().tournamentId);
	const streamTopicsKey = createMemo(() => stream().topicsKey);

	createEffect(
		() => ({
			tournamentId: streamTournamentId(),
			topicsKey: streamTopicsKey(),
		}),
		({ tournamentId, topicsKey }) => {
			if (!topicsKey) return;

			const url = `${tournamentStationsDisplayPage(tournamentId)}/stream`;
			let source: EventSource | null = null;
			let lastMessageAt = Temporal.Now.instant().epochMilliseconds;

			const open = () => {
				source?.close();
				source = new EventSource(url);
				// what changed before the stream listened (page load, a reconnect) is only caught up on by refetching
				source.onopen = () => {
					lastMessageAt = Temporal.Now.instant().epochMilliseconds;
					onChanged(CATCH_UP_SPREAD_MS);
				};
				// the stream refusing to open (e.g. the tournament got finalized) is only learned of by refetching
				source.onerror = () => {
					if (source?.readyState === EventSource.CLOSED) {
						onChanged(CATCH_UP_SPREAD_MS);
					}
				};
				source.onmessage = (event) => {
					lastMessageAt = Temporal.Now.instant().epochMilliseconds;
					const message = JSON.parse(
						event.data,
					) as StationsDisplayStreamMessage;
					if (message.kind === "changed") onChanged(message.spreadMs);
				};
			};

			open();
			const watchdog = setInterval(() => {
				if (
					Temporal.Now.instant().epochMilliseconds - lastMessageAt >
					STREAM_SILENCE_LIMIT_MS
				) {
					lastMessageAt = Temporal.Now.instant().epochMilliseconds;
					open();
				}
			}, HEARTBEAT_INTERVAL_MS);

			return () => {
				clearInterval(watchdog);
				source?.close();
			};
		},
	);
}
