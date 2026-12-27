import clsx from "clsx";
import { Eye, Gamepad2 } from "lucide-react";
import type * as React from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Avatar } from "~/components/Avatar";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { useUser } from "~/features/auth/core/user";
import { StreamPlatformIcon } from "~/features/live-streams/components/StreamPlatformIcon";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import { TournamentStream } from "~/features/tournament/components/TournamentStream";
import { useTournamentVods } from "~/features/tournament/routes/to.$id";
import { useTournament } from "~/features/tournament/tournament-context";
import { matchEndedEarly } from "~/features/tournament-bracket/core/engine";
import { useMatchStation } from "~/features/tournament-stations/match-stations-context";
import { useAutoRerender } from "~/hooks/useAutoRerender";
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
	const isBye = !props.match.opponent1 || !props.match.opponent2;

	if (isBye) {
		return (
			<div
				className={clsx(styles.matchBye, styles.matchWrapper)}
				data-testid="match-bye"
				data-flip-id={props.match.id}
			>
				<MatchLine
					lineType={props.lineType}
					verticalExtend={props.lineVerticalExtend}
				/>
			</div>
		);
	}

	const ownTeamId = tournament.teamMemberOfByUser(user)?.id;

	return (
		<div
			className={styles.matchWrapper}
			data-testid="match-wrapper"
			data-flip-id={props.match.id}
			data-minimap-match={minimapState({
				match: props.match,
				ownTeamId,
				isPreview: props.isPreview,
			})}
		>
			<MatchHeader {...props} />
			<MatchContent {...props}>
				<MatchRow {...props} side={1} />
				<div className={styles.matchSeparator} />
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
	);
}

/** How the match shows on the bracket's minimap, see `BracketCanvasControls`: the viewer's team's matches whatever their state, then the ones with both teams known (played or being played) so the bracket's progress shows at a glance. */
function minimapState({
	match,
	ownTeamId,
	isPreview,
}: {
	match: MatchProps["match"];
	ownTeamId?: number;
	isPreview?: boolean;
}) {
	const teamIds = [match.opponent1?.id, match.opponent2?.id];
	if (ownTeamId !== undefined && teamIds.includes(ownTeamId)) return "own";
	if (isPreview) return "pending";
	if (teamIds.every((teamId) => typeof teamId === "number")) return "set";

	return "pending";
}

/**
 * Where the winner [W] and the loser [L] go when they leave the bracket from this match.
 */
