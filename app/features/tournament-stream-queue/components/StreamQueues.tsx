import type { JSX } from "@solidjs/web";
import * as R from "remeda";
import {
	createContext,
	createMemo,
	createSignal,
	createUniqueId,
	For,
	Match,
	Show,
	Switch,
	useContext,
} from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouMenu, SendouMenuItem } from "~/components/elements/Menu";
import { SendouPopover } from "~/components/elements/Popover";
import {
	SendouSelect,
	SendouSelectItem,
	SendouSelectItemSection,
} from "~/components/elements/Select";
import { Input } from "~/components/Input";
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
} from "~/components/icons/lucide";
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
import { useHydrated } from "~/hooks/useHydrated";
import { useKeyedMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import { tournamentMatchPage } from "~/utils/urls";
import * as mutations from "../api/tournament-stream-queue-mutations";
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
import {
	UPCOMING_MATCH_SORTS,
	upcomingMatchesSearchParams,
} from "../tournament-stream-queue-search-params";
import styles from "./StreamQueues.module.css";

const ALL_ROUNDS_KEY = "all";
/** Statuses of a queued match whose teams can play it the moment it goes on stream. */
const READY_FOR_STREAM_STATUSES: StreamQueue.EntryStatus[] = [
	"HELD",
	"PLAYABLE",
	"IN_PROGRESS",
];

type Channel = Pick<StreamQueueBoardChannel, "platform" | "account" | "name">;

type StreamQueueMutations = ReturnType<typeof useStreamQueueMutations>;

const StreamQueueMutationsContext = createContext<StreamQueueMutations>();

/** The channels' stream queues side by side over the ongoing and upcoming matches to add to them. */
export function StreamQueueManager(props: {
	channels: StreamQueueBoardChannel[];
	upcoming: StreamQueueUpcomingRound[];
	/** Timestamp in milliseconds far off matches are counted from, the same on the server and the client. */
	now: number;
	/** Event topics whose events change what is shown, followed live. */
	topics: string[];
}) {
	const streamQueueMutations = useStreamQueueMutations();

	return (
		<StreamQueueMutationsContext value={streamQueueMutations}>
			<div class="stack xl">
				<For each={props.topics}>
					{(topic) => <TopicSubscription topic={topic} />}
				</For>
				<StreamQueues channels={props.channels} />
				<UpcomingMatches
					rounds={props.upcoming}
					channels={props.channels}
					now={props.now}
				/>
			</div>
		</StreamQueueMutationsContext>
	);
}

/**
 * The stream queue mutations, created by the manager as the rows calling them go once their change lands. Each knows
 * the key (an entry, a match) of its call in flight, so only the button of that row shows it pending.
 */
function useStreamQueueMutations() {
	return {
		addToQueue: useStreamQueueMutation(mutations.addToQueue),
		addPairToQueue: useStreamQueueMutation(mutations.addPairToQueue),
		removeFromQueue: useStreamQueueMutation(mutations.removeFromQueue),
		moveInQueue: useStreamQueueMutation(mutations.moveInQueue),
		nextMatch: useStreamQueueMutation(mutations.nextMatch),
		putOnStream: useStreamQueueMutation(mutations.putOnStream),
		release: useStreamQueueMutation(mutations.release),
	};
}

function useStreamQueueMutation<TInput extends { tournamentId: unknown }>(
	mutation: (input: TInput) => Promise<unknown>,
) {
	const tournament = useTournament();
	const run = useKeyedMutation(mutation);

	return {
		call: (key: string, input: Omit<TInput, "tournamentId">) => {
			void run(key, { ...input, tournamentId: tournament().ctx.id } as TInput);
		},
		isPendingFor: run.isPendingFor,
	};
}

function useStreamQueueMutationsContext() {
	const value = useContext(StreamQueueMutationsContext);
	if (!value) {
		throw new Error("Stream queue rows must be rendered in StreamQueueManager");
	}

	return value;
}

function TopicSubscription(props: { topic: string }) {
	useEventsTopic(() => props.topic);

	return null;
}

function StreamQueues(props: { channels: StreamQueueBoardChannel[] }) {
	return (
		<div class={styles.queues}>
			<For each={props.channels} keyed={(channel) => LiveStream.key(channel)}>
				{(channel) => <ChannelQueue channel={channel()} />}
			</For>
		</div>
	);
}

function ChannelQueue(props: { channel: StreamQueueBoardChannel }) {
	const { t } = useTranslation(["tournament"]);
	const streamQueueMutations = useStreamQueueMutationsContext();
	const nextMatchId = () =>
		props.channel.nextBlockedReason ? null : props.channel.nextMatchId;
	const hasStation = () => props.channel.stationName !== null;
	const stationQueueIdx = () =>
		props.channel.queue.findIndex(
			(entry) => entry.id === props.channel.stationEntryId,
		);

	return (
		<section
			class={styles.channel}
			data-testid={`stream-queue-${props.channel.account}`}
		>
			<header class={styles.channelHeader}>
				<StreamPlatformIcon
					platform={props.channel.platform}
					class={styles.platformIcon}
				/>
				<h2 class={styles.channelName}>{props.channel.name}</h2>
				{hasStation() ? null : nextMatchId() === null ? (
					<SendouPopover
						trigger={
							<SendouButton
								size="small"
								icon={<SkipForward />}
								testId={`next-match-${props.channel.account}-button`}
							>
								{t("tournament:streamQueue.next")}
							</SendouButton>
						}
					>
						<p
							class={styles.nextBlockedInfo}
							data-testid="next-match-blocked-info"
						>
							{t(
								`tournament:streamQueue.nextBlocked.${props.channel.nextBlockedReason ?? "EMPTY"}`,
							)}
						</p>
					</SendouPopover>
				) : (
					<SendouButton
						size="small"
						icon={<SkipForward />}
						isPending={streamQueueMutations.nextMatch.isPendingFor(
							LiveStream.key(props.channel),
						)}
						onClick={() =>
							streamQueueMutations.nextMatch.call(
								LiveStream.key(props.channel),
								{
									channel: channelFieldsOf(props.channel),
									matchId: nextMatchId()!,
								},
							)
						}
						testId={`next-match-${props.channel.account}-button`}
					>
						{t("tournament:streamQueue.next")}
					</SendouButton>
				)}
			</header>
			{props.channel.stationName ? (
				<p class={styles.note} data-testid="stream-station-note">
					{t("tournament:streamQueue.playedOn", {
						station: props.channel.stationName,
					})}
				</p>
			) : null}
			<ol class={styles.list}>
				<li class={styles.onStreamRow}>
					<div class={styles.onStreamLabel}>
						{t("tournament:streamQueue.onStream")}
					</div>
					<Show
						when={props.channel.onStream}
						fallback={
							<p class={[styles.note, "italic"]}>
								{t("tournament:streamQueue.nothingOnStream")}
							</p>
						}
					>
						{(onStream) => (
							<div class={styles.row} data-testid="on-stream-entry">
								<EntrySummary entry={onStream()} showRatings={false} />
								{onStream().id === props.channel.stationEntryId ? null : (
									<OnStreamEntryActions entryId={onStream().id} />
								)}
							</div>
						)}
					</Show>
				</li>
				<For each={props.channel.queue} keyed={(entry) => entry.id}>
					{(entry, idx) => (
						<li class={styles.row} data-testid="stream-queue-entry">
							<span class={styles.position}>{idx() + 1}</span>
							<EntrySummary entry={entry()} />
							<QueuedEntryActions
								entry={entry()}
								canMoveUp={
									idx() > 0 &&
									idx() !== stationQueueIdx() &&
									idx() - 1 !== stationQueueIdx()
								}
								canMoveDown={
									idx() < props.channel.queue.length - 1 &&
									idx() !== stationQueueIdx() &&
									idx() + 1 !== stationQueueIdx()
								}
								canPutOnStream={!hasStation()}
								canRemove={idx() !== stationQueueIdx()}
							/>
						</li>
					)}
				</For>
			</ol>
			{props.channel.queue.length === 0 ? (
				<p class={styles.note}>{t("tournament:streamQueue.emptyQueue")}</p>
			) : null}
		</section>
	);
}

/** Takes the match off stream without putting another one on, e.g. after the last match of the day. */
function OnStreamEntryActions(props: { entryId: number }) {
	const { t } = useTranslation(["tournament"]);
	const streamQueueMutations = useStreamQueueMutationsContext();

	return (
		<div class={styles.rowActions}>
			<SendouMenu
				opensLeft
				trigger={
					<SendouButton
						size="miniscule"
						variant="minimal"
						shape="square"
						icon={<MoreHorizontal />}
						class={styles.rowActionButton}
						isPending={streamQueueMutations.removeFromQueue.isPendingFor(
							String(props.entryId),
						)}
						aria-label={t("tournament:streamQueue.moreActions")}
						testId="on-stream-actions-button"
					/>
				}
			>
				<SendouMenuItem
					icon={<CircleStop />}
					isDestructive
					onAction={() =>
						streamQueueMutations.removeFromQueue.call(String(props.entryId), {
							entryId: props.entryId,
						})
					}
					data-testid="take-off-stream-button"
				>
					{t("tournament:streamQueue.takeOffStream")}
				</SendouMenuItem>
			</SendouMenu>
		</div>
	);
}

function QueuedEntryActions(props: {
	entry: StreamQueueBoardEntry;
	canMoveUp: boolean;
	canMoveDown: boolean;
	/** Not on a channel with a stream station, where the match the station plays goes on stream by itself. */
	canPutOnStream: boolean;
	/** Not the match a stream station is playing, which leaves the station on the stations board. */
	canRemove: boolean;
}) {
	const { t } = useTranslation(["tournament"]);
	const streamQueueMutations = useStreamQueueMutationsContext();
	const entryKey = () => String(props.entry.id);
	const moveKey = (direction: "UP" | "DOWN") =>
		`${props.entry.id}-${direction}`;
	const move = (direction: "UP" | "DOWN") =>
		streamQueueMutations.moveInQueue.call(moveKey(direction), {
			entryId: props.entry.id,
			direction,
		});
	const showPutOnStream = () =>
		props.canPutOnStream &&
		typeof props.entry.match?.id === "number" &&
		props.entry.status !== "FLAGGED" &&
		props.entry.status !== "WAITING_FOR_TEAMS";

	return (
		<div class={styles.rowActions}>
			<SendouButton
				size="miniscule"
				variant="minimal"
				shape="square"
				icon={<ArrowUp />}
				class={styles.rowActionButton}
				isDisabled={!props.canMoveUp}
				isPending={streamQueueMutations.moveInQueue.isPendingFor(moveKey("UP"))}
				onClick={() => move("UP")}
				aria-label={t("tournament:streamQueue.moveUp")}
				testId="move-up-button"
			/>
			<SendouButton
				size="miniscule"
				variant="minimal"
				shape="square"
				icon={<ArrowDown />}
				class={styles.rowActionButton}
				isDisabled={!props.canMoveDown}
				isPending={streamQueueMutations.moveInQueue.isPendingFor(
					moveKey("DOWN"),
				)}
				onClick={() => move("DOWN")}
				aria-label={t("tournament:streamQueue.moveDown")}
				testId="move-down-button"
			/>
			{showPutOnStream() || props.canRemove ? (
				<SendouMenu
					opensLeft
					trigger={
						<SendouButton
							size="miniscule"
							variant="minimal"
							shape="square"
							icon={<MoreHorizontal />}
							class={styles.rowActionButton}
							isPending={
								streamQueueMutations.putOnStream.isPendingFor(entryKey()) ||
								streamQueueMutations.removeFromQueue.isPendingFor(entryKey())
							}
							aria-label={t("tournament:streamQueue.moreActions")}
							testId="entry-actions-button"
						/>
					}
				>
					{showPutOnStream() ? (
						<SendouMenuItem
							icon={<CirclePlay />}
							onAction={() =>
								streamQueueMutations.putOnStream.call(entryKey(), {
									entryId: props.entry.id,
								})
							}
							data-testid="put-on-stream-button"
						>
							{t("tournament:streamQueue.putOnStream")}
						</SendouMenuItem>
					) : null}
					{props.canRemove ? (
						<SendouMenuItem
							icon={<Trash2 />}
							isDestructive
							onAction={() =>
								streamQueueMutations.removeFromQueue.call(entryKey(), {
									entryId: props.entry.id,
								})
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

function EntrySummary(props: {
	entry: StreamQueueBoardEntry;
	showRatings?: boolean;
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const isHeld = () =>
		props.entry.isHeld &&
		(props.entry.status === "HELD" ||
			props.entry.status === "WAITING_FOR_TEAMS");
	const hasStatusText = () =>
		props.entry.status === "FINISHED" ||
		props.entry.status === "FLAGGED" ||
		props.entry.status === "NOT_STARTED";

	return (
		<div class={styles.summary}>
			<Show
				when={props.entry.match}
				fallback={
					<span class={styles.matchGone}>
						{t("tournament:streamQueue.matchGone")}
					</span>
				}
			>
				{(match) => (
					<MatchLink
						match={match()}
						showScore={
							props.entry.status === "IN_PROGRESS" ||
							props.entry.status === "FINISHED"
						}
					/>
				)}
			</Show>
			<Show
				when={
					(props.showRatings ?? true) &&
					props.entry.match?.ratings &&
					props.entry.status !== "FLAGGED"
						? props.entry.match
						: null
				}
			>
				{(match) => (
					<MatchRatings match={match()} class={styles.entryRatings} />
				)}
			</Show>
			{isHeld() || hasStatusText() || props.entry.streamEta ? (
				<div class={styles.statusLine}>
					{isHeld() ? <HeldBadge entryId={props.entry.id} /> : null}
					<Show when={props.entry.streamEta}>
						{(streamEta) => (
							<StreamEta
								streamEta={streamEta()}
								isReady={READY_FOR_STREAM_STATUSES.includes(props.entry.status)}
							/>
						)}
					</Show>
					{props.entry.status === "FINISHED" ? (
						<span class={styles.status} data-testid="stream-queue-entry-status">
							{t("tournament:streamQueue.status.FINISHED")}
						</span>
					) : null}
					{props.entry.status === "FLAGGED" ? (
						<StatusBadge
							icon={<CircleAlert />}
							label={t("tournament:streamQueue.status.FLAGGED")}
							info={t("tournament:streamQueue.status.flaggedInfo")}
							isFlagged
						/>
					) : null}
					{props.entry.status === "NOT_STARTED" ? (
						<StatusBadge
							icon={<Info />}
							label={t("tournament:streamQueue.status.NOT_STARTED")}
							info={
								tournament().isLan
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
function StatusBadge(props: {
	icon: JSX.Element;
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
					icon={props.icon}
					class={
						props.isFlagged
							? `${styles.statusButton} ${styles.statusFlagged}`
							: styles.statusButton
					}
					testId="stream-queue-entry-status"
				>
					{props.label}
				</SendouButton>
			}
		>
			<p class={styles.statusInfo} data-testid="stream-queue-entry-info">
				{props.info}
			</p>
		</SendouPopover>
	);
}

/**
 * When the entry is expected to go on stream, and how long its teams wait for the stream (or the stream for them) when
 * that's a while. Before hydration an empty line of the same height, so the rows don't grow once the time is known.
 */
function StreamEta(props: {
	streamEta: NonNullable<StreamQueueBoardEntry["streamEta"]>;
	/** Whether the match's teams can play it now. One that can't isn't said to be ready however old the estimate. */
	isReady: boolean;
}) {
	const { t } = useTranslation(["tournament"]);
	const isHydrated = useHydrated();
	const formatStartsIn = useFormatStartsIn();
	const minutes = useStartsInMinutes(() => props.streamEta.onStream);

	return (
		<Switch>
			<Match when={!isHydrated()}>
				<span class={styles.streamEta}>{"​"}</span>
			</Match>
			<Match when={minutes()}>
				{(shownMinutes) => (
					<span class={styles.streamEta} data-testid="stream-eta">
						<Tv class={styles.etaIcon} aria-hidden="true" />
						{shownMinutes().max === 0 && props.isReady
							? t("tournament:streamQueue.onStreamNow")
							: t("tournament:streamQueue.onStreamIn", {
									time: formatStartsIn(
										shownMinutes().max === 0
											? { min: SHOWN_MINUTES_STEP, max: SHOWN_MINUTES_STEP }
											: shownMinutes(),
									),
								})}
						<Show when={props.streamEta.gap}>
							{(gap) => (
								<span class={styles.gap} data-testid="stream-eta-gap">
									{t(`tournament:streamQueue.gap.${gap().kind}`, {
										minutes: gap().minutes,
									})}
								</span>
							)}
						</Show>
					</span>
				)}
			</Match>
		</Switch>
	);
}

/** Says why the match can't be started yet and lets its teams play it anyway. */
function HeldBadge(props: { entryId: number }) {
	const { t } = useTranslation(["tournament"]);
	const streamQueueMutations = useStreamQueueMutationsContext();

	return (
		<SendouPopover
			trigger={
				<SendouButton
					size="miniscule"
					variant="minimal"
					icon={<Lock />}
					class={styles.heldButton}
					testId="held-button"
				>
					{t("tournament:streamQueue.status.HELD")}
				</SendouButton>
			}
		>
			<div class={styles.heldPopover}>
				<p>{t("tournament:streamQueue.heldInfo")}</p>
				<SendouButton
					size="small"
					icon={<LockOpen />}
					isPending={streamQueueMutations.release.isPendingFor(
						String(props.entryId),
					)}
					onClick={() =>
						streamQueueMutations.release.call(String(props.entryId), {
							entryId: props.entryId,
						})
					}
					testId="release-button"
				>
					{t("tournament:streamQueue.letThemPlay")}
				</SendouButton>
			</div>
		</SendouPopover>
	);
}

/**
 * The ongoing and upcoming matches in no stream queue by round, each with a button to queue it. A round a match was
 * already picked from starts collapsed, and collapses again whenever another match of it is picked.
 */
function UpcomingMatches(props: {
	rounds: StreamQueueUpcomingRound[];
	channels: Channel[];
	/** Timestamp in milliseconds far off matches are counted from, the same on the server and the client. */
	now: number;
}) {
	const { t } = useTranslation(["tournament"]);
	const [params, setParams] = useSearchParamsTyped(upcomingMatchesSearchParams);
	const [toggledByRoundKey, setToggledByRoundKey] = createSignal<
		Record<string, { isOpen: boolean; pickedMatchCount: number }>
	>({});
	const roundFilters = createMemo(() => roundFiltersOf(props.rounds));
	// a round filter left over from a round that has no matches anymore shows every round
	const roundFilter = () =>
		roundFilters().some((filter) => filter.key === params().round)
			? params().round
			: null;
	const arranged = createMemo(() => {
		const filters = { ...params(), round: roundFilter(), now: props.now };
		const { rounds: shownRounds, farOffCount } = UpcomingMatchesView.arrange(
			props.rounds,
			{ ...filters, showAll: params().all },
		);
		const shownFarOffCount = params().all
			? UpcomingMatchesView.arrange(props.rounds, {
					...filters,
					showAll: false,
				}).farOffCount
			: 0;

		return { shownRounds, farOffCount, shownFarOffCount };
	});
	const isSearching = () => params().team.trim() !== "";
	const matchCount = () =>
		R.sumBy(arranged().shownRounds, (round) => round.matches.length);

	const isRoundOpen = (round: StreamQueueUpcomingRound) => {
		const toggled = toggledByRoundKey()[round.key];
		// a toggle only lasts until another match of the round is picked
		return toggled && toggled.pickedMatchCount === round.pickedMatchCount
			? toggled.isOpen
			: round.pickedMatchCount === 0 ||
					isSearching() ||
					roundFilter() === round.key;
	};

	return (
		<section class={styles.upcoming}>
			<h2 class={styles.heading}>
				{t("tournament:streamQueue.upcoming")}
				<span class={styles.count}>{matchCount()}</span>
			</h2>
			{props.rounds.length > 0 ? (
				<div class={styles.upcomingTools}>
					<Input
						type="search"
						class={styles.teamSearch}
						value={params().team}
						onChange={(e) => setParams({ team: e.currentTarget.value })}
						placeholder={t("tournament:streamQueue.searchTeams")}
						aria-label={t("tournament:streamQueue.searchTeams")}
						icon={<Search aria-hidden="true" />}
						testId="upcoming-team-search"
					/>
					<RoundFilterSelect
						filters={roundFilters()}
						value={roundFilter()}
						onChange={(round) => setParams({ round })}
					/>
					<SendouSelect
						aria-label={t("tournament:streamQueue.sort.label")}
						class={styles.toolSelect}
						selectedKey={params().sort}
						onSelectionChange={(sort) => {
							const picked = UPCOMING_MATCH_SORTS.find((key) => key === sort);
							if (picked) setParams({ sort: picked });
						}}
						data-testid="upcoming-sort-select"
					>
						{UPCOMING_MATCH_SORTS.map((sort) => (
							<SendouSelectItem id={sort}>
								{t(`tournament:streamQueue.sort.${sort}`)}
							</SendouSelectItem>
						))}
					</SendouSelect>
				</div>
			) : null}
			<Switch>
				<Match when={props.rounds.length === 0}>
					<p class={styles.note}>{t("tournament:streamQueue.noUpcoming")}</p>
				</Match>
				<Match when={arranged().shownRounds.length === 0}>
					<p class={styles.note}>
						{arranged().farOffCount > 0
							? t("tournament:streamQueue.allFarOff", {
									minutes: UpcomingMatchesView.FAR_OFF_MINUTES,
								})
							: t("tournament:streamQueue.noFilteredUpcoming")}
					</p>
				</Match>
				<Match when={true}>
					<For each={arranged().shownRounds} keyed={(round) => round.key}>
						{(round) => (
							<UpcomingRound
								round={round()}
								channels={props.channels}
								isOpen={isRoundOpen(round())}
								onToggle={() => {
									const isOpen = isRoundOpen(round());
									const { key, pickedMatchCount } = round();
									setToggledByRoundKey((current) => ({
										...current,
										[key]: { isOpen: !isOpen, pickedMatchCount },
									}));
								}}
							/>
						)}
					</For>
				</Match>
			</Switch>
			{arranged().farOffCount > 0 || arranged().shownFarOffCount > 0 ? (
				<SendouButton
					variant="minimal"
					size="small"
					class={styles.showAllButton}
					onClick={() => setParams({ all: !params().all })}
					testId="upcoming-show-all-button"
				>
					{params().all
						? t("tournament:streamQueue.hideFarOff")
						: t("tournament:streamQueue.showFarOff", {
								count: arranged().farOffCount,
							})}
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
function RoundFilterSelect(props: {
	filters: RoundFilter[];
	value: string | null;
	onChange: (value: string | null) => void;
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const bracketName = (bracketIdx: number) =>
		tournament().ctx.settings.bracketProgression[bracketIdx]?.name ?? "";
	const sections = () =>
		Object.values(R.groupBy(props.filters, (filter) => filter.bracketIdx));
	const items = (filters: RoundFilter[]) => (
		<For each={filters} keyed={(filter) => filter.key}>
			{(filter) => (
				<SendouSelectItem id={filter().key}>
					{filter().isWholeBracket
						? t("tournament:streamQueue.filter.wholeBracket", {
								bracket: bracketName(filter().bracketIdx),
							})
						: filter().name}
				</SendouSelectItem>
			)}
		</For>
	);

	return (
		<SendouSelect
			aria-label={t("tournament:streamQueue.filter.round")}
			class={styles.toolSelect}
			selectedKey={props.value ?? ALL_ROUNDS_KEY}
			onSelectionChange={(key) =>
				props.onChange(
					key === ALL_ROUNDS_KEY || key === null ? null : String(key),
				)
			}
			data-testid="upcoming-round-select"
		>
			<SendouSelectItem id={ALL_ROUNDS_KEY}>
				{t("tournament:streamQueue.filter.allRounds")}
			</SendouSelectItem>
			<Show when={sections().length > 1} fallback={items(props.filters)}>
				<For
					each={sections()}
					keyed={(sectionFilters) => sectionFilters[0].bracketIdx}
				>
					{(sectionFilters) => (
						<SendouSelectItemSection
							heading={bracketName(sectionFilters()[0].bracketIdx)}
						>
							{items(sectionFilters())}
						</SendouSelectItemSection>
					)}
				</For>
			</Show>
		</SendouSelect>
	);
}

function UpcomingRound(props: {
	round: StreamQueueUpcomingRound;
	channels: Channel[];
	isOpen: boolean;
	onToggle: () => void;
}) {
	const { t } = useTranslation(["tournament"]);
	const listId = createUniqueId();

	return (
		<div class={styles.round} data-testid="upcoming-round">
			<button
				type="button"
				class={styles.roundHeader}
				aria-expanded={props.isOpen ? "true" : "false"}
				aria-controls={listId}
				onClick={() => props.onToggle()}
			>
				<ChevronRight
					class={
						props.isOpen
							? `${styles.roundChevron} ${styles.roundChevronOpen}`
							: styles.roundChevron
					}
					aria-hidden="true"
				/>
				<span class={styles.roundTitle}>{props.round.name}</span>
				<span class={styles.count}>{props.round.matches.length}</span>
				{props.round.pickedMatchCount > 0 ? (
					<span class={styles.roundPicked} data-testid="upcoming-round-picked">
						<Tv aria-hidden="true" />
						{t("tournament:streamQueue.roundPicked", {
							count: props.round.pickedMatchCount,
						})}
					</span>
				) : null}
			</button>
			{props.isOpen ? (
				<ol id={listId} class={styles.upcomingList}>
					<For
						each={props.round.matches}
						keyed={(match) =>
							match.pair ? StreamQueue.pairKey(match.pair) : match.id
						}
					>
						{(match) => (
							<li class={styles.upcomingRow} data-testid="upcoming-match">
								<MatchLink
									match={match()}
									showScore={hasScore(match())}
									queuedCounts={match().queuedCounts}
								/>
								<div class={styles.upcomingMeta}>
									<PlayableEta eta={match().eta} />
									<MatchRatings
										match={match()}
										class={styles.upcomingRatings}
									/>
								</div>
								<div class={styles.addCell}>
									<AddToQueue match={match()} channels={props.channels} />
								</div>
							</li>
						)}
					</For>
				</ol>
			) : null}
		</div>
	);
}

function AddToQueue(props: {
	match: StreamQueueUpcomingMatch;
	channels: Channel[];
}) {
	const { t } = useTranslation(["tournament"]);
	const streamQueueMutations = useStreamQueueMutationsContext();

	return (
		<Show
			when={props.channels.length === 1 ? props.channels[0] : null}
			fallback={
				<AddToQueueMenu match={props.match} channels={props.channels} />
			}
		>
			{(channel) => (
				<Show
					when={props.match.pair}
					fallback={
						<SendouButton
							size="miniscule"
							variant="minimal"
							icon={<Plus />}
							isPending={streamQueueMutations.addToQueue.isPendingFor(
								upcomingMatchKey(props.match),
							)}
							onClick={() =>
								streamQueueMutations.addToQueue.call(
									upcomingMatchKey(props.match),
									{
										matchId: props.match.id!,
										channel: channelFieldsOf(channel()),
									},
								)
							}
							testId={`add-to-queue-${channel().account}-button`}
						>
							{t("tournament:streamQueue.add")}
						</SendouButton>
					}
				>
					{(pair) => (
						<SendouButton
							size="miniscule"
							variant="minimal"
							icon={<Plus />}
							isPending={streamQueueMutations.addPairToQueue.isPendingFor(
								upcomingMatchKey(props.match),
							)}
							onClick={() =>
								streamQueueMutations.addPairToQueue.call(
									upcomingMatchKey(props.match),
									{ ...pair(), channel: channelFieldsOf(channel()) },
								)
							}
							testId={`add-to-queue-${channel().account}-button`}
						>
							{t("tournament:streamQueue.add")}
						</SendouButton>
					)}
				</Show>
			)}
		</Show>
	);
}

/** With several channels the one the match is queued on is picked from a menu. */
function AddToQueueMenu(props: {
	match: StreamQueueUpcomingMatch;
	channels: Channel[];
}) {
	const { t } = useTranslation(["tournament"]);
	const streamQueueMutations = useStreamQueueMutationsContext();
	const matchKey = () => upcomingMatchKey(props.match);

	const add = (channel: Channel) => {
		if (props.match.pair) {
			streamQueueMutations.addPairToQueue.call(matchKey(), {
				...props.match.pair,
				channel: channelFieldsOf(channel),
			});
		} else if (props.match.id !== null) {
			streamQueueMutations.addToQueue.call(matchKey(), {
				matchId: props.match.id,
				channel: channelFieldsOf(channel),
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
					isPending={
						streamQueueMutations.addToQueue.isPendingFor(matchKey()) ||
						streamQueueMutations.addPairToQueue.isPendingFor(matchKey())
					}
					testId="add-to-queue-button"
				>
					{t("tournament:streamQueue.add")}
				</SendouButton>
			}
		>
			<For each={props.channels} keyed={(channel) => LiveStream.key(channel)}>
				{(channel) => (
					<SendouMenuItem
						icon={<StreamPlatformIcon platform={channel().platform} />}
						onAction={() => add(channel())}
						data-testid={`add-to-queue-${channel().account}-button`}
					>
						{channel().name}
					</SendouMenuItem>
				)}
			</For>
		</SendouMenu>
	);
}

/**
 * "Team A vs Team B" over the round, the whole of it linking to the match page once the match exists. `queuedCounts`
 * badges each team with how many of its matches wait in the stream queues.
 */
function MatchLink(props: {
	match: StreamQueueMatch;
	showScore: boolean;
	queuedCounts?: [number, number];
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const queuedCounts = () => props.queuedCounts ?? [0, 0];

	const content = () => (
		<>
			<span class={styles.teams}>
				<TeamName team={props.match.teams[0]} queuedCount={queuedCounts()[0]} />
				{props.showScore ? (
					<span class={styles.score}>
						{props.match.score[0]}–{props.match.score[1]}
					</span>
				) : (
					<span class={styles.versus}>{t("tournament:team.vs")}</span>
				)}
				<TeamName team={props.match.teams[1]} queuedCount={queuedCounts()[1]} />
			</span>
			<span class={styles.roundName}>{props.match.name}</span>
		</>
	);

	return (
		<Show
			when={props.match.id !== null ? props.match.id : null}
			fallback={<span class={styles.matchLink}>{content()}</span>}
		>
			{(matchId) => (
				<a
					href={tournamentMatchPage({
						tournamentId: tournament().ctx.id,
						matchId: matchId(),
					})}
					class={styles.matchLink}
				>
					{content()}
				</a>
			)}
		</Show>
	);
}

function TeamName(props: {
	team: StreamQueueMatch["teams"][number];
	queuedCount?: number;
}) {
	const { t } = useTranslation(["tournament"]);

	const teamName = () => (
		<span
			class={[
				styles.teamName,
				{
					[styles.tbd]: !props.team,
					[styles.estimatedTeam]: props.team?.isEstimate,
				},
			]}
			title={
				props.team?.isEstimate
					? t("tournament:streamQueue.estimatedTeam")
					: props.team?.name
			}
			data-testid={props.team?.isEstimate ? "estimated-team" : undefined}
		>
			{props.team?.name ?? t("tournament:match.tbd")}
		</span>
	);

	const label = () =>
		t("tournament:streamQueue.queuedCount", {
			count: props.queuedCount ?? 0,
		});

	return (
		<Show when={(props.queuedCount ?? 0) !== 0} fallback={teamName()}>
			<span class={styles.teamWithCount}>
				{teamName()}
				<span
					class={styles.queuedCount}
					role="img"
					title={label()}
					aria-label={label()}
					data-testid="team-queued-count"
				>
					<Tv aria-hidden="true" />
					<span class={styles.queuedCountNumber}>{props.queuedCount}</span>
				</span>
			</span>
		</Show>
	);
}

/**
 * Closeness (with the favourite's expected winrate) and seed quality of the match as 5-step meters. An empty cell while
 * a team isn't known, so the meters of a list stay aligned.
 */
function MatchRatings(props: { match: StreamQueueMatch; class?: string }) {
	const { t } = useTranslation(["tournament"]);

	return (
		<Show
			when={props.match.ratings}
			fallback={<div class={[styles.ratings, props.class]} />}
		>
			{(ratings) => {
				const closeness = () => ratings().closeness;
				const winratePercent = () => {
					const value = closeness();
					return value ? Math.round(value.favouriteWinrate * 100) : null;
				};
				const closenessLabel = () => {
					const value = closeness();
					return value
						? t("tournament:streamQueue.closeness", {
								rating: value.rating,
								team: props.match.teams[value.favouriteIdx]?.name,
								winrate: winratePercent(),
							})
						: t("tournament:streamQueue.closenessUnknown");
				};
				const seedQualityLabel = () =>
					t("tournament:streamQueue.seedQuality", {
						rating: ratings().seedQuality,
					});

				return (
					<div
						class={[styles.ratings, props.class]}
						data-testid="match-ratings"
					>
						<span
							class={styles.rating}
							role="img"
							title={closenessLabel()}
							aria-label={closenessLabel()}
							data-testid="closeness-rating"
						>
							<Scale class={styles.ratingIcon} aria-hidden="true" />
							<RatingMeter rating={closeness()?.rating ?? null} />
							<span class={styles.winrate}>
								{winratePercent() !== null ? `${winratePercent()}%` : "–"}
							</span>
						</span>
						<span
							class={styles.rating}
							role="img"
							title={seedQualityLabel()}
							aria-label={seedQualityLabel()}
							data-testid="seed-quality-rating"
						>
							<Medal class={styles.ratingIcon} aria-hidden="true" />
							<RatingMeter rating={ratings().seedQuality} />
						</span>
					</div>
				);
			}}
		</Show>
	);
}

function RatingMeter(props: { rating: MatchRating.Rating | null }) {
	return (
		<span class={styles.meter} data-rating={props.rating ?? undefined}>
			{[1, 2, 3, 4, 5].map((step) => (
				<span
					class={[
						styles.pip,
						{
							[styles.pipFilled]: props.rating !== null && step <= props.rating,
						},
					]}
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
function PlayableEta(props: { eta: EtaRange | null }) {
	const { t } = useTranslation(["tournament"]);
	const formatStartsIn = useFormatStartsIn();
	const minutes = useStartsInMinutes(() => props.eta);

	return (
		<Show
			when={minutes() && minutes()!.max !== 0 ? minutes() : null}
			fallback={<span class={styles.playableEta} />}
		>
			{(shownMinutes) => {
				const text = () => formatStartsIn(shownMinutes());
				const label = () =>
					t("tournament:streamQueue.playableIn", { time: text() });

				return (
					<span
						class={styles.playableEta}
						title={label()}
						aria-label={label()}
						role="img"
						data-testid="playable-eta"
					>
						<Clock class={styles.etaIcon} aria-hidden="true" />
						{text()}
					</span>
				);
			}}
		</Show>
	);
}

function hasScore(match: StreamQueueMatch) {
	return match.score[0] + match.score[1] > 0;
}

function upcomingMatchKey(match: StreamQueueUpcomingMatch) {
	return match.pair ? JSON.stringify(match.pair) : String(match.id);
}

function channelFieldsOf(channel: Channel) {
	return { platform: channel.platform, account: channel.account };
}
