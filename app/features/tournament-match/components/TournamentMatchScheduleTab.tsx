import { createMemo, For, Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { SendouButton } from "~/components/elements/Button";
import { SendouTabPanel } from "~/components/elements/Tabs";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Check, Lock, X } from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { TAB_KEYS } from "~/components/match-page/MatchTabs";
import { matchPageSearchParams } from "~/components/match-page/match-page-search-params";
import { useUser } from "~/features/auth/core/user";
import type {
	PlayableWindowTier,
	WindowSchedule,
} from "~/features/availability/availability-types";
import {
	PlayableWindowsSummary,
	TierDot,
} from "~/features/availability/components/PlayableWindowsSummary";
import {
	AvailabilityMemberRow,
	AvailabilityMemberRows,
	type AvailabilityPanelUser,
	AvailabilitySummary,
	availabilityRowStatus,
} from "~/features/availability/components/RegistrationAvailabilityPanel";
import * as Availability from "~/features/availability/core/Availability";
import { useTournament } from "~/features/tournament/tournament-context";
import { SendouForm } from "~/form/SendouForm";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParam } from "~/modules/search-params/hooks";
import { databaseTimestampToInstant, nextFullHour } from "~/utils/dates";
import * as mutations from "../api/tournament-match-mutations";
import * as LeagueScheduling from "../core/LeagueScheduling";
import {
	type MatchPageTeam,
	type TournamentMatchData,
	useMatch,
} from "../match-page-context";
import { proposeLeagueTimesSchema } from "../tournament-match-schemas";
import styles from "./TournamentMatchScheduleTab.module.css";

const CANDIDATE_TIME_FORMAT: Intl.DateTimeFormatOptions = {
	weekday: "short",
	month: "short",
	day: "numeric",
	hour: "numeric",
	minute: "2-digit",
};

type Schedule = TournamentMatchData["schedule"];
type Proposal = Schedule["proposals"][number];

/**
 * Where the two teams agree on when the set is played: each side's candidate times, of which only
 * the other side's can be picked, and how the candidates fit the viewer's own roster.
 */
export function TournamentMatchScheduleTab(props: {
	data: TournamentMatchData;
}) {
	const match = useMatch();

	const bothTeams = (): [MatchPageTeam, MatchPageTeam] | null => {
		const [teamOne, teamTwo] = match.teams();

		return teamOne && teamTwo ? [teamOne, teamTwo] : null;
	};

	return (
		<Show when={bothTeams()}>
			{(teams) => <ScheduleBoard data={props.data} teams={teams()} />}
		</Show>
	);
}