function MatchExitLabels({
	match,
	destinations,
	groups,
	hasLine,
}: {
	match: MatchProps["match"];
	destinations: MatchExitDestinations;
	groups?: MatchExitGroups;
	hasLine: boolean;
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();

	const exitRow = (type: "winner" | "loser", bracketIdx: number | null) => ({
		type,
		bracketIdx,
		groupId: groups?.[type] ?? undefined,
		bracket:
			bracketIdx === null ? null : tournament.bracketsMeta[bracketIdx]?.name,
		isLinkable: tournament.visibleBracketsMeta.some(
			(bracket) => bracket.idx === bracketIdx,
		),
	});

	const winner = exitRow("winner", destinations.winner);
	const loser = exitRow("loser", destinations.loser);
	const rows = (
		match.winnerSide === "opponent2" ? [loser, winner] : [winner, loser]
	).filter((row) => hasLine || row.bracket);

	return (
		<div
			className={clsx(styles.matchExits, {
				[styles.matchExitsSingle]: rows.length === 1,
			})}
			data-testid="match-exits"
		>
			{rows.map(({ type, bracket, bracketIdx, groupId, isLinkable }) => {
				if (!bracket) {
					return <div key={type} className={styles.matchExitRow} />;
				}

				const title = t(
					type === "winner"
						? "tournament:bracket.exit.winner"
						: "tournament:bracket.exit.loser",
					{ bracket },
				);
				const label = matchExitLabel(bracket, type);

				return (
					<div key={type} className={styles.matchExitRow}>
						<span className={styles.matchExitDots} aria-hidden="true" />
						{isLinkable && bracketIdx !== null ? (
							<Link
								to={tournamentBracketsPage({
									tournamentId: tournament.ctx.id,
									bracketIdx,
									groupId,
								})}
								className={styles.matchExit}
								title={title}
							>
								{label}
							</Link>
						) : (
							<span className={styles.matchExit} title={title}>
								{label}
							</span>
						)}
					</div>
				);
			})}
		</div>
	);
}

/** Text shown right of a match for where its winner or loser goes, e.g. "Beta [L]". */
export function matchExitLabel(bracketName: string, type: "winner" | "loser") {
	return `${bracketName} ${type === "winner" ? "[W]" : "[L]"}`;
}

function MatchHeader({ match, type, roundNumber, group }: MatchProps) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const vods = useTournamentVods();
	const streamingParticipants = tournament.streamingParticipantIds;

	const prefix = () => {
		if (type === "winners") return "WB ";
		if (type === "losers") return "LB ";
		if (type === "grands") return "GF ";
		if (type === "groups") return `${group}`;
		return "";
	};

	const isOver = Boolean(match.winnerSide);
	const matchVods = isOver ? vods.filter((v) => v.matchId === match.id) : [];
	const hasStreams = () => {
		if (isOver || !match.opponent1?.id || !match.opponent2?.id) return false;
		if (tournament.castChannelOfMatch(match.id)) return true;

		const matchParticipants = [match.opponent1.id, match.opponent2.id].flatMap(
			(teamId) => tournament.teamById(teamId)?.memberUserIds ?? [],
		);

		return streamingParticipants.some((p) => matchParticipants.includes(p));
	};
	const queueEntry = tournament.publicStreamQueueEntryByMatchId(match.id);
	// a match put on stream before it can start (a team not known yet) is not live yet
	const toBeCastOn =
		!isOver && queueEntry && (!queueEntry.isOnStream || !match.startedAt)
			? (tournament.ctx.castAccounts ?? []).find((castAccount) =>
					LiveStream.isSameAccount(castAccount, queueEntry),
				)
			: undefined;
	const station = useMatchStation(match.id);

	return (
		<div className={styles.matchHeader}>
			<div className={styles.matchHeaderBox} data-testid="match-header-box">
				{prefix()}
				{roundNumber}.{match.number}
			</div>
			{station ? (
				<SendouPopover
					placement="top"
					trigger={
						<SendouButton
							className={clsx(
								styles.matchHeaderBox,
								styles.matchHeaderBoxButton,
								styles.matchHeaderStation,
							)}
							testId="bracket-match-station"
						>
							<Gamepad2 aria-hidden="true" />
							{station.shortName}
						</SendouButton>
					}
				>
					<div className="stack xs">
						<div className="font-bold">{station.name}</div>
						{station.locationNote ? (
							<div className="text-sm text-lighter">{station.locationNote}</div>
						) : null}
					</div>
				</SendouPopover>
			) : toBeCastOn ? (
				<SendouPopover
					trigger={
						<SendouButton
							className={clsx(
								styles.matchHeaderBox,
								styles.matchHeaderBoxButton,
								styles.matchHeaderCast,
							)}
							testId="bracket-match-cast"
						>
							{queueEntry?.isHeld ? "🔒" : "📺"} {t("tournament:matches.cast")}
						</SendouButton>
					}
				>
					{queueEntry?.isHeld
						? t("tournament:bracket.toBeCastHeld", {
								channel: toBeCastOn.name,
							})
						: t("tournament:bracket.toBeCast", { channel: toBeCastOn.name })}
				</SendouPopover>
			) : hasStreams() && match.startedAt ? (
				<SendouPopover
					placement="top"
					popoverClassName="w-max"
					trigger={
						<SendouButton
							className={clsx(
								styles.matchHeaderBox,
								styles.matchHeaderBoxButton,
							)}
						>
							🔴 LIVE
						</SendouButton>
					}
				>
					<MatchStreams match={match} />
				</SendouPopover>
			) : matchVods.length > 0 ? (
				<SendouPopover
					placement="top"
					popoverClassName="w-max"
					trigger={
						<SendouButton
							className={clsx(
								styles.matchHeaderBox,
								styles.matchHeaderBoxButton,
							)}
						>
							📺 VOD
						</SendouButton>
					}
				>
					<MatchVods vods={matchVods} />
				</SendouPopover>
			) : null}
		</div>
	);
}

function MatchContent({
	match,
	isPreview,
	children,
}: MatchProps & { children: React.ReactNode }) {
	const tournament = useTournament();

	if (!isPreview) {
		return (
			<Link
				className={styles.match}
				to={tournamentMatchPage({
					tournamentId: tournament.ctx.id,
					matchId: match.id,
				})}
				data-match-id={match.id}
			>
				{children}
			</Link>
		);
	}

	return <div className={styles.match}>{children}</div>;
}

