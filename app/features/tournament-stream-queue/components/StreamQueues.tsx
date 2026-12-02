import clsx from "clsx";
import {
	ArrowDown,
	ArrowUp,
	ChevronRight,
	CirclePlay,
	Lock,
	LockOpen,
	MoreHorizontal,
	Plus,
	SkipForward,
	Trash2,
	Tv,
} from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import * as R from "remeda";
import { ActionButton } from "~/components/ActionButton";
import { SendouButton } from "~/components/elements/Button";
import { SendouMenu, SendouMenuItem } from "~/components/elements/Menu";
import { SendouPopover } from "~/components/elements/Popover";
import { StreamPlatformIcon } from "~/features/live-streams/components/StreamPlatformIcon";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import { useTournament } from "~/features/tournament/tournament-context";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { tournamentMatchPage } from "~/utils/urls";
import * as StreamQueue from "../core/StreamQueue";
import type {
	StreamQueueBoardChannel,
	StreamQueueBoardEntry,
	StreamQueueMatch,
	StreamQueueUpcomingMatch,
	StreamQueueUpcomingRound,
} from "../core/StreamQueueBoard";
import { streamQueueActionSchema } from "../tournament-stream-queue-schemas";
import { tournamentStreamQueueRoute } from "../tournament-stream-queue-urls";
import styles from "./StreamQueues.module.css";

type Channel = Pick<StreamQueueBoardChannel, "platform" | "account" | "name">;

/** Every cast channel's stream queue side by side. */
export function StreamQueues({
	channels,
}: {
	channels: StreamQueueBoardChannel[];
}) {
	return (
		<div className={styles.queues}>
			{channels.map((channel) => (
				<ChannelQueue key={LiveStream.key(channel)} channel={channel} />
			))}
		</div>
	);
}

function ChannelQueue({ channel }: { channel: StreamQueueBoardChannel }) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const formAction = tournamentStreamQueueRoute(tournament.ctx.id);
	const channelFields = {
		platform: channel.platform,
		account: channel.account,
	};

	return (
		<section
			className={styles.channel}
			data-testid={`stream-queue-${channel.account}`}
		>
			<header className={styles.channelHeader}>
				<StreamPlatformIcon
					platform={channel.platform}
					className={styles.platformIcon}
				/>
				<h2 className={styles.channelName}>{channel.name}</h2>
				{channel.nextBlockedReason ? (
					<SendouPopover
						trigger={
							<SendouButton
								size="small"
								icon={<SkipForward />}
								testId={`next-match-${channel.account}-button`}
							>
								{t("tournament:streamQueue.next")}
							</SendouButton>
						}
					>
						<p
							className={styles.nextBlockedInfo}
							data-testid="next-match-blocked-info"
						>
							{t(
								`tournament:streamQueue.nextBlocked.${channel.nextBlockedReason}`,
							)}
						</p>
					</SendouPopover>
				) : (
					<ActionButton
						schema={streamQueueActionSchema}
						action="NEXT_MATCH"
						fields={{ channel: channelFields }}
						formAction={formAction}
						size="small"
						icon={<SkipForward />}
						testId={`next-match-${channel.account}-button`}
					>
						{t("tournament:streamQueue.next")}
					</ActionButton>
				)}
			</header>
			<ol className={styles.list}>
				<li className={styles.onStreamRow}>
					<div className={styles.onStreamLabel}>
						{t("tournament:streamQueue.onStream")}
					</div>
					{channel.onStream ? (
						<div className={styles.row} data-testid="on-stream-entry">
							<EntrySummary entry={channel.onStream} />
						</div>
					) : (
						<p className={clsx(styles.note, "italic")}>
							{t("tournament:streamQueue.nothingOnStream")}
						</p>
					)}
				</li>
				{channel.queue.map((entry, idx) => (
					<li
						key={entry.id}
						className={styles.row}
						data-testid="stream-queue-entry"
					>
						<span className={styles.position}>{idx + 1}</span>
						<EntrySummary entry={entry} />
						<QueuedEntryActions
							entry={entry}
							isFirst={idx === 0}
							isLast={idx === channel.queue.length - 1}
						/>
					</li>
				))}
			</ol>
			{channel.queue.length === 0 ? (
				<p className={styles.note}>{t("tournament:streamQueue.emptyQueue")}</p>
			) : null}
		</section>
	);
}

