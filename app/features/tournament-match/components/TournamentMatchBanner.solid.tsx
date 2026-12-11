// twin-of: TournamentMatchBanner.tsx@e43c19489fbc
import { differenceInMinutes } from "date-fns";
import type { TFunction } from "i18next";
import {
	createEffect,
	createMemo,
	createSignal,
	For,
	Match,
	Show,
	Switch,
} from "solid-js";
import { Avatar } from "~/components/Avatar";
import { SendouPopover } from "~/components/elements/Popover";
import {
	CalendarClock,
	Flag,
	Gavel,
	Hourglass,
	Lock,
	MousePointerClick,
	Users,
	X,
} from "~/components/icons/lucide";
import {
	IconBanner,
	MatchBanner,
	MatchBannerContainer,
	MatchBannerInfoBadge,
	MultiMatchBanner,
	preloadStageBanners,
} from "~/components/match-page/MatchBanner";
import { MatchBannerArrows } from "~/components/match-page/MatchBannerArrows";
import { MatchBannerBottomRow } from "~/components/match-page/MatchBannerBottomRow";
import { MatchBannerScheduledTime } from "~/components/match-page/MatchBannerScheduledTime";
import { MatchBannerStartedAt } from "~/components/match-page/MatchBannerStartedAt";
import { MatchBannerTimer } from "~/components/match-page/MatchBannerTimer";
import { MatchBannerTopRow } from "~/components/match-page/MatchBannerTopRow";
import type { TournamentRoundMaps } from "~/db/tables-json";
import { useTournament } from "~/features/tournament/tournament-context";
import * as PickBan from "~/features/tournament-bracket/core/PickBan";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { useStartsInText } from "~/features/tournament-stations/tournament-stations-hooks";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { ModeShort } from "~/modules/in-game-lists/types";
import type { TournamentMaplistSource } from "~/modules/tournament-map-list-generator/types";
import { databaseTimestampToDate } from "~/utils/dates";
import * as LeagueScheduling from "../core/LeagueScheduling";
import * as MatchMapPreview from "../core/MatchMapPreview";
import type { TournamentMatchLoaderData } from "../loaders/to.$id.matches.$mid.server";
import { useMatch } from "../match-page-context";
import { resolveHostingTeam } from "../tournament-match-utils";

interface BannerJoinInfo {
	station?: TournamentMatchLoaderData["station"];
	startsIn?: string | null;
	joinPool?: string | null;
	joinPass?: string | null;
	host?: { name: string; avatarUrl?: string } | null;
}