function MatchRow({
	match,
	side,
	isPreview,
	showSimulation,
	bracket,
	spoilerCensor,
}: MatchProps & { side: 1 | 2 }) {
	const user = useUser();
	const tournament = useTournament();

	const opponentKey = `opponent${side}` as const;
	const opponent = match[`opponent${side}`];

	const score = () => {
		if (spoilerCensor) return null;
		if (!match.opponent1?.id || !match.opponent2?.id || isPreview) return null;

		const opponentScore = opponent!.score;

		// Display W/L as the score might not reflect the winner set in the early ending
		const round = bracket.data.round.find((r) => r.id === match.roundId);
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
			return match.winnerSide === opponentKey ? "W" : "L";
		}

		return opponentScore ?? 0;
	};

	const isLoser =
		spoilerCensor || !match.winnerSide
			? false
			: match.winnerSide !== opponentKey;

	const { team, simulated } = (() => {
		if (opponent?.id) {
			return { team: tournament.teamById(opponent.id), simulated: false };
		}

		const simulatedMatch = showSimulation
			? bracket.simulatedMatch(match.id)
			: undefined;
		const simulatedOpponent = simulatedMatch?.[opponentKey];

		return simulatedOpponent?.id
			? { team: tournament.teamById(simulatedOpponent.id), simulated: true }
			: { team: null, simulated: true };
	})();

	const ownTeam = tournament.teamMemberOfByUser(user);

	const logoSrc = team ? team.logoUrl : null;
	const showAvatar = spoilerCensor === "full" ? false : !simulated && team;

	const isBigSeedNumber =
		spoilerCensor === "full" ? false : team?.seed && team.seed > 99;

	const displayedSeed = spoilerCensor === "full" ? null : team?.seed;
	const displayedName =
		spoilerCensor === "full" ? "???" : (team?.name ?? "???");

	return (
		<div
			className={clsx("stack horizontal", { "text-lighter": isLoser })}
			data-participant-id={team?.id}
		>
			<div
				className={clsx(styles.matchSeed, {
					"text-lighter italic opaque": simulated,
					[styles.matchSeedWide]: isBigSeedNumber,
				})}
			>
				{displayedSeed}
			</div>
			{showAvatar ? (
				<Avatar
					size="xxxs"
					url={logoSrc}
					identiconInput={team!.name}
					className="mr-1"
				/>
			) : null}
			<div
				className={clsx(styles.matchTeamName, "truncate", {
					"text-theme-secondary":
						!simulated && ownTeam && ownTeam?.id === team?.id,
					"text-lighter italic opaque": simulated,
					[styles.matchTeamNameNarrow]:
						// either but not both
						(showAvatar || isBigSeedNumber) && !(showAvatar && isBigSeedNumber),
					// both
					[styles.matchTeamNameNarrowest]: showAvatar && isBigSeedNumber,
					invisible: !team,
				})}
				data-testid="match-team-name"
			>
				{displayedName}
			</div>{" "}
			<div className={styles.matchScore} data-testid="match-score">
				{score()}
			</div>
		</div>
	);
}

function MatchStreams({ match }: Pick<MatchProps, "match">) {
	const tournament = useTournament();

	if (!match.opponent1?.id || !match.opponent2?.id) {
		return null;
	}

	const castingAccount = tournament.castChannelOfMatch(match.id);

	const matchParticipants = [match.opponent1.id, match.opponent2.id].flatMap(
		(teamId) => tournament.teamById(teamId)?.memberUserIds ?? [],
	);

	const streamsOfThisMatch = tournament.streams.filter(
		(stream) =>
			(stream.userId && matchParticipants.includes(stream.userId)) ||
			(castingAccount && LiveStream.isSameAccount(stream, castingAccount)),
	);

	if (streamsOfThisMatch.length === 0) {
		return (
			<div className={styles.streamPopover}>
				After all there seems to be no streams of this match. Check the{" "}
				<Link to={tournamentStreamsPage(tournament.ctx.id)}>streams page</Link>{" "}
				for all the available streams.
			</div>
		);
	}

	return (
		<div
			className={clsx("stack md justify-center", styles.streamPopover)}
			data-testid="stream-popover"
		>
			{LiveStream.groupByStreamer(streamsOfThisMatch).map((streamer) => (
				<TournamentStream
					key={LiveStream.key(streamer.streams[0])}
					streamer={streamer}
					withThumbnail={false}
				/>
			))}
		</div>
	);
}