function QueuedEntryActions({
	entry,
	isFirst,
	isLast,
}: {
	entry: StreamQueueBoardEntry;
	isFirst: boolean;
	isLast: boolean;
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const formAction = tournamentStreamQueueRoute(tournament.ctx.id);
	const { submit } = useActionSubmit(streamQueueActionSchema, {
		action: formAction,
	});

	return (
		<div className={styles.rowActions}>
			<ActionButton
				schema={streamQueueActionSchema}
				action="MOVE_IN_QUEUE"
				fields={{ entryId: entry.id, direction: "UP" }}
				formAction={formAction}
				size="miniscule"
				variant="minimal"
				shape="square"
				icon={<ArrowUp />}
				isDisabled={isFirst}
				aria-label={t("tournament:streamQueue.moveUp")}
				testId="move-up-button"
			/>
			<ActionButton
				schema={streamQueueActionSchema}
				action="MOVE_IN_QUEUE"
				fields={{ entryId: entry.id, direction: "DOWN" }}
				formAction={formAction}
				size="miniscule"
				variant="minimal"
				shape="square"
				icon={<ArrowDown />}
				isDisabled={isLast}
				aria-label={t("tournament:streamQueue.moveDown")}
				testId="move-down-button"
			/>
			<SendouMenu
				opensLeft
				trigger={
					<SendouButton
						size="miniscule"
						variant="minimal"
						shape="square"
						icon={<MoreHorizontal />}
						aria-label={t("tournament:streamQueue.moreActions")}
						testId="entry-actions-button"
					/>
				}
			>
				{typeof entry.match?.id === "number" && entry.status !== "FLAGGED" ? (
					<SendouMenuItem
						icon={<CirclePlay />}
						onAction={() => submit("PUT_ON_STREAM", { entryId: entry.id })}
						data-testid="put-on-stream-button"
					>
						{t("tournament:streamQueue.putOnStream")}
					</SendouMenuItem>
				) : null}
				<SendouMenuItem
					icon={<Trash2 />}
					isDestructive
					onAction={() => submit("REMOVE_FROM_QUEUE", { entryId: entry.id })}
					data-testid="remove-from-queue-button"
				>
					{t("tournament:streamQueue.remove")}
				</SendouMenuItem>
			</SendouMenu>
		</div>
	);
}

function EntrySummary({ entry }: { entry: StreamQueueBoardEntry }) {
	const { t } = useTranslation(["tournament"]);
	const isHeld =
		entry.isHeld &&
		(entry.status === "HELD" || entry.status === "WAITING_FOR_TEAMS");
	const statusText =
		entry.status === "FINISHED" ||
		entry.status === "FLAGGED" ||
		entry.status === "NOT_STARTED"
			? t(`tournament:streamQueue.status.${entry.status}`)
			: null;
	const statusInfo =
		entry.status === "FLAGGED"
			? t("tournament:streamQueue.status.flaggedInfo")
			: entry.status === "NOT_STARTED"
				? t("tournament:streamQueue.status.notStartedInfo")
				: undefined;

	return (
		<div className={styles.summary}>
			{entry.match ? (
				<MatchLink
					match={entry.match}
					showScore={
						entry.status === "IN_PROGRESS" || entry.status === "FINISHED"
					}
				/>
			) : (
				<span className={styles.matchGone}>
					{t("tournament:streamQueue.matchGone")}
				</span>
			)}
			{isHeld || statusText ? (
				<div className={styles.statusLine}>
					{isHeld ? <HeldBadge entryId={entry.id} /> : null}
					{statusText ? (
						<span
							className={clsx(styles.status, {
								[styles.statusFlagged]: entry.status === "FLAGGED",
							})}
							title={statusInfo}
							data-testid="stream-queue-entry-status"
						>
							{statusText}
						</span>
					) : null}
				</div>
			) : null}
		</div>
	);
}

/** Says why the match can't be started yet and lets its teams play it anyway. */
function HeldBadge({ entryId }: { entryId: number }) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();

	return (
		<SendouPopover
			trigger={
				<SendouButton
					size="miniscule"
					variant="minimal"
					icon={<Lock />}
					className={styles.heldButton}
					testId="held-button"
				>
					{t("tournament:streamQueue.status.HELD")}
				</SendouButton>
			}
		>
			<div className={styles.heldPopover}>
				<p>{t("tournament:streamQueue.heldInfo")}</p>
				<ActionButton
					schema={streamQueueActionSchema}
					action="RELEASE"
					fields={{ entryId }}
					formAction={tournamentStreamQueueRoute(tournament.ctx.id)}
					size="small"
					icon={<LockOpen />}
					testId="release-button"
				>
					{t("tournament:streamQueue.letThemPlay")}
				</ActionButton>
			</div>
		</SendouPopover>
	);
}