export function TournamentMatchBanner(props: {
	data: TournamentMatchLoaderData;
}) {
	const { t } = useTranslation(["tournament"]);
	const { formatter: leagueRoundDateFormatter } = useDateTimeFormat(
		{
			day: "numeric",
			month: "numeric",
			year: "numeric",
		},
		{ wallClock: true },
	);
	const { formatter: scheduleFormatter } = useDateTimeFormat({
		weekday: "short",
		day: "numeric",
		month: "numeric",
		hour: "numeric",
		minute: "2-digit",
	});
	const tournament = useTournament();
	const startsIn = useStartsInText(() => props.data.eta);
	const match = useMatch();

	preloadStageBanners(() =>
		props.data.matchIsOver
			? []
			: (props.data.mapList ?? [])
					.filter((map) => !map.bannedByTournamentTeamId)
					.slice(match.scoreSum())
					.map((map) => map.stageId),
	);

	const host = () => {
		const [teamOne, teamTwo] = match.teams();
		const hostingTeam =
			teamOne && teamTwo ? resolveHostingTeam([teamOne, teamTwo]) : null;

		return hostingTeam
			? {
					name: hostingTeam.name,
					avatarUrl: hostingTeam.logoUrl ?? undefined,
				}
			: null;
	};

	const isMissingTeam = () =>
		!props.data.match.opponentOne?.id || !props.data.match.opponentTwo?.id;

	const droppedOutTeamName = () =>
		resolveDroppedOutTeamName({
			data: props.data,
			tournament: tournament(),
		});

	const leagueRoundStartDate = () =>
		props.data.schedule.isPlayableAt !== null
			? LeagueScheduling.playableDate(props.data.schedule.isPlayableAt)
			: null;

	const pickBanBanner = createMemo(() =>
		resolvePickBanBanner(props.data, tournament(), t),
	);

	const screenLegal = () =>
		typeof props.data.noScreen === "boolean" ? !props.data.noScreen : undefined;

	// players of a LAN meet at the station, no room to join
	const joinInfo = (): BannerJoinInfo =>
		tournament().isLan
			? { station: props.data.station, startsIn: startsIn() }
			: {
					joinPool: match.joinPool(),
					joinPass: match.joinPass(),
					host: host(),
				};

	const showsCurrentMap = () =>
		Boolean(match.currentMap()) &&
		!props.data.matchIsOver &&
		!props.data.schedule.hasScheduling &&
		!match.matchIsLocked() &&
		!isMissingTeam() &&
		!match.waitingForPreviousMatch() &&
		match.teamsMissingActiveRoster().length === 0 &&
		!pickBanBanner();
	const mapPreview = useMapPreview({
		data: () => props.data,
		current: () => ({
			gameIndex: match.scoreSum(),
			isMapShown: showsCurrentMap(),
		}),
	});

	const activeRosterByTeamId = (tournamentTeamId: number) => {
		const team = match
			.teams()
			.find((candidate) => candidate?.id === tournamentTeamId);
		if (!team) return null;

		const activeRosterUserIds = team.activeRosterUserIds;
		if (!activeRosterUserIds?.length) return null;

		return team.members
			.filter((member) => activeRosterUserIds.includes(member.userId))
			.map((member) => ({ ...member, id: member.userId }));
	};

	const activeRosters = () => {
		const opponentOneId = props.data.match.opponentOne?.id;
		const opponentTwoId = props.data.match.opponentTwo?.id;

		return opponentOneId && opponentTwoId
			? {
					alpha: activeRosterByTeamId(opponentOneId),
					bravo: activeRosterByTeamId(opponentTwoId),
				}
			: null;
	};

	const currentMapOpponentIds = (): [number, number] | null => {
		const opponentOneId = props.data.match.opponentOne?.id;
		const opponentTwoId = props.data.match.opponentTwo?.id;

		return opponentOneId && opponentTwoId
			? [opponentOneId, opponentTwoId]
			: null;
	};

	return (
		<MatchBannerContainer>
			<TournamentMatchBannerTopRow data={props.data} />
			<MatchBannerArrows
				onPrevious={mapPreview()?.onPrevious}
				onNext={mapPreview()?.onNext}
			>
				<Switch>
					<Match when={mapPreview()?.viewed}>
						{(viewed) => (
							<MatchBanner
								station={joinInfo().station}
								startsIn={joinInfo().startsIn}
								joinPool={joinInfo().joinPool}
								joinPass={joinInfo().joinPass}
								host={joinInfo().host}
								stageId={viewed().map.stageId}
								mode={viewed().map.mode}
								preview={t("tournament:match.mapPreview.upcoming", {
									number: viewed().gameIndex + 1,
								})}
							/>
						)}
					</Match>
					<Match when={props.data.matchIsOver}>
						<Switch
							fallback={
								<MultiMatchBanner
									stageIds={props.data.results.map((result) => result.stageId)}
								/>
							}
						>
							<Match when={droppedOutTeamName()}>
								{(teamName) => (
									<IconBanner
										icon={<Flag size={32} />}
										header={t("tournament:match.droppedOut.header")}
										subtitle={t("tournament:match.droppedOut.subtitle", {
											team: teamName(),
										})}
									/>
								)}
							</Match>
							<Match when={props.data.endedEarly}>
								<IconBanner
									icon={<Gavel size={32} />}
									header={t("tournament:match.endedEarly.header")}
									subtitle={t("tournament:match.endedEarly.subtitle")}
								/>
							</Match>
						</Switch>
					</Match>
					<Match when={props.data.schedule.phase === "NOT_OPEN"}>
						<IconBanner
							station={joinInfo().station}
							startsIn={joinInfo().startsIn}
							joinPool={joinInfo().joinPool}
							joinPass={joinInfo().joinPass}
							host={joinInfo().host}
							icon={<CalendarClock size={32} />}
							header={t("tournament:match.schedule.notOpen.header")}
							subtitle={t("tournament:match.schedule.notOpen.subtitle", {
								date: scheduleFormatter().format(
									databaseTimestampToDate(props.data.schedule.opensAt),
								),
							})}
							testId="league-not-open-banner"
						/>
					</Match>
					<Match when={props.data.schedule.phase === "UNSCHEDULED"}>
						<IconBanner
							station={joinInfo().station}
							startsIn={joinInfo().startsIn}
							joinPool={joinInfo().joinPool}
							joinPass={joinInfo().joinPass}
							host={joinInfo().host}
							icon={<CalendarClock size={32} />}
							header={t("tournament:match.schedule.unscheduled.header")}
							subtitle={t("tournament:match.schedule.unscheduled.subtitle")}
							testId="league-unscheduled-banner"
						/>
					</Match>
					<Match
						when={
							props.data.schedule.phase === "SCHEDULED_LOCKED"
								? props.data.schedule.scheduledAt
								: null
						}
					>
						{(scheduledAt) => (
							<IconBanner
								station={joinInfo().station}
								startsIn={joinInfo().startsIn}
								joinPool={joinInfo().joinPool}
								joinPass={joinInfo().joinPass}
								host={joinInfo().host}
								icon={<Lock size={32} />}
								header={scheduleFormatter().format(
									databaseTimestampToDate(scheduledAt()),
								)}
								subtitle={
									leagueRoundStartDate()
										? t("tournament:match.leagueLocked.subtitle", {
												date:
													leagueRoundDateFormatter().format(
														leagueRoundStartDate()!,
													) ?? "",
											})
										: undefined
								}
								testId="league-scheduled-locked-banner"
							/>
						)}
					</Match>
					<Match when={match.matchIsLocked()}>
						<IconBanner
							station={joinInfo().station}
							startsIn={joinInfo().startsIn}
							joinPool={joinInfo().joinPool}
							joinPass={joinInfo().joinPass}
							host={joinInfo().host}
							icon={<Lock size={32} />}
							header={t("tournament:match.held.header")}
							subtitle={t("tournament:match.held.subtitle")}
							screenLegal={screenLegal()}
						/>
					</Match>
					<Match when={isMissingTeam()}>
						<IconBanner
							station={joinInfo().station}
							startsIn={joinInfo().startsIn}
							joinPool={joinInfo().joinPool}
							joinPass={joinInfo().joinPass}
							host={joinInfo().host}
							icon={<Hourglass size={32} />}
							header={t("tournament:match.waitingForTeams.header")}
							subtitle={t("tournament:match.waitingForTeams.subtitle")}
						/>
					</Match>
					<Match when={match.waitingForPreviousMatch()}>
						<IconBanner
							station={joinInfo().station}
							startsIn={joinInfo().startsIn}
							joinPool={joinInfo().joinPool}
							joinPass={joinInfo().joinPass}
							host={joinInfo().host}
							icon={<Hourglass size={32} />}
							header={t("tournament:match.waitingForPrevious.header")}
							subtitle={t("tournament:match.waitingForPrevious.subtitle")}
							screenLegal={screenLegal()}
						/>
					</Match>
					<Match when={match.teamsMissingActiveRoster().length > 0}>
						<IconBanner
							station={joinInfo().station}
							startsIn={joinInfo().startsIn}
							joinPool={joinInfo().joinPool}
							joinPass={joinInfo().joinPass}
							host={joinInfo().host}
							icon={<Users size={32} />}
							header={t("tournament:match.activeRosterMissing.header")}
							subtitle={t("tournament:match.activeRosterMissing.subtitle", {
								teams: match.teamsMissingActiveRoster().join(" & "),
							})}
							screenLegal={screenLegal()}
							testId="active-roster-needed-text"
						/>
					</Match>
					<Match when={pickBanBanner()}>
						{(banner) => (
							<IconBanner
								station={joinInfo().station}
								startsIn={joinInfo().startsIn}
								joinPool={joinInfo().joinPool}
								joinPass={joinInfo().joinPass}
								host={joinInfo().host}
								icon={
									<Show
										when={banner().isBan}
										fallback={<MousePointerClick size={32} />}
									>
										<X size={32} />
									</Show>
								}
								header={banner().header}
								subtitle={banner().subtitle}
								screenLegal={screenLegal()}
							/>
						)}
					</Match>
					<Match when={match.currentMap()}>
						{(currentMap) => (
							<MatchBanner
								station={joinInfo().station}
								startsIn={joinInfo().startsIn}
								joinPool={joinInfo().joinPool}
								joinPass={joinInfo().joinPass}
								host={joinInfo().host}
								stageId={currentMap().stageId}
								mode={currentMap().mode}
								screenLegal={screenLegal()}
							>
								<CurrentMapPickInfo
									source={currentMap().source}
									results={props.data.results}
									opponentIds={currentMapOpponentIds()}
									pickBan={props.data.match.roundMaps?.pickBan ?? null}
								/>
							</MatchBanner>
						)}
					</Match>
				</Switch>
			</MatchBannerArrows>
			{props.data.matchIsOver ? null : (
				<MatchBannerBottomRow
					games={resolveBannerGames({
						data: props.data,
						upcomingMaps: mapPreview()?.upcoming,
					})}
					previewedGameIndex={mapPreview()?.viewed?.gameIndex}
					activeRosters={activeRosters()}
				/>
			)}
		</MatchBannerContainer>
	);
}