function ScheduleBoard(props: {
	data: TournamentMatchData;
	teams: [MatchPageTeam, MatchPageTeam];
}) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	const user = useUser();
	const match = useMatch();

	const schedule = () => props.data.schedule;
	const ownTeamId = () => match.ownTeamId();

	const isOrganizer = () => tournament().isOrganizer(user());
	const isScheduled = () =>
		schedule().phase === "SCHEDULED" || schedule().phase === "SCHEDULED_LOCKED";
	const boardClosed = () => schedule().scheduleSetByOrganizer;

	const playableWindows = createMemo(
		() => {
			const availability = schedule().availability;

			return availability
				? Availability.playableWindows({
						members: availability.members,
						minPlayers: availability.minPlayers,
					})
				: null;
		},
		{ lazy: true },
	);
	const candidateTier = (proposedAt: number): PlayableWindowTier | null => {
		const windows = playableWindows();
		if (!windows) return null;

		const set = LeagueScheduling.busyBlock(proposedAt);
		const covering = windows.filter(
			(window) =>
				window.startsAt <= set.startsAt && window.endsAt >= set.endsAt,
		);
		if (covering.some((window) => window.tier === "FULL")) return "FULL";
		if (covering.length > 0) return "ONE_SHORT";
		return null;
	};

	// the viewer's own team first, so their candidates are the left column
	const orderedTeams = (): [MatchPageTeam, MatchPageTeam] => {
		const [teamOne, teamTwo] = props.teams;

		return ownTeamId() === teamTwo.id ? [teamTwo, teamOne] : [teamOne, teamTwo];
	};

	const ownProposedAts = () =>
		schedule()
			.proposals.filter(
				(proposal) =>
					proposal.tournamentTeamId === ownTeamId() &&
					LeagueScheduling.isAcceptableProposal({
						proposedAt: proposal.proposedAt,
						now: schedule().now,
					}),
			)
			.map((proposal) => proposal.proposedAt);

	return (
		<SendouTabPanel id={TAB_KEYS.SCHEDULE}>
			<div class={styles.root} data-testid="schedule-tab">
				<Show when={isScheduled() ? schedule().scheduledAt : null}>
					{(scheduledAt) => (
						<div class={styles.agreedTime} data-testid="agreed-time">
							<Check size={18} class={styles.agreedTimeIcon} />
							<span>{t("tournament:match.schedule.agreedTime")}</span>
							<LocaleTime
								date={scheduledAt()}
								options={CANDIDATE_TIME_FORMAT}
								class={styles.agreedTimeValue}
								inline
							/>
							{boardClosed() ? (
								<span class={styles.setByOrganizer}>
									<Lock size={12} />{" "}
									{t("tournament:match.schedule.setByOrganizer")}
								</span>
							) : null}
						</div>
					)}
				</Show>
				{boardClosed() ? (
					<Alert variation="INFO" tiny>
						{t("tournament:match.schedule.boardClosed")}
					</Alert>
				) : (
					<>
						{isScheduled() ? (
							<div class="text-xs text-lighter">
								{t("tournament:match.schedule.rescheduleInfo")}
							</div>
						) : null}
						<div class={styles.board}>
							<For each={orderedTeams()} keyed={(team) => team.id}>
								{(team) => (
									<CandidateColumn
										team={team()}
										proposals={schedule().proposals.filter(
											(proposal) => proposal.tournamentTeamId === team().id,
										)}
										isOwn={team().id === ownTeamId()}
										canPick={
											(ownTeamId() !== null && team().id !== ownTeamId()) ||
											(isOrganizer() && ownTeamId() === null)
										}
										canReject={
											isScheduled() &&
											ownTeamId() !== null &&
											team().id !== ownTeamId()
										}
										now={schedule().now}
										candidateTier={candidateTier}
									/>
								)}
							</For>
						</div>
						{/* remount when the board changes so the form keeps mirroring what the team has up */}
						{ownTeamId() !== null ? (
							<Show when={`proposals:${ownProposedAts().join(",")}`} keyed>
								{(_proposalsKey) => (
									<ProposeTimesForm
										isReschedule={isScheduled()}
										isPlayableAt={schedule().isPlayableAt}
										ownProposedAts={ownProposedAts()}
									/>
								)}
							</Show>
						) : null}
					</>
				)}
				<Show when={ownTeamId() !== null ? schedule().availability : null}>
					{(availability) => (
						<OwnTeamAvailability
							availability={availability()}
							team={orderedTeams()[0]}
							windows={playableWindows() ?? []}
						/>
					)}
				</Show>
			</div>
		</SendouTabPanel>
	);
}

function CandidateColumn(props: {
	team: MatchPageTeam;
	proposals: Array<Proposal>;
	isOwn: boolean;
	canPick: boolean;
	canReject: boolean;
	now: number;
	candidateTier: (proposedAt: number) => PlayableWindowTier | null;
}) {
	const { t } = useTranslation(["tournament"]);
	const match = useMatch();
	const [, setTab] = useSearchParam(matchPageSearchParams, "tab");
	// the tab is the default one only while the set has no time, so acting pins it in the URL
	const stayOnTab = () => setTab(TAB_KEYS.SCHEDULE);
	const { formatter: candidateTimeFormatter } = useDateTimeFormat(
		CANDIDATE_TIME_FORMAT,
	);
	const tierOf = (proposedAt: number) =>
		props.isOwn ? null : props.candidateTier(proposedAt);
	const someCandidateHasTier = () =>
		props.proposals.some((proposal) => tierOf(proposal.proposedAt) !== null);

	return (
		<section
			class={styles.column}
			data-testid={props.isOwn ? "own-candidates" : "opponent-candidates"}
		>
			<h3 class={styles.columnHeading}>{props.team.name}</h3>
			<Show
				when={props.proposals.length > 0}
				fallback={
					<div class="text-xs text-lighter">
						{t("tournament:match.schedule.noCandidates")}
					</div>
				}
			>
				<ul class={styles.candidates}>
					<For each={props.proposals} keyed={(proposal) => proposal.id}>
						{(proposal) => {
							const tier = () => tierOf(proposal().proposedAt);
							const passed = () =>
								!LeagueScheduling.isAcceptableProposal({
									proposedAt: proposal().proposedAt,
									now: props.now,
								});

							return (
								<li
									class={[
										styles.candidate,
										{ [styles.candidatePassed]: passed() },
									]}
									data-testid="candidate-time"
								>
									{someCandidateHasTier() ? (
										<span class={styles.candidateDot}>
											<Show when={tier()}>
												{(currentTier) => (
													<TierDot full={currentTier() === "FULL"} />
												)}
											</Show>
										</span>
									) : null}
									<span class={styles.candidateTime}>
										<LocaleTime
											date={proposal().proposedAt}
											options={CANDIDATE_TIME_FORMAT}
											inline
										/>
									</span>
									{props.canPick && !passed() ? (
										<FormWithConfirm
											dialogHeading={t(
												"tournament:match.schedule.pickConfirm",
												{
													time: candidateTimeFormatter().format(
														proposal().proposedAt,
													),
												},
											)}
											submitButtonText={t("tournament:match.schedule.pick")}
											submitButtonVariant="primary"
											onConfirm={() =>
												void match.mutations.acceptProposal({
													...match.ref(),
													proposalId: proposal().id,
												})
											}
										>
											<SendouButton
												size="small"
												icon={<Check />}
												isPending={match.mutations.acceptProposal.pending()}
												testId="pick-candidate-button"
												onClick={stayOnTab}
											>
												{t("tournament:match.schedule.pick")}
											</SendouButton>
										</FormWithConfirm>
									) : null}
								</li>
							);
						}}
					</For>
				</ul>
			</Show>
			{props.canReject && props.proposals.length > 0 ? (
				<SendouButton
					variant="minimal-destructive"
					size="small"
					icon={<X />}
					class="mt-2"
					isPending={match.mutations.rejectReschedule.pending()}
					testId="reject-reschedule-button"
					onClick={() => {
						stayOnTab();
						void match.mutations.rejectReschedule(match.ref());
					}}
				>
					{t("tournament:match.schedule.keepCurrentTime")}
				</SendouButton>
			) : null}
		</section>
	);
}

