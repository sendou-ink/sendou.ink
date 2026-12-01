import clsx from "clsx";
import {
	ArrowDown,
	ArrowUp,
	CirclePlay,
	Lock,
	LockOpen,
	MoreHorizontal,
	Plus,
	SkipForward,
	Trash2,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ActionButton } from "~/components/ActionButton";
import { SendouButton } from "~/components/elements/Button";
import { SendouMenu, SendouMenuItem } from "~/components/elements/Menu";
import { SendouPopover } from "~/components/elements/Popover";
import { StreamPlatformIcon } from "~/features/live-streams/components/StreamPlatformIcon";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import { useTournament } from "~/features/tournament/tournament-context";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { tournamentMatchPage } from "~/utils/urls";
import type {
	StreamQueueBoardChannel,
	StreamQueueBoardEntry,
	StreamQueueMatch,
	StreamQueueUpcomingMatch,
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
				<ActionButton
					schema={streamQueueActionSchema}
					action="NEXT_MATCH"
					fields={{ channel: channelFields }}
					formAction={formAction}
					size="small"
					icon={<SkipForward />}
					isDisabled={!channel.hasNext && !channel.onStream}
					testId={`next-match-${channel.account}-button`}
				>
					{t("tournament:streamQueue.next")}
				</ActionButton>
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
				{entry.match && entry.status !== "FLAGGED" ? (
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
		entry.status === "FINISHED" || entry.status === "FLAGGED"
			? t(`tournament:streamQueue.status.${entry.status}`)
			: null;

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
							title={
								entry.status === "FLAGGED"
									? t("tournament:streamQueue.status.flaggedInfo")
									: undefined
							}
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

/** The ongoing and upcoming matches in no stream queue, each with a button to queue it. */
export function UpcomingMatches({
	matches,
	channels,
}: {
	matches: StreamQueueUpcomingMatch[];
	channels: Channel[];
}) {
	const { t } = useTranslation(["tournament"]);

	return (
		<section className={styles.upcoming}>
			<h2 className={styles.heading}>
				{t("tournament:streamQueue.upcoming")}
				<span className={styles.count}>{matches.length}</span>
			</h2>
			{matches.length === 0 ? (
				<p className={styles.note}>{t("tournament:streamQueue.noUpcoming")}</p>
			) : (
				<ol className={styles.upcomingList}>
					{matches.map((match) => (
						<li
							key={match.id}
							className={styles.upcomingRow}
							data-testid="upcoming-match"
						>
							<MatchLink match={match} showScore={hasScore(match)} />
							<AddToQueue matchId={match.id} channels={channels} />
						</li>
					))}
				</ol>
			)}
		</section>
	);
}

function AddToQueue({
	matchId,
	channels,
}: {
	matchId: number;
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

	if (channels.length === 1) {
		const [channel] = channels;

		return (
			<ActionButton
				schema={streamQueueActionSchema}
				action="ADD_TO_QUEUE"
				fields={{ matchId, channel: channelFields(channel) }}
				formAction={formAction}
				size="miniscule"
				variant="minimal"
				icon={<Plus />}
				testId={`add-to-queue-${channel.account}-button`}
			>
				{t("tournament:streamQueue.add")}
			</ActionButton>
		);
	}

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
					onAction={() =>
						submit("ADD_TO_QUEUE", {
							matchId,
							channel: channelFields(channel),
						})
					}
					data-testid={`add-to-queue-${channel.account}-button`}
				>
					{channel.name}
				</SendouMenuItem>
			))}
		</SendouMenu>
	);
}

/** "Team A vs Team B" over the round, the whole of it linking to the match page. */
function MatchLink({
	match,
	showScore,
}: {
	match: StreamQueueMatch;
	showScore: boolean;
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const [teamOne, teamTwo] = match.teams;

	return (
		<Link
			to={tournamentMatchPage({
				tournamentId: tournament.ctx.id,
				matchId: match.id,
			})}
			className={styles.matchLink}
		>
			<span className={styles.teams}>
				<TeamName name={teamOne?.name} />
				{showScore ? (
					<span className={styles.score}>
						{match.score[0]}–{match.score[1]}
					</span>
				) : (
					<span className={styles.versus}>
						{t("tournament:streamQueue.versus")}
					</span>
				)}
				<TeamName name={teamTwo?.name} />
			</span>
			<span className={styles.roundName}>{match.name}</span>
		</Link>
	);
}

function TeamName({ name }: { name: string | undefined }) {
	const { t } = useTranslation(["tournament"]);

	return (
		<span className={clsx(styles.teamName, { [styles.tbd]: !name })}>
			{name ?? t("tournament:streamQueue.teamTbd")}
		</span>
	);
}

function hasScore(match: StreamQueueMatch) {
	return match.score[0] + match.score[1] > 0;
}
