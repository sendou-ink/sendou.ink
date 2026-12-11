// twin-of: Match.tsx@846399c86a54
import type { JSX } from "@solidjs/web";
import { children, createMemo, For, Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { Eye, Gamepad2 } from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import { StreamPlatformIcon } from "~/features/live-streams/components/StreamPlatformIcon";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import { TournamentStream } from "~/features/tournament/components/TournamentStream";
import { useTournamentVods } from "~/features/tournament/routes/to.$id";
import { useTournament } from "~/features/tournament/tournament-context";
import { matchEndedEarly } from "~/features/tournament-bracket/core/engine";
import { useMatchStation } from "~/features/tournament-stations/match-stations-context";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import type { Unpacked } from "~/utils/types";
import {
	tournamentMatchPage,
	tournamentStreamsPage,
	vodUrl,
} from "~/utils/urls";
import type { Bracket } from "../../core/Bracket";
import type {
	MatchExitDestinations,
	MatchExitGroups,
} from "../../core/Bracket/Bracket";
import * as Deadline from "../../core/Deadline";
import type { TournamentData } from "../../core/Tournament.server";
import type { VodsByTournamentId } from "../../TournamentMatchVodRepository.server";
import { tournamentBracketsPage } from "../../tournament-bracket-urls";
import styles from "./Match.module.css";

type LineType = "none" | "straight" | "curve-up" | "curve-down";

interface MatchProps {
	match: Unpacked<TournamentData["data"]["match"]>;
	isPreview?: boolean;
	type?: "winners" | "losers" | "grands" | "groups";
	group?: string;
	roundNumber: number;
	showSimulation: boolean;
	bracket: Bracket;
	hideMatchTimer?: boolean;
	lineType?: LineType;
	lineVerticalExtend?: number;
	spoilerCensor?: "full" | "score-only";
	/** Brackets the teams leaving the bracket from this match continue to. */
	exitDestinations?: MatchExitDestinations;
	/** Groups of the destination brackets the teams leaving from this match landed in. */
	exitGroups?: MatchExitGroups;
}

export function Match(props: MatchProps) {
	const user = useUser();
	const tournament = useTournament();
	const isBye = () => !props.match.opponent1 || !props.match.opponent2;

	const ownTeamId = () => tournament().teamMemberOfByUser(user())?.id;

	return (
		<Show
			when={!isBye()}
			fallback={
				<div
					class={[styles.matchBye, styles.matchWrapper]}
					data-testid="match-bye"
					data-flip-id={props.match.id}
				>
					<MatchLine
						lineType={props.lineType}
						verticalExtend={props.lineVerticalExtend}
					/>
				</div>
			}
		>
			<div
				class={styles.matchWrapper}
				data-testid="match-wrapper"
				data-flip-id={props.match.id}
				data-minimap-match={minimapState({
					match: props.match,
					ownTeamId: ownTeamId(),
					isPreview: props.isPreview,
				})}
			>
				<MatchHeader {...props} />
				<MatchContent match={props.match} isPreview={props.isPreview}>
					<MatchRow {...props} side={1} />
					<div class={styles.matchSeparator} />
					<MatchRow {...props} side={2} />
				</MatchContent>
				{!props.hideMatchTimer ? (
					<MatchTimer match={props.match} bracket={props.bracket} />
				) : null}
				{props.exitDestinations ? (
					<MatchExitLabels
						match={props.match}
						destinations={props.exitDestinations}
						groups={props.exitGroups}
						hasLine={Boolean(props.lineType) && props.lineType !== "none"}
					/>
				) : null}
				<MatchLine
					lineType={props.lineType}
					verticalExtend={props.lineVerticalExtend}
				/>
			</div>
		</Show>
	);
}

/** How the match shows on the bracket's minimap, see `BracketCanvasControls`: the viewer's team's matches whatever their state, then the ones with both teams known (played or being played) so the bracket's progress shows at a glance. */
function minimapState(args: {
	match: MatchProps["match"];
	ownTeamId?: number;
	isPreview?: boolean;
}) {
	const teamIds = [args.match.opponent1?.id, args.match.opponent2?.id];
	if (args.ownTeamId !== undefined && teamIds.includes(args.ownTeamId)) {
		return "own";
	}
	if (args.isPreview) return "pending";
	if (teamIds.every((teamId) => typeof teamId === "number")) return "set";

	return "pending";
}

/**
 * Where the winner [W] and the loser [L] go when they leave the bracket from this match.
 */
function MatchExitLabels(props: {
	match: MatchProps["match"];
	destinations: MatchExitDestinations;
	groups?: MatchExitGroups;
	hasLine: boolean;
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();

	const rows = createMemo(() => {
		const exitRow = (type: "winner" | "loser", bracketIdx: number | null) => ({
			type,
			bracketIdx,
			groupId: props.groups?.[type] ?? undefined,
			bracket:
				bracketIdx === null
					? null
					: tournament().bracketsMeta[bracketIdx]?.name,
			isLinkable: tournament().visibleBracketsMeta.some(
				(bracket) => bracket.idx === bracketIdx,
			),
		});

		const winner = exitRow("winner", props.destinations.winner);
		const loser = exitRow("loser", props.destinations.loser);

		return (
			props.match.winnerSide === "opponent2" ? [loser, winner] : [winner, loser]
		).filter((row) => props.hasLine || row.bracket);
	});

	return (
		<div
			class={[
				styles.matchExits,
				{ [styles.matchExitsSingle]: rows().length === 1 },
			]}
			data-testid="match-exits"
		>
			<For each={rows()} keyed={(row) => row.type}>
				{(row) => (
					<Show
						when={row().bracket}
						fallback={<div class={styles.matchExitRow} />}
					>
						{(bracket) => {
							const title = () =>
								t(
									row().type === "winner"
										? "tournament:bracket.exit.winner"
										: "tournament:bracket.exit.loser",
									{ bracket: bracket() },
								);
							const label = () => matchExitLabel(bracket(), row().type);

							return (
								<div class={styles.matchExitRow}>
									<span class={styles.matchExitDots} aria-hidden="true" />
									{row().isLinkable && row().bracketIdx !== null ? (
										<a
											href={tournamentBracketsPage({
												tournamentId: tournament().ctx.id,
												bracketIdx: row().bracketIdx,
												groupId: row().groupId,
											})}
											class={styles.matchExit}
											title={title()}
										>
											{label()}
										</a>
									) : (
										<span class={styles.matchExit} title={title()}>
											{label()}
										</span>
									)}
								</div>
							);
						}}
					</Show>
				)}
			</For>
		</div>
	);
}

/** Text shown right of a match for where its winner or loser goes, e.g. "Beta [L]". */
export function matchExitLabel(bracketName: string, type: "winner" | "loser") {
	return `${bracketName} ${type === "winner" ? "[W]" : "[L]"}`;
}

function MatchHeader(props: MatchProps) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const vods = useTournamentVods();

	const prefix = () => {
		if (props.type === "winners") return "WB ";
		if (props.type === "losers") return "LB ";
		if (props.type === "grands") return "GF ";
		if (props.type === "groups") return `${props.group}`;
		return "";
	};

	const isOver = () => Boolean(props.match.winnerSide);
	const matchVods = () =>
		isOver() ? vods().filter((v) => v.matchId === props.match.id) : [];
	const hasStreams = () => {
		const match = props.match;
		if (isOver() || !match.opponent1?.id || !match.opponent2?.id) return false;
		if (tournament().castChannelOfMatch(match.id)) return true;

		const matchParticipants = [match.opponent1.id, match.opponent2.id].flatMap(
			(teamId) => tournament().teamById(teamId)?.memberUserIds ?? [],
		);

		return tournament().streamingParticipantIds.some((p) =>
			matchParticipants.includes(p),
		);
	};
	const queueEntry = () =>
		tournament().publicStreamQueueEntryByMatchId(props.match.id);
	// a match put on stream before it can start (a team not known yet) is not live yet
	const toBeCastOn = () => {
		const entry = queueEntry();

		return !isOver() && entry && (!entry.isOnStream || !props.match.startedAt)
			? (tournament().ctx.castAccounts ?? []).find((castAccount) =>
					LiveStream.isSameAccount(castAccount, entry),
				)
			: undefined;
	};
	const station = useMatchStation(() => props.match.id);

	return (
		<div class={styles.matchHeader}>
			<div class={styles.matchHeaderBox} data-testid="match-header-box">
				{prefix()}
				{props.roundNumber}.{props.match.number}
			</div>
			{station() ? (
				<SendouPopover
					placement="top"
					trigger={
						<SendouButton
							class={`${styles.matchHeaderBox} ${styles.matchHeaderBoxButton} ${styles.matchHeaderStation}`}
							testId="bracket-match-station"
						>
							<Gamepad2 aria-hidden="true" />
							{station()?.shortName}
						</SendouButton>
					}
				>
					<div class="stack xs">
						<div class="font-bold">{station()?.name}</div>
						{station()?.locationNote ? (
							<div class="text-sm text-lighter">{station()?.locationNote}</div>
						) : null}
					</div>
				</SendouPopover>
			) : toBeCastOn() ? (
				<SendouPopover
					trigger={
						<SendouButton
							class={`${styles.matchHeaderBox} ${styles.matchHeaderBoxButton} ${styles.matchHeaderCast}`}
							testId="bracket-match-cast"
						>
							{queueEntry()?.isHeld ? "🔒" : "📺"}{" "}
							{t("tournament:matches.cast")}
						</SendouButton>
					}
				>
					{queueEntry()?.isHeld
						? t("tournament:bracket.toBeCastHeld", {
								channel: toBeCastOn()?.name,
							})
						: t("tournament:bracket.toBeCast", {
								channel: toBeCastOn()?.name,
							})}
				</SendouPopover>
			) : hasStreams() && props.match.startedAt ? (
				<SendouPopover
					placement="top"
					popoverClassName="w-max"
					trigger={
						<SendouButton
							class={`${styles.matchHeaderBox} ${styles.matchHeaderBoxButton}`}
						>
							🔴 LIVE
						</SendouButton>
					}
				>
					<MatchStreams match={props.match} />
				</SendouPopover>
			) : matchVods().length > 0 ? (
				<SendouPopover
					placement="top"
					popoverClassName="w-max"
					trigger={
						<SendouButton
							class={`${styles.matchHeaderBox} ${styles.matchHeaderBoxButton}`}
						>
							📺 VOD
						</SendouButton>
					}
				>
					<MatchVods vods={matchVods()} />
				</SendouPopover>
			) : null}
		</div>
	);
}

function MatchContent(props: {
	match: MatchProps["match"];
	isPreview?: boolean;
	children: JSX.Element;
}) {
	const tournament = useTournament();
	const resolvedChildren = children(() => props.children);

	return (
		<>
			{!props.isPreview ? (
				<a
					class={styles.match}
					href={tournamentMatchPage({
						tournamentId: tournament().ctx.id,
						matchId: props.match.id,
					})}
					data-match-id={props.match.id}
				>
					{resolvedChildren()}
				</a>
			) : (
				<div class={styles.match}>{resolvedChildren()}</div>
			)}
		</>
	);
}

function MatchRow(props: MatchProps & { side: 1 | 2 }) {
	const user = useUser();
	const tournament = useTournament();

	const opponentKey = () => `opponent${props.side}` as const;
	const opponent = () => props.match[opponentKey()];

	const score = () => {
		const match = props.match;
		if (props.spoilerCensor) return null;
		if (!match.opponent1?.id || !match.opponent2?.id || props.isPreview) {
			return null;
		}

		const opponentScore = opponent()!.score;

		// Display W/L as the score might not reflect the winner set in the early ending
		const round = props.bracket.data.round.find((r) => r.id === match.roundId);
		if (
			round?.maps &&
			matchEndedEarly({
				opponentOne: match.opponent1,
				opponentTwo: match.opponent2,
				winnerSide: match.winnerSide,
				count: round.maps.count,
				countType: round.maps.type,
			})
		) {
			return match.winnerSide === opponentKey() ? "W" : "L";
		}

		return opponentScore ?? 0;
	};

	const isLoser = () =>
		props.spoilerCensor || !props.match.winnerSide
			? false
			: props.match.winnerSide !== opponentKey();

	const teamOfRow = createMemo(() => {
		const opponentId = opponent()?.id;
		if (opponentId) {
			return { team: tournament().teamById(opponentId), simulated: false };
		}

		const simulatedMatch = props.showSimulation
			? props.bracket.simulatedMatch(props.match.id)
			: undefined;
		const simulatedOpponent = simulatedMatch?.[opponentKey()];

		return simulatedOpponent?.id
			? { team: tournament().teamById(simulatedOpponent.id), simulated: true }
			: { team: null, simulated: true };
	});
	const team = () => teamOfRow().team;
	const simulated = () => teamOfRow().simulated;

	const ownTeam = () => tournament().teamMemberOfByUser(user());

	const showAvatar = () =>
		props.spoilerCensor === "full" ? false : !simulated() && team();

	const isBigSeedNumber = () =>
		props.spoilerCensor === "full" ? false : team()?.seed && team()!.seed! > 99;

	const displayedSeed = () =>
		props.spoilerCensor === "full" ? null : team()?.seed;
	const displayedName = () =>
		props.spoilerCensor === "full" ? "???" : (team()?.name ?? "???");

	return (
		<div
			class={["stack horizontal", { "text-lighter": isLoser() }]}
			data-participant-id={team()?.id}
		>
			<div
				class={[
					styles.matchSeed,
					{
						"text-lighter italic opaque": simulated(),
						[styles.matchSeedWide]: Boolean(isBigSeedNumber()),
					},
				]}
			>
				{displayedSeed()}
			</div>
			{showAvatar() ? (
				<Avatar
					size="xxxs"
					url={team()?.logoUrl ?? null}
					identiconInput={team()!.name}
					class="mr-1"
				/>
			) : null}
			<div
				class={[
					styles.matchTeamName,
					"truncate",
					{
						"text-theme-secondary": Boolean(
							!simulated() && ownTeam() && ownTeam()?.id === team()?.id,
						),
						"text-lighter italic opaque": simulated(),
						[styles.matchTeamNameNarrow]: Boolean(
							// either but not both
							(showAvatar() || isBigSeedNumber()) &&
								!(showAvatar() && isBigSeedNumber()),
						),
						// both
						[styles.matchTeamNameNarrowest]: Boolean(
							showAvatar() && isBigSeedNumber(),
						),
						invisible: !team(),
					},
				]}
				data-testid="match-team-name"
			>
				{displayedName()}
			</div>{" "}
			<div class={styles.matchScore} data-testid="match-score">
				{score()}
			</div>
		</div>
	);
}

function MatchStreams(props: Pick<MatchProps, "match">) {
	const tournament = useTournament();

	const streamsOfThisMatch = () => {
		const match = props.match;
		if (!match.opponent1?.id || !match.opponent2?.id) return null;

		const castingAccount = tournament().castChannelOfMatch(match.id);

		const matchParticipants = [match.opponent1.id, match.opponent2.id].flatMap(
			(teamId) => tournament().teamById(teamId)?.memberUserIds ?? [],
		);

		return tournament().streams.filter(
			(stream) =>
				(stream.userId && matchParticipants.includes(stream.userId)) ||
				(castingAccount && LiveStream.isSameAccount(stream, castingAccount)),
		);
	};

	return (
		<Show when={streamsOfThisMatch()}>
			{(streams) => (
				<Show
					when={streams().length > 0}
					fallback={
						<div class={styles.streamPopover}>
							After all there seems to be no streams of this match. Check the{" "}
							<a href={tournamentStreamsPage(tournament().ctx.id)}>
								streams page
							</a>{" "}
							for all the available streams.
						</div>
					}
				>
					<div
						class={["stack md justify-center", styles.streamPopover]}
						data-testid="stream-popover"
					>
						<For
							each={LiveStream.groupByStreamer(streams())}
							keyed={(streamer) => LiveStream.key(streamer.streams[0])}
						>
							{(streamer) => (
								<TournamentStream streamer={streamer()} withThumbnail={false} />
							)}
						</For>
					</div>
				</Show>
			)}
		</Show>
	);
}

interface MatchVodsProps {
	vods: VodsByTournamentId;
}

function MatchVods(props: MatchVodsProps) {
	return (
		<div class={styles.vodGrid}>
			<For
				each={props.vods}
				keyed={(vod) => `${vod.platformVideoId}-${vod.account}`}
			>
				{(vod) => (
					<a href={vodUrl(vod())} target="_blank" rel="noopener noreferrer">
						<span class={styles.vodUser}>
							{vod().user ? (
								<>
									<Avatar size="xxs" user={vod().user!} />
									<span class="font-semi-bold">{vod().user?.username}</span>
								</>
							) : (
								<span class="font-semi-bold">{vod().account}</span>
							)}
						</span>
						<span class={["text-theme-secondary", styles.vodTeamName]}>
							{vod().user ? vod().teamName : null}
						</span>
						<span class="text-lighter stack horizontal xs items-center">
							<StreamPlatformIcon
								platform={vod().platform}
								class={styles.vodPlatformIcon}
							/>
							<Eye size={12} />
							{vod().viewCount.toLocaleString()}
						</span>
					</a>
				)}
			</For>
		</div>
	);
}

function MatchTimer(props: Pick<MatchProps, "match" | "bracket">) {
	const tournament = useTournament();

	const bestOf = () => {
		// LAN matches have no deadline, the stations set the pace
		if (tournament().isLan) return null;
		if (props.bracket.hasScheduling) return null;
		if (!props.match.startedAt) return null;

		const isOver = Boolean(props.match.winnerSide);
		if (isOver) return null;

		if (tournament().isMatchHeldForCast(props.match.id)) return null;

		const round = props.bracket.data.round.find(
			(r) => r.id === props.match.roundId,
		);
		return round?.maps?.count ?? null;
	};

	return (
		<Show when={bestOf()}>
			{(shownBestOf) => (
				<MatchTimerInner
					startedAt={props.match.startedAt!}
					gamesCompleted={
						(props.match.opponent1?.score ?? 0) +
						(props.match.opponent2?.score ?? 0)
					}
					bestOf={shownBestOf()}
				/>
			)}
		</Show>
	);
}

interface MatchTimerInnerProps {
	startedAt: number;
	gamesCompleted: number;
	bestOf: number;
}

function MatchTimerInner(props: MatchTimerInnerProps) {
	const startedAtDate = () => databaseTimestampToDate(props.startedAt);
	const now = useAutoRerender("minute", () => ({ alignTo: startedAtDate() }));

	const elapsedMinutes = () =>
		Math.floor((now().getTime() - startedAtDate().getTime()) / 60_000);
	const status = () =>
		Deadline.matchStatus({
			elapsedMinutes: elapsedMinutes(),
			gamesCompleted: props.gamesCompleted,
			maxGamesCount: props.bestOf,
		});

	const displayText = () =>
		elapsedMinutes() >= 60 ? "1h+" : `${elapsedMinutes()}m`;

	return (
		<div class={styles.matchTimer} data-testid="bracket-match-timer">
			<div
				class={[
					styles.matchHeaderBox,
					styles.matchHeaderBoxButton,
					{
						[styles.matchTimerWarning]: status() === "warning",
						[styles.matchTimerError]: status() === "error",
					},
				]}
			>
				{displayText()}
			</div>
		</div>
	);
}

interface MatchLineProps {
	lineType?: LineType;
	verticalExtend?: number;
}

function MatchLine(props: MatchLineProps) {
	const lineClass = () =>
		props.lineType === "straight"
			? styles.matchLineStraight
			: props.lineType === "curve-up"
				? styles.matchLineCurveUp
				: styles.matchLineCurveDown;

	const style = () =>
		props.verticalExtend
			? { "--bracket-vertical-extend": `${props.verticalExtend}px` }
			: undefined;

	return (
		<Show when={props.lineType && props.lineType !== "none"}>
			<div
				class={[styles.matchLineContainer, lineClass()]}
				style={style()}
				data-line-type={props.lineType}
			>
				{props.lineType === "curve-down" ? (
					<div class={styles.matchLineConnectorDown} style={style()} />
				) : null}
				{props.lineType === "curve-up" ? (
					<div class={styles.matchLineConnectorUp} style={style()} />
				) : null}
			</div>
		</Show>
	);
}
