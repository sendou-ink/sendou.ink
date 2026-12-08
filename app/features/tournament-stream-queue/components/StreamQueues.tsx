import clsx from "clsx";
import {
	ArrowDown,
	ArrowUp,
	ChevronRight,
	CircleAlert,
	CirclePlay,
	CircleStop,
	Clock,
	Info,
	Lock,
	LockOpen,
	Medal,
	MoreHorizontal,
	Plus,
	Scale,
	Search,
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
import {
	SendouSelect,
	SendouSelectItem,
	SendouSelectItemSection,
} from "~/components/elements/Select";
import { Input } from "~/components/Input";
import { useLiveRevalidation } from "~/features/chat/chat-hooks";
import { useEventsTopic } from "~/features/events/events-hooks";
import { StreamPlatformIcon } from "~/features/live-streams/components/StreamPlatformIcon";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import { useTournament } from "~/features/tournament/tournament-context";
import type { EtaRange } from "~/features/tournament-stations/core/EtaSimulation";
import { SHOWN_MINUTES_STEP } from "~/features/tournament-stations/core/StartsIn";
import {
	useFormatStartsIn,
	useStartsInMinutes,
} from "~/features/tournament-stations/tournament-stations-hooks";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useHydrated } from "~/hooks/useHydrated";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import { tournamentMatchPage } from "~/utils/urls";
import type * as MatchRating from "../core/MatchRating";
import * as StreamQueue from "../core/StreamQueue";
import type {
	StreamQueueBoardChannel,
	StreamQueueBoardEntry,
	StreamQueueMatch,
	StreamQueueUpcomingMatch,
	StreamQueueUpcomingRound,
} from "../core/StreamQueueBoard";
import * as UpcomingMatchesView from "../core/UpcomingMatches";
import { streamQueueActionSchema } from "../tournament-stream-queue-schemas";
import {
	UPCOMING_MATCH_SORTS,
	upcomingMatchesSearchParams,
} from "../tournament-stream-queue-search-params";
import { tournamentStreamQueueRoute } from "../tournament-stream-queue-urls";
import styles from "./StreamQueues.module.css";

const ALL_ROUNDS_KEY = "all";
/** Statuses of a queued match whose teams can play it the moment it goes on stream. */
const READY_FOR_STREAM_STATUSES: StreamQueue.EntryStatus[] = [
	"HELD",
	"PLAYABLE",
	"IN_PROGRESS",
];

type Channel = Pick<StreamQueueBoardChannel, "platform" | "account" | "name">;

/** The channels' stream queues side by side over the ongoing and upcoming matches to add to them. */
export function StreamQueueManager({
	channels,
	upcoming,
	now,
	topics,
}: {
	channels: StreamQueueBoardChannel[];
	upcoming: StreamQueueUpcomingRound[];
	/** Timestamp in milliseconds far off matches are counted from, the same on the server and the client. */
	now: number;
	/** Event topics whose events change what is shown, followed live. */
	topics: string[];
}) {
	useLiveRevalidation();

	return (
		<div className="stack xl">
			{topics.map((topic) => (
				<TopicSubscription key={topic} topic={topic} />
			))}
			<StreamQueues channels={channels} />
			<UpcomingMatches rounds={upcoming} channels={channels} now={now} />
		</div>
	);
}

function TopicSubscription({ topic }: { topic: string }) {
	useEventsTopic(topic);

	return null;
}