/**
 * The ongoing and upcoming matches in no stream queue by round, each with a button to queue it. A round a match was
 * already picked from starts collapsed, and collapses again whenever another match of it is picked.
 */
export function UpcomingMatches({
	rounds,
	channels,
}: {
	rounds: StreamQueueUpcomingRound[];
	channels: Channel[];
}) {
	const { t } = useTranslation(["tournament"]);
	const [toggledByRoundKey, setToggledByRoundKey] = React.useState<
		Record<string, { isOpen: boolean; pickedMatchCount: number }>
	>({});
	const matchCount = R.sumBy(rounds, (round) => round.matches.length);

	return (
		<section className={styles.upcoming}>
			<h2 className={styles.heading}>
				{t("tournament:streamQueue.upcoming")}
				<span className={styles.count}>{matchCount}</span>
			</h2>
			{rounds.length === 0 ? (
				<p className={styles.note}>{t("tournament:streamQueue.noUpcoming")}</p>
			) : (
				rounds.map((round) => {
					const toggled = toggledByRoundKey[round.key];
					// a toggle only lasts until another match of the round is picked
					const isOpen =
						toggled && toggled.pickedMatchCount === round.pickedMatchCount
							? toggled.isOpen
							: round.pickedMatchCount === 0;

					return (
						<UpcomingRound
							key={round.key}
							round={round}
							channels={channels}
							isOpen={isOpen}
							onToggle={() =>
								setToggledByRoundKey((current) => ({
									...current,
									[round.key]: {
										isOpen: !isOpen,
										pickedMatchCount: round.pickedMatchCount,
									},
								}))
							}
						/>
					);
				})
			)}
		</section>
	);
}

function UpcomingRound({
	round,
	channels,
	isOpen,
	onToggle,
}: {
	round: StreamQueueUpcomingRound;
	channels: Channel[];
	isOpen: boolean;
	onToggle: () => void;
}) {
	const { t } = useTranslation(["tournament"]);
	const listId = React.useId();

	return (
		<div className={styles.round} data-testid="upcoming-round">
			<button
				type="button"
				className={styles.roundHeader}
				aria-expanded={isOpen}
				aria-controls={listId}
				onClick={onToggle}
			>
				<ChevronRight
					className={clsx(styles.roundChevron, {
						[styles.roundChevronOpen]: isOpen,
					})}
					aria-hidden
				/>
				<span className={styles.roundTitle}>{round.name}</span>
				<span className={styles.count}>{round.matches.length}</span>
				{round.pickedMatchCount > 0 ? (
					<span
						className={styles.roundPicked}
						data-testid="upcoming-round-picked"
					>
						<Tv aria-hidden />
						{t("tournament:streamQueue.roundPicked", {
							count: round.pickedMatchCount,
						})}
					</span>
				) : null}
			</button>
			{isOpen ? (
				<ol id={listId} className={styles.upcomingList}>
					{round.matches.map((match) => (
						<li
							key={match.pair ? StreamQueue.pairKey(match.pair) : match.id}
							className={styles.upcomingRow}
							data-testid="upcoming-match"
						>
							<MatchLink
								match={match}
								showScore={hasScore(match)}
								queuedCounts={match.queuedCounts}
							/>
							<AddToQueue match={match} channels={channels} />
						</li>
					))}
				</ol>
			) : null}
		</div>
	);
}