interface MatchVodsProps {
	vods: VodsByTournamentId;
}

function MatchVods({ vods }: MatchVodsProps) {
	const { i18n } = useTranslation();

	return (
		<div className={styles.vodGrid}>
			{vods.map((vod) => {
				const user = vod.user;

				return (
					<a
						key={`${vod.platformVideoId}-${vod.account}`}
						href={vodUrl(vod)}
						target="_blank"
						rel="noopener noreferrer"
					>
						<span className={styles.vodUser}>
							{user ? (
								<>
									<Avatar size="xxs" user={user} />
									<span className="font-semi-bold">{user.username}</span>
								</>
							) : (
								<span className="font-semi-bold">{vod.account}</span>
							)}
						</span>
						<span className={clsx("text-theme-secondary", styles.vodTeamName)}>
							{user ? vod.teamName : null}
						</span>
						<span className="text-lighter stack horizontal xs items-center">
							<StreamPlatformIcon
								platform={vod.platform}
								className={styles.vodPlatformIcon}
							/>
							<Eye size={12} />
							{new Intl.NumberFormat(i18n.language).format(vod.viewCount)}
						</span>
					</a>
				);
			})}
		</div>
	);
}

function MatchTimer({ match, bracket }: Pick<MatchProps, "match" | "bracket">) {
	const tournament = useTournament();

	// LAN matches have no deadline, the stations set the pace
	if (tournament.isLan) return null;
	if (bracket.hasScheduling) return null;
	if (!match.startedAt) return null;

	const isOver = Boolean(match.winnerSide);
	if (isOver) return null;

	if (tournament.isMatchHeldForCast(match.id)) return null;

	const round = bracket.data.round.find((r) => r.id === match.roundId);
	const bestOf = round?.maps?.count;
	if (!bestOf) return null;

	return (
		<MatchTimerInner
			startedAt={match.startedAt}
			gamesCompleted={
				(match.opponent1?.score ?? 0) + (match.opponent2?.score ?? 0)
			}
			bestOf={bestOf}
		/>
	);
}

interface MatchTimerInnerProps {
	startedAt: number;
	gamesCompleted: number;
	bestOf: number;
}

function MatchTimerInner({
	startedAt,
	gamesCompleted,
	bestOf,
}: MatchTimerInnerProps) {
	const startedAtDate = databaseTimestampToDate(startedAt);
	const now = useAutoRerender("minute", { alignTo: startedAtDate });

	const elapsedMinutes = Math.floor(
		(now.getTime() - startedAtDate.getTime()) / 60_000,
	);
	const status = Deadline.matchStatus({
		elapsedMinutes,
		gamesCompleted,
		maxGamesCount: bestOf,
	});

	const displayText = elapsedMinutes >= 60 ? "1h+" : `${elapsedMinutes}m`;

	return (
		<div className={styles.matchTimer} data-testid="bracket-match-timer">
			<div
				className={clsx(styles.matchHeaderBox, styles.matchHeaderBoxButton, {
					[styles.matchTimerWarning]: status === "warning",
					[styles.matchTimerError]: status === "error",
				})}
				// the clock has moved on since the server rendered
				suppressHydrationWarning
			>
				{displayText}
			</div>
		</div>
	);
}

interface MatchLineProps {
	lineType?: LineType;
	verticalExtend?: number;
}

function MatchLine({ lineType, verticalExtend }: MatchLineProps) {
	if (!lineType || lineType === "none") return null;

	const lineClass =
		lineType === "straight"
			? styles.matchLineStraight
			: lineType === "curve-up"
				? styles.matchLineCurveUp
				: styles.matchLineCurveDown;

	const style = verticalExtend
		? ({
				"--bracket-vertical-extend": `${verticalExtend}px`,
			} as React.CSSProperties)
		: undefined;

	return (
		<div
			className={clsx(styles.matchLineContainer, lineClass)}
			style={style}
			data-line-type={lineType}
		>
			{lineType === "curve-down" ? (
				<div className={styles.matchLineConnectorDown} style={style} />
			) : null}
			{lineType === "curve-up" ? (
				<div className={styles.matchLineConnectorUp} style={style} />
			) : null}
		</div>
	);
}