function StreamQueues({ channels }: { channels: StreamQueueBoardChannel[] }) {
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
	const nextMatchId = channel.nextBlockedReason ? null : channel.nextMatchId;
	const hasStation = channel.stationName !== null;
	const stationQueueIdx = channel.queue.findIndex(
		(entry) => entry.id === channel.stationEntryId,
	);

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
				{hasStation ? null : nextMatchId === null ? (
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
								`tournament:streamQueue.nextBlocked.${channel.nextBlockedReason ?? "EMPTY"}`,
							)}
						</p>
					</SendouPopover>
				) : (
					<ActionButton
						schema={streamQueueActionSchema}
						action="NEXT_MATCH"
						fields={{ channel: channelFields, matchId: nextMatchId }}
						formAction={formAction}
						size="small"
						icon={<SkipForward />}
						testId={`next-match-${channel.account}-button`}
					>
						{t("tournament:streamQueue.next")}
					</ActionButton>
				)}
			</header>
			{channel.stationName ? (
				<p className={styles.note} data-testid="stream-station-note">
					{t("tournament:streamQueue.playedOn", {
						station: channel.stationName,
					})}
				</p>
			) : null}
			<ol className={styles.list}>
				<li className={styles.onStreamRow}>
					<div className={styles.onStreamLabel}>
						{t("tournament:streamQueue.onStream")}
					</div>
					{channel.onStream ? (
						<div className={styles.row} data-testid="on-stream-entry">
							<EntrySummary entry={channel.onStream} showRatings={false} />
							{channel.onStream.id === channel.stationEntryId ? null : (
								<OnStreamEntryActions entryId={channel.onStream.id} />
							)}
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
							canMoveUp={
								idx > 0 &&
								idx !== stationQueueIdx &&
								idx - 1 !== stationQueueIdx
							}
							canMoveDown={
								idx < channel.queue.length - 1 &&
								idx !== stationQueueIdx &&
								idx + 1 !== stationQueueIdx
							}
							canPutOnStream={!hasStation}
							canRemove={idx !== stationQueueIdx}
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

/** Takes the match off stream without putting another one on, e.g. after the last match of the day. */
function OnStreamEntryActions({ entryId }: { entryId: number }) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const { submit, state } = useActionSubmit(streamQueueActionSchema, {
		action: tournamentStreamQueueRoute(tournament.ctx.id),
	});

	return (
		<div className={styles.rowActions}>
			<SendouMenu
				opensLeft
				trigger={
					<SendouButton
						size="miniscule"
						variant="minimal"
						shape="square"
						icon={<MoreHorizontal />}
						className={styles.rowActionButton}
						isPending={state !== "idle"}
						aria-label={t("tournament:streamQueue.moreActions")}
						testId="on-stream-actions-button"
					/>
				}
			>
				<SendouMenuItem
					icon={<CircleStop />}
					isDestructive
					onAction={() => submit("REMOVE_FROM_QUEUE", { entryId })}
					data-testid="take-off-stream-button"
				>
					{t("tournament:streamQueue.takeOffStream")}
				</SendouMenuItem>
			</SendouMenu>
		</div>
	);
}

function QueuedEntryActions({
	entry,
	canMoveUp,
	canMoveDown,
	canPutOnStream,
	canRemove,
}: {
	entry: StreamQueueBoardEntry;
	canMoveUp: boolean;
	canMoveDown: boolean;
	/** Not on a channel with a stream station, where the match the station plays goes on stream by itself. */
	canPutOnStream: boolean;
	/** Not the match a stream station is playing, which leaves the station on the stations board. */
	canRemove: boolean;
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const formAction = tournamentStreamQueueRoute(tournament.ctx.id);
	const { submit, state } = useActionSubmit(streamQueueActionSchema, {
		action: formAction,
	});
	const showPutOnStream =
		canPutOnStream &&
		typeof entry.match?.id === "number" &&
		entry.status !== "FLAGGED" &&
		entry.status !== "WAITING_FOR_TEAMS";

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
				className={styles.rowActionButton}
				isDisabled={!canMoveUp}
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
				className={styles.rowActionButton}
				isDisabled={!canMoveDown}
				aria-label={t("tournament:streamQueue.moveDown")}
				testId="move-down-button"
			/>
			{showPutOnStream || canRemove ? (
				<SendouMenu
					opensLeft
					trigger={
						<SendouButton
							size="miniscule"
							variant="minimal"
							shape="square"
							icon={<MoreHorizontal />}
							className={styles.rowActionButton}
							isPending={state !== "idle"}
							aria-label={t("tournament:streamQueue.moreActions")}
							testId="entry-actions-button"
						/>
					}
				>
					{showPutOnStream ? (
						<SendouMenuItem
							icon={<CirclePlay />}
							onAction={() => submit("PUT_ON_STREAM", { entryId: entry.id })}
							data-testid="put-on-stream-button"
						>
							{t("tournament:streamQueue.putOnStream")}
						</SendouMenuItem>
					) : null}
					{canRemove ? (
						<SendouMenuItem
							icon={<Trash2 />}
							isDestructive
							onAction={() =>
								submit("REMOVE_FROM_QUEUE", { entryId: entry.id })
							}
							data-testid="remove-from-queue-button"
						>
							{t("tournament:streamQueue.remove")}
						</SendouMenuItem>
					) : null}
				</SendouMenu>
			) : null}
		</div>
	);
}

function EntrySummary({
	entry,
	showRatings = true,
}: {
	entry: StreamQueueBoardEntry;
	showRatings?: boolean;
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const isHeld =
		entry.isHeld &&
		(entry.status === "HELD" || entry.status === "WAITING_FOR_TEAMS");
	const hasStatusText =
		entry.status === "FINISHED" ||
		entry.status === "FLAGGED" ||
		entry.status === "NOT_STARTED";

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
			{showRatings && entry.match?.ratings && entry.status !== "FLAGGED" ? (
				<MatchRatings match={entry.match} className={styles.entryRatings} />
			) : null}
			{isHeld || hasStatusText || entry.streamEta ? (
				<div className={styles.statusLine}>
					{isHeld ? <HeldBadge entryId={entry.id} /> : null}
					{entry.streamEta ? (
						<StreamEta
							streamEta={entry.streamEta}
							isReady={READY_FOR_STREAM_STATUSES.includes(entry.status)}
						/>
					) : null}
					{entry.status === "FINISHED" ? (
						<span
							className={styles.status}
							data-testid="stream-queue-entry-status"
						>
							{t("tournament:streamQueue.status.FINISHED")}
						</span>
					) : null}
					{entry.status === "FLAGGED" ? (
						<StatusBadge
							icon={<CircleAlert />}
							label={t("tournament:streamQueue.status.FLAGGED")}
							info={t("tournament:streamQueue.status.flaggedInfo")}
							isFlagged
						/>
					) : null}
					{entry.status === "NOT_STARTED" ? (
						<StatusBadge
							icon={<Info />}
							label={t("tournament:streamQueue.status.NOT_STARTED")}
							info={
								tournament.isLan
									? t("tournament:streamQueue.status.notStartedInfoLan")
									: t("tournament:streamQueue.status.notStartedInfo")
							}
						/>
					) : null}
				</div>
			) : null}
		</div>
	);
}

/** An entry's status that needs explaining, the explanation in a popover. */
function StatusBadge({
	icon,
	label,
	info,
	isFlagged = false,
}: {
	icon: React.JSX.Element;
	label: string;
	info: string;
	isFlagged?: boolean;
}) {
	return (
		<SendouPopover
			trigger={
				<SendouButton
					size="miniscule"
					variant="minimal"
					icon={icon}
					className={clsx(styles.statusButton, {
						[styles.statusFlagged]: isFlagged,
					})}
					testId="stream-queue-entry-status"
				>
					{label}
				</SendouButton>
			}
		>
			<p className={styles.statusInfo} data-testid="stream-queue-entry-info">
				{info}
			</p>
		</SendouPopover>
	);
}

/**
 * When the entry is expected to go on stream, and how long its teams wait for the stream (or the stream for them) when
 * that's a while. Before hydration an empty line of the same height, so the rows don't grow once the time is known.
 */
function StreamEta({
	streamEta,
	isReady,
}: {
	streamEta: NonNullable<StreamQueueBoardEntry["streamEta"]>;
	/** Whether the match's teams can play it now. One that can't isn't said to be ready however old the estimate. */
	isReady: boolean;
}) {
	const { t } = useTranslation(["tournament"]);
	const isHydrated = useHydrated();
	const formatStartsIn = useFormatStartsIn();
	const minutes = useStartsInMinutes(streamEta.onStream);

	if (!isHydrated) {
		return <span className={styles.streamEta}>{"\u200b"}</span>;
	}
	if (!minutes) return null;

	const isDue = minutes.max === 0;

	return (
		<span className={styles.streamEta} data-testid="stream-eta">
			<Tv className={styles.etaIcon} aria-hidden />
			{isDue && isReady
				? t("tournament:streamQueue.onStreamNow")
				: t("tournament:streamQueue.onStreamIn", {
						time: formatStartsIn(
							isDue
								? { min: SHOWN_MINUTES_STEP, max: SHOWN_MINUTES_STEP }
								: minutes,
						),
					})}
			{streamEta.gap ? (
				<span className={styles.gap} data-testid="stream-eta-gap">
					{t(`tournament:streamQueue.gap.${streamEta.gap.kind}`, {
						minutes: streamEta.gap.minutes,
					})}
				</span>
			) : null}
		</span>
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
function UpcomingMatches({
	rounds,
	channels,
	now,
}: {
	rounds: StreamQueueUpcomingRound[];
	channels: Channel[];
	/** Timestamp in milliseconds far off matches are counted from, the same on the server and the client. */
	now: number;
}) {
	const { t } = useTranslation(["tournament"]);
	const [params, setParams] = useSearchParamsTyped(upcomingMatchesSearchParams);
	const [toggledByRoundKey, setToggledByRoundKey] = React.useState<
		Record<string, { isOpen: boolean; pickedMatchCount: number }>
	>({});
	const roundFilters = roundFiltersOf(rounds);
	// a round filter left over from a round that has no matches anymore shows every round
	const roundFilter = roundFilters.some((filter) => filter.key === params.round)
		? params.round
		: null;
	const filters = { ...params, round: roundFilter, now };
	const { rounds: shownRounds, farOffCount } = UpcomingMatchesView.arrange(
		rounds,
		{ ...filters, showAll: params.all },
	);
	const shownFarOffCount = params.all
		? UpcomingMatchesView.arrange(rounds, { ...filters, showAll: false })
				.farOffCount
		: 0;
	const isSearching = params.team.trim() !== "";
	const matchCount = R.sumBy(shownRounds, (round) => round.matches.length);

	return (
		<section className={styles.upcoming}>
			<h2 className={styles.heading}>
				{t("tournament:streamQueue.upcoming")}
				<span className={styles.count}>{matchCount}</span>
			</h2>
			{rounds.length > 0 ? (
				<div className={styles.upcomingTools}>
					<Input
						type="search"
						className={styles.teamSearch}
						value={params.team}
						onChange={(e) => setParams({ team: e.target.value })}
						placeholder={t("tournament:streamQueue.searchTeams")}
						aria-label={t("tournament:streamQueue.searchTeams")}
						icon={<Search aria-hidden />}
						testId="upcoming-team-search"
					/>
					<RoundFilterSelect
						filters={roundFilters}
						value={roundFilter}
						onChange={(round) => setParams({ round })}
					/>
					<SendouSelect
						aria-label={t("tournament:streamQueue.sort.label")}
						className={styles.toolSelect}
						selectedKey={params.sort}
						onSelectionChange={(sort) => {
							const picked = UPCOMING_MATCH_SORTS.find((key) => key === sort);
							if (picked) setParams({ sort: picked });
						}}
						data-testid="upcoming-sort-select"
					>
						{UPCOMING_MATCH_SORTS.map((sort) => (
							<SendouSelectItem key={sort} id={sort}>
								{t(`tournament:streamQueue.sort.${sort}`)}
							</SendouSelectItem>
						))}
					</SendouSelect>
				</div>
			) : null}
			{rounds.length === 0 ? (
				<p className={styles.note}>{t("tournament:streamQueue.noUpcoming")}</p>
			) : shownRounds.length === 0 ? (
				<p className={styles.note}>
					{farOffCount > 0
						? t("tournament:streamQueue.allFarOff", {
								minutes: UpcomingMatchesView.FAR_OFF_MINUTES,
							})
						: t("tournament:streamQueue.noFilteredUpcoming")}
				</p>
			) : (
				shownRounds.map((round) => {
					const toggled = toggledByRoundKey[round.key];
					// a toggle only lasts until another match of the round is picked
					const isOpen =
						toggled && toggled.pickedMatchCount === round.pickedMatchCount
							? toggled.isOpen
							: round.pickedMatchCount === 0 ||
								isSearching ||
								roundFilter === round.key;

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
			{farOffCount > 0 || shownFarOffCount > 0 ? (
				<SendouButton
					variant="minimal"
					size="small"
					className={styles.showAllButton}
					onClick={() => setParams({ all: !params.all })}
					testId="upcoming-show-all-button"
				>
					{params.all
						? t("tournament:streamQueue.hideFarOff")
						: t("tournament:streamQueue.showFarOff", { count: farOffCount })}
				</SendouButton>
			) : null}
		</section>
	);
}

interface RoundFilter {
	key: string;
	/** Empty for a whole bracket. */
	name: string;
	bracketIdx: number;
	isWholeBracket: boolean;
}

/** Every round, grouped by bracket with a "whole bracket" option first when the rounds span several brackets. */
function RoundFilterSelect({
	filters,
	value,
	onChange,
}: {
	filters: RoundFilter[];
	value: string | null;
	onChange: (value: string | null) => void;
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const bracketName = (bracketIdx: number) =>
		tournament.ctx.settings.bracketProgression[bracketIdx]?.name ?? "";
	const sections = Object.values(
		R.groupBy(filters, (filter) => filter.bracketIdx),
	);
	const item = (filter: RoundFilter) => (
		<SendouSelectItem key={filter.key} id={filter.key}>
			{filter.isWholeBracket
				? t("tournament:streamQueue.filter.wholeBracket", {
						bracket: bracketName(filter.bracketIdx),
					})
				: filter.name}
		</SendouSelectItem>
	);

	return (
		<SendouSelect
			aria-label={t("tournament:streamQueue.filter.round")}
			className={styles.toolSelect}
			selectedKey={value ?? ALL_ROUNDS_KEY}
			onSelectionChange={(key) =>
				onChange(key === ALL_ROUNDS_KEY || key === null ? null : String(key))
			}
			data-testid="upcoming-round-select"
		>
			<SendouSelectItem id={ALL_ROUNDS_KEY}>
				{t("tournament:streamQueue.filter.allRounds")}
			</SendouSelectItem>
			{sections.length > 1
				? sections.map((sectionFilters) => (
						<SendouSelectItemSection
							key={sectionFilters[0].bracketIdx}
							heading={bracketName(sectionFilters[0].bracketIdx)}
						>
							{sectionFilters.map(item)}
						</SendouSelectItemSection>
					))
				: filters.map(item)}
		</SendouSelect>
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
							<div className={styles.upcomingMeta}>
								<PlayableEta eta={match.eta} />
								<MatchRatings
									match={match}
									className={styles.upcomingRatings}
								/>
							</div>
							<div className={styles.addCell}>
								<AddToQueue match={match} channels={channels} />
							</div>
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
	const { submit, state } = useActionSubmit(streamQueueActionSchema, {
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
					isPending={state !== "idle"}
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
				<TeamName team={teamOne} queuedCount={queuedCounts[0]} />
				{showScore ? (
					<span className={styles.score}>
						{match.score[0]}–{match.score[1]}
					</span>
				) : (
					<span className={styles.versus}>{t("tournament:team.vs")}</span>
				)}
				<TeamName team={teamTwo} queuedCount={queuedCounts[1]} />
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
	team,
	queuedCount = 0,
}: {
	team: StreamQueueMatch["teams"][number];
	queuedCount?: number;
}) {
	const { t } = useTranslation(["tournament"]);

	const teamName = (
		<span
			className={clsx(styles.teamName, {
				[styles.tbd]: !team,
				[styles.estimatedTeam]: team?.isEstimate,
			})}
			title={
				team?.isEstimate
					? t("tournament:streamQueue.estimatedTeam")
					: team?.name
			}
			data-testid={team?.isEstimate ? "estimated-team" : undefined}
		>
			{team?.name ?? t("tournament:match.tbd")}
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

/**
 * Closeness (with the favourite's expected winrate) and seed quality of the match as 5-step meters. An empty cell while
 * a team isn't known, so the meters of a list stay aligned.
 */
function MatchRatings({
	match,
	className,
}: {
	match: StreamQueueMatch;
	className?: string;
}) {
	const { t } = useTranslation(["tournament"]);

	if (!match.ratings) {
		return <div className={clsx(styles.ratings, className)} />;
	}

	const { closeness, seedQuality } = match.ratings;
	const winratePercent = closeness
		? Math.round(closeness.favouriteWinrate * 100)
		: null;
	const closenessLabel = closeness
		? t("tournament:streamQueue.closeness", {
				rating: closeness.rating,
				team: match.teams[closeness.favouriteIdx]?.name,
				winrate: winratePercent,
			})
		: t("tournament:streamQueue.closenessUnknown");
	const seedQualityLabel = t("tournament:streamQueue.seedQuality", {
		rating: seedQuality,
	});

	return (
		<div
			className={clsx(styles.ratings, className)}
			data-testid="match-ratings"
		>
			<span
				className={styles.rating}
				role="img"
				title={closenessLabel}
				aria-label={closenessLabel}
				data-testid="closeness-rating"
			>
				<Scale className={styles.ratingIcon} aria-hidden />
				<RatingMeter rating={closeness?.rating ?? null} />
				<span className={styles.winrate}>
					{winratePercent !== null ? `${winratePercent}%` : "–"}
				</span>
			</span>
			<span
				className={styles.rating}
				role="img"
				title={seedQualityLabel}
				aria-label={seedQualityLabel}
				data-testid="seed-quality-rating"
			>
				<Medal className={styles.ratingIcon} aria-hidden />
				<RatingMeter rating={seedQuality} />
			</span>
		</div>
	);
}

function RatingMeter({ rating }: { rating: MatchRating.Rating | null }) {
	return (
		<span className={styles.meter} data-rating={rating ?? undefined}>
			{[1, 2, 3, 4, 5].map((step) => (
				<span
					key={step}
					className={clsx(styles.pip, {
						[styles.pipFilled]: rating !== null && step <= rating,
					})}
				/>
			))}
		</span>
	);
}

function roundFiltersOf(rounds: StreamQueueUpcomingRound[]): RoundFilter[] {
	const bracketIdxs = R.unique(rounds.map((round) => round.bracketIdx));
	const roundFilters = rounds.map((round) => ({
		key: round.key,
		name: round.name,
		bracketIdx: round.bracketIdx,
		isWholeBracket: false,
	}));

	if (bracketIdxs.length <= 1) return roundFilters;

	return bracketIdxs.flatMap((bracketIdx) => {
		const ofBracket = roundFilters.filter(
			(filter) => filter.bracketIdx === bracketIdx,
		);

		return [
			{
				key: UpcomingMatchesView.roundFilterOfBracket(bracketIdx),
				name: "",
				bracketIdx,
				isWholeBracket: true,
			},
			...ofBracket,
		];
	});
}

/** When the match is expected to become playable, an empty cell when it is already or can't be estimated. */
function PlayableEta({ eta }: { eta: EtaRange | null }) {
	const { t } = useTranslation(["tournament"]);
	const formatStartsIn = useFormatStartsIn();
	const minutes = useStartsInMinutes(eta);

	if (!minutes || minutes.max === 0) {
		return <span className={styles.playableEta} />;
	}

	const text = formatStartsIn(minutes);
	const label = t("tournament:streamQueue.playableIn", { time: text });

	return (
		<span
			className={styles.playableEta}
			title={label}
			aria-label={label}
			role="img"
			data-testid="playable-eta"
		>
			<Clock className={styles.etaIcon} aria-hidden />
			{text}
		</span>
	);
}

function hasScore(match: StreamQueueMatch) {
	return match.score[0] + match.score[1] > 0;
}