function ProposeTimesForm(props: {
	isReschedule: boolean;
	isPlayableAt: number | null;
	/** The team's candidates still ahead, which the form starts from and a submit replaces. */
	ownProposedAts: Array<number>;
}) {
	const { t } = useTranslation(["tournament"]);
	const match = useMatch();

	const earliest = () => {
		const nextHour = nextFullHour();
		if (props.isPlayableAt === null) return nextHour;

		const playableAt = databaseTimestampToInstant(props.isPlayableAt);
		return Temporal.Instant.compare(playableAt, nextHour) > 0
			? playableAt
			: nextHour;
	};
	const hasProposed = () => props.ownProposedAts.length > 0;

	return (
		<section class={styles.proposeSection}>
			<h3 class={styles.columnHeading}>
				{props.isReschedule
					? t("tournament:match.schedule.requestAnotherTime")
					: t("tournament:match.schedule.proposeTimes")}
			</h3>
			<SendouForm
				schema={proposeLeagueTimesSchema}
				mutation={mutations.proposeTimes}
				defaultValues={{
					...match.ref(),
					times: hasProposed()
						? props.ownProposedAts.map(databaseTimestampToInstant)
						: [earliest()],
				}}
				submitButtonText={
					hasProposed()
						? t("tournament:match.schedule.updateTimes")
						: t("tournament:match.schedule.propose")
				}
				submitButtonSize="small"
				submitButtonTestId="propose-times-button"
				fullWidth
			>
				{({ FormField }) => <FormField name="times" />}
			</SendouForm>
		</section>
	);
}

function OwnTeamAvailability(props: {
	availability: NonNullable<Schedule["availability"]>;
	team: MatchPageTeam;
	windows: ReturnType<typeof Availability.playableWindows>;
}) {
	const { t } = useTranslation(["schedule", "tournament"]);
	const { formatter } = useDateTimeFormat(CANDIDATE_TIME_FORMAT);

	const scheduleByUserId = () =>
		new Map(
			props.availability.members.map((member) => [member.userId, member]),
		);
	const roster = (): Array<AvailabilityPanelUser> =>
		props.team.members.map((member) => ({
			...member,
			id: member.userId,
		}));
	const entryOf = (member: WindowSchedule | undefined) =>
		member
			? {
					userId: member.userId,
					availability: Availability.availabilityInWindow({
						reported: member.reported,
						slots: member.ranges,
						busy: member.busy,
						window: props.availability.window,
					}),
				}
			: undefined;

	return (
		<section class={styles.availability} data-testid="own-availability">
			<h3 class={styles.columnHeading}>
				{t("tournament:match.schedule.availabilityTitle", {
					team: props.team.name,
				})}{" "}
				<span class={styles.windowText}>
					{formatter().formatRange(
						props.availability.window.startsAt,
						props.availability.window.endsAt,
					)}
				</span>
			</h3>
			<AvailabilityMemberRows>
				<For each={roster()} keyed={(member) => member.id}>
					{(member) => (
						<AvailabilityMemberRow
							user={member()}
							entry={entryOf(scheduleByUserId().get(member().id))}
						/>
					)}
				</For>
			</AvailabilityMemberRows>
			<AvailabilitySummary
				statuses={roster().map((member) =>
					availabilityRowStatus(entryOf(scheduleByUserId().get(member.id))),
				)}
			/>
			<PlayableWindowsSummary
				windows={props.windows}
				minPlayers={props.availability.minPlayers}
			/>
		</section>
	);
}