function AddToQueue({
	match,
	channels,
}: {
	match: StreamQueueUpcomingMatch;
	channels: Channel[];
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const formAction = tournamentStreamQueueRoute(tournament.ctx.id);
	const { submit } = useActionSubmit(streamQueueActionSchema, {
		action: formAction,
	});
	const channelFields = (channel: Channel) => ({
		platform: channel.platform,
		account: channel.account,
	});
	const buttonProps = {
		schema: streamQueueActionSchema,
		formAction,
		size: "miniscule",
		variant: "minimal",
		icon: <Plus />,
	} as const;

	if (channels.length === 1) {
		const [channel] = channels;
		const testId = `add-to-queue-${channel.account}-button`;

		return match.pair ? (
			<ActionButton
				{...buttonProps}
				action="ADD_PAIR_TO_QUEUE"
				fields={{ ...match.pair, channel: channelFields(channel) }}
				testId={testId}
			>
				{t("tournament:streamQueue.add")}
			</ActionButton>
		) : (
			<ActionButton
				{...buttonProps}
				action="ADD_TO_QUEUE"
				fields={{ matchId: match.id, channel: channelFields(channel) }}
				testId={testId}
			>
				{t("tournament:streamQueue.add")}
			</ActionButton>
		);
	}

	const add = (channel: Channel) => {
		if (match.pair) {
			submit("ADD_PAIR_TO_QUEUE", {
				...match.pair,
				channel: channelFields(channel),
			});
		} else if (match.id !== null) {
			submit("ADD_TO_QUEUE", {
				matchId: match.id,
				channel: channelFields(channel),
			});
		}
	};

	return (
		<SendouMenu
			opensLeft
			trigger={
				<SendouButton
					size="miniscule"
					variant="minimal"
					icon={<Plus />}
					testId="add-to-queue-button"
				>
					{t("tournament:streamQueue.add")}
				</SendouButton>
			}
		>
			{channels.map((channel) => (
				<SendouMenuItem
					key={LiveStream.key(channel)}
					icon={<StreamPlatformIcon platform={channel.platform} />}
					onAction={() => add(channel)}
					data-testid={`add-to-queue-${channel.account}-button`}
				>
					{channel.name}
				</SendouMenuItem>
			))}
		</SendouMenu>
	);
}

/**
 * "Team A vs Team B" over the round, the whole of it linking to the match page once the match exists. `queuedCounts`
 * badges each team with how many of its matches wait in the stream queues.
 */
function MatchLink({
	match,
	showScore,
	queuedCounts = [0, 0],
}: {
	match: StreamQueueMatch;
	showScore: boolean;
	queuedCounts?: [number, number];
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const [teamOne, teamTwo] = match.teams;

	const content = (
		<>
			<span className={styles.teams}>
				<TeamName name={teamOne?.name} queuedCount={queuedCounts[0]} />
				{showScore ? (
					<span className={styles.score}>
						{match.score[0]}–{match.score[1]}
					</span>
				) : (
					<span className={styles.versus}>
						{t("tournament:streamQueue.versus")}
					</span>
				)}
				<TeamName name={teamTwo?.name} queuedCount={queuedCounts[1]} />
			</span>
			<span className={styles.roundName}>{match.name}</span>
		</>
	);

	if (match.id === null) {
		return <span className={styles.matchLink}>{content}</span>;
	}

	return (
		<Link
			to={tournamentMatchPage({
				tournamentId: tournament.ctx.id,
				matchId: match.id,
			})}
			className={styles.matchLink}
		>
			{content}
		</Link>
	);
}

function TeamName({
	name,
	queuedCount = 0,
}: {
	name: string | undefined;
	queuedCount?: number;
}) {
	const { t } = useTranslation(["tournament"]);

	const teamName = (
		<span className={clsx(styles.teamName, { [styles.tbd]: !name })}>
			{name ?? t("tournament:streamQueue.teamTbd")}
		</span>
	);

	if (queuedCount === 0) return teamName;

	const label = t("tournament:streamQueue.queuedCount", {
		count: queuedCount,
	});

	return (
		<span className={styles.teamWithCount}>
			{teamName}
			<span
				className={styles.queuedCount}
				role="img"
				title={label}
				aria-label={label}
				data-testid="team-queued-count"
			>
				<Tv aria-hidden />
				<span className={styles.queuedCountNumber}>{queuedCount}</span>
			</span>
		</span>
	);
}

function hasScore(match: StreamQueueMatch) {
	return match.score[0] + match.score[1] > 0;
}