function TournamentMatchBannerTopRow(props: {
	data: TournamentMatchLoaderData;
}) {
	const tournament = useTournament();
	const currentTime = useAutoRerender("ten seconds");
	const match = useMatch();

	const score = () => ({
		alpha: match.scores()[0],
		bravo: match.scores()[1],
		isFinal: Boolean(props.data.match.winnerSide),
		count: props.data.match.roundMaps.count,
		bestOf: props.data.match.roundMaps.type === "BEST_OF",
	});

	const startedAt = () =>
		props.data.match.startedAt
			? databaseTimestampToDate(props.data.match.startedAt)
			: null;

	const endedAt = () => {
		const lastResultCreatedAt = props.data.results.at(-1)?.createdAt;

		return typeof lastResultCreatedAt === "number"
			? databaseTimestampToDate(lastResultCreatedAt)
			: null;
	};

	return (
		<Show when={props.data.match.opponentOne && props.data.match.opponentTwo}>
			<Switch>
				{/* league sets start at bracket start, only the agreed time says anything */}
				<Match when={props.data.schedule.hasScheduling}>
					<MatchBannerTopRow score={score()}>
						<Show when={props.data.schedule.scheduledAt}>
							{(scheduledAt) => (
								<MatchBannerScheduledTime
									time={databaseTimestampToDate(scheduledAt())}
								/>
							)}
						</Show>
					</MatchBannerTopRow>
				</Match>
				<Match when={startedAt()}>
					{(started) => (
						<MatchBannerTopRow score={score()}>
							{props.data.matchIsOver ? (
								<MatchBannerStartedAt time={started()} endTime={endedAt()} />
							) : tournament().isLan || match.matchIsLocked() ? null : (
								<MatchBannerTimer
									time={{
										currentMinutes: resolveCurrentMinutes({
											data: props.data,
											tournament: tournament(),
											currentTime: currentTime(),
										}),
										totalMinutes: differenceInMinutes(currentTime(), started()),
									}}
								/>
							)}
						</MatchBannerTopRow>
					)}
				</Match>
			</Switch>
		</Show>
	);
}

function CurrentMapPickInfo(props: {
	source: TournamentMaplistSource;
	results: Array<{ winnerTeamId: number }>;
	opponentIds: [number, number] | null;
	pickBan: TournamentRoundMaps["pickBan"] | null;
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();

	const pickInfo = () => {
		const picker = resolveCurrentMapPicker({
			source: props.source,
			results: props.results,
			opponentIds: props.opponentIds,
			pickBan: props.pickBan,
		});
		if (!picker) return null;

		const teamIds = picker.kind === "BOTH" ? picker.teamIds : [picker.teamId];
		const teams = teamIds
			.map((teamId) => tournament().teamById(teamId))
			.filter((team) => team !== undefined);
		if (teams.length !== teamIds.length) return null;

		return { kind: picker.kind, teams };
	};

	const text = (info: NonNullable<ReturnType<typeof pickInfo>>) => {
		switch (info.kind) {
			case "BOTH":
				return t("tournament:pickInfo.both");
			case "COUNTERPICK":
				return t("tournament:pickInfo.counterpickedBy", {
					teamName: info.teams[0].name,
				});
			default:
				return t("tournament:pickInfo.pickedBy", {
					teamName: info.teams[0].name,
				});
		}
	};

	return (
		<Show when={pickInfo()}>
			{(info) => (
				<SendouPopover
					trigger={
						<MatchBannerInfoBadge>
							<For each={info().teams}>
								{(team) => (
									<Avatar
										url={team.logoUrl}
										identiconInput={team.name}
										size="xxs"
									/>
								)}
							</For>
						</MatchBannerInfoBadge>
					}
				>
					{text(info())}
				</SendouPopover>
			)}
		</Show>
	);
}

function resolveCurrentMapPicker({
	source,
	results,
	opponentIds,
	pickBan,
}: {
	source: TournamentMaplistSource;
	results: Array<{ winnerTeamId: number }>;
	opponentIds: [number, number] | null;
	pickBan: TournamentRoundMaps["pickBan"] | null;
}):
	| { teamId: number; kind: "PICK" | "COUNTERPICK" }
	| { teamIds: [number, number]; kind: "BOTH" }
	| null {
	if (!opponentIds) return null;

	if (typeof source === "number") {
		if (!opponentIds.includes(source)) return null;
		return { teamId: source, kind: "PICK" };
	}

	if (source === "BOTH") {
		return { teamIds: opponentIds, kind: "BOTH" };
	}

	if (
		source === "COUNTERPICK" &&
		(pickBan === "COUNTERPICK" || pickBan === "COUNTERPICK_MODE_REPEAT_OK")
	) {
		const lastResult = results[results.length - 1];
		if (!lastResult) return null;
		const counterpickerId = opponentIds.find(
			(id) => id !== lastResult.winnerTeamId,
		);
		if (counterpickerId === undefined) return null;
		return { teamId: counterpickerId, kind: "COUNTERPICK" };
	}

	return null;
}

function resolveCurrentMinutes({
	data,
	tournament,
	currentTime,
}: {
	data: TournamentMatchLoaderData;
	tournament: Tournament;
	currentTime: Date;
}): number {
	if (data.matchIsOver) return 0;

	const sessionStart = resolveCurrentSessionStartedAt({ data, tournament });
	if (typeof sessionStart !== "number") return 0;

	return Math.max(
		0,
		differenceInMinutes(currentTime, databaseTimestampToDate(sessionStart)),
	);
}

/** Start of what the sub-timer counts from: the current pick/ban turn, else the last reported game's end, else match start. */
function resolveCurrentSessionStartedAt({
	data,
	tournament,
}: {
	data: TournamentMatchLoaderData;
	tournament: Tournament;
}): number | null {
	const lastGameStartedAt =
		data.results.at(-1)?.createdAt ?? data.match.startedAt;

	const opponentOneId = data.match.opponentOne?.id;
	const opponentTwoId = data.match.opponentTwo?.id;
	if (!opponentOneId || !opponentTwoId) return lastGameStartedAt;
	if (!data.match.roundMaps?.pickBan) return lastGameStartedAt;

	const teamOne = tournament.teamById(opponentOneId);
	const teamTwo = tournament.teamById(opponentTwoId);
	if (!teamOne || !teamTwo) return lastGameStartedAt;

	const teams: [PickBan.PickBanTeam, PickBan.PickBanTeam] = [
		{ id: teamOne.id, seed: teamOne.seed },
		{ id: teamTwo.id, seed: teamTwo.seed },
	];

	const currentTurn = PickBan.turnOf({
		results: data.results,
		maps: data.match.roundMaps,
		teams,
		mapList: data.mapList,
		pickBanEventCount: data.pickBanEventCount,
		matchId: data.match.id,
	});
	if (!currentTurn) return lastGameStartedAt;

	return (
		PickBan.currentTurnSessionStartedAt({
			currentTurn,
			events: data.pickBanEvents,
			results: data.results,
			matchStartedAt: data.match.startedAt,
			maps: data.match.roundMaps,
			teams,
			matchId: data.match.id,
		}) ?? lastGameStartedAt
	);
}

function resolvePickBanBanner(
	data: TournamentMatchLoaderData,
	tournament: Tournament,
	t: TFunction<["tournament"]>,
): { isBan: boolean; header: string; subtitle: string } | null {
	if (data.matchIsOver) return null;
	if (!data.match.roundMaps?.pickBan) return null;

	const opponentOneId = data.match.opponentOne?.id;
	const opponentTwoId = data.match.opponentTwo?.id;
	if (!opponentOneId || !opponentTwoId) return null;

	const teamOne = tournament.teamById(opponentOneId);
	const teamTwo = tournament.teamById(opponentTwoId);
	if (!teamOne || !teamTwo) return null;

	const turnOfResult = PickBan.turnOf({
		results: data.results,
		maps: data.match.roundMaps,
		teams: [
			{ id: teamOne.id, seed: teamOne.seed },
			{ id: teamTwo.id, seed: teamTwo.seed },
		],
		mapList: data.mapList,
		pickBanEventCount: data.pickBanEventCount,
		matchId: data.match.id,
	});
	if (!turnOfResult) return null;

	const pickingTeam = turnOfResult.teamId === teamOne.id ? teamOne : teamTwo;

	const isCustom = data.match.roundMaps.pickBan === "CUSTOM";
	const isCounterpick =
		data.match.roundMaps.pickBan === "COUNTERPICK" ||
		data.match.roundMaps.pickBan === "COUNTERPICK_MODE_REPEAT_OK";

	const stepCounter =
		isCustom && turnOfResult.stepTotal && turnOfResult.stepTotal > 1
			? ` (${turnOfResult.stepCurrent}/${turnOfResult.stepTotal})`
			: "";

	const header = (() => {
		if (isCounterpick) return t("tournament:pickBan.counterpick");
		switch (turnOfResult.action) {
			case "PICK":
			case "PICK_NO_MODE_REPEAT":
				return t("tournament:pickBan.pickMap") + stepCounter;
			case "BAN":
				return t("tournament:pickBan.banMap") + stepCounter;
			case "MODE_PICK":
				return t("tournament:pickBan.pickMode") + stepCounter;
			case "MODE_BAN":
				return t("tournament:pickBan.banMode") + stepCounter;
			default:
				return "";
		}
	})();

	if (!header) return null;

	return {
		isBan: turnOfResult.action === "BAN" || turnOfResult.action === "MODE_BAN",
		header,
		subtitle: t("tournament:pickBan.waitingFor", {
			teamName: pickingTeam.name,
		}),
	};
}

function resolveDroppedOutTeamName({
	data,
	tournament,
}: {
	data: TournamentMatchLoaderData;
	tournament: Tournament;
}): string | null {
	if (!data.matchIsOver || data.results.length > 0) return null;

	const droppedOutId =
		data.match.winnerSide === "opponent2"
			? data.match.opponentOne?.id
			: data.match.winnerSide === "opponent1"
				? data.match.opponentTwo?.id
				: null;
	if (!droppedOutId) return null;

	const team = tournament.teamById(droppedOutId);
	if (!team?.droppedOut) return null;

	return team.name;
}

function resolveBannerGames({
	data,
	upcomingMaps,
}: {
	data: TournamentMatchLoaderData;
	/** Without a map list yet, these are every game from the first one with a settled map. */
	upcomingMaps?: Array<{ map: { mode: ModeShort } }>;
}): Array<{ mode: ModeShort | null }> {
	const playedAndScheduled = data.mapList
		? data.mapList
				.filter((map) => !map.bannedByTournamentTeamId)
				.map((map) => ({
					mode: map.mode as ModeShort | null,
				}))
		: (upcomingMaps?.map((game) => ({ mode: game.map.mode })) ?? []);

	const placeholderCount = Math.max(
		0,
		data.match.roundMaps.count - playedAndScheduled.length,
	);

	return [
		...playedAndScheduled,
		...Array.from({ length: placeholderCount }, () => ({
			mode: null,
		})),
	];
}

/** LAN matches: the banner's arrows step through the maps of the match's upcoming games. */
function useMapPreview(args: {
	data: () => TournamentMatchLoaderData;
	current: () => { gameIndex: number; isMapShown: boolean };
}) {
	const tournament = useTournament();
	const [viewedGameIndex, setViewedGameIndex] = createSignal<number | null>(
		null,
	);

	const upcoming = createMemo(() => {
		const data = args.data();
		if (!tournament().isLan || data.matchIsOver) return null;

		return MatchMapPreview.upcomingMaps({
			mapList: data.mapList,
			roundMaps: data.match.roundMaps,
			current: args.current(),
		});
	});

	// -1 = the live banner
	const position = createMemo(() => {
		const games = upcoming();
		if (!games) return -1;

		return games.findIndex((game) => game.gameIndex === viewedGameIndex());
	});

	// the match moved on past the viewed game, so an undo doesn't bring the preview back
	const isStale = createMemo(
		() =>
			upcoming() !== null && position() === -1 && viewedGameIndex() !== null,
	);
	createEffect(isStale, (stale) => {
		if (stale) setViewedGameIndex(null);
	});

	return createMemo(() => {
		const games = upcoming();
		if (!games) return null;

		const current = position();
		const next = games[current + 1];

		return {
			upcoming: games,
			viewed: games[current] ?? null,
			onPrevious:
				current >= 0
					? () => setViewedGameIndex(games[current - 1]?.gameIndex ?? null)
					: undefined,
			onNext: next ? () => setViewedGameIndex(next.gameIndex) : undefined,
		};
	});
}
