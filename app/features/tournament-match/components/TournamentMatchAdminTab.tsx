import { roundToNearestHours } from "date-fns";
import {
	Ban,
	CirclePlay,
	ListPlus,
	LockOpen,
	RotateCcw,
	SquarePen,
	X,
} from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Form, useFetcher } from "react-router";
import { ActionButton } from "~/components/ActionButton";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { SendouTabPanel } from "~/components/elements/Tabs";
import { InfoPopover } from "~/components/InfoPopover";
import { Label } from "~/components/Label";
import { TAB_KEYS } from "~/components/match-page/MatchTabs";
import { SubmitButton } from "~/components/SubmitButton";
import { useUser } from "~/features/auth/core/user";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import { useTournament } from "~/features/tournament/tournament-context";
import { matchSchema } from "~/features/tournament-bracket/tournament-bracket-schemas";
import { streamQueueActionSchema } from "~/features/tournament-stream-queue/tournament-stream-queue-schemas";
import { tournamentStreamQueueRoute } from "~/features/tournament-stream-queue/tournament-stream-queue-urls";
import { SendouForm } from "~/form/SendouForm";
import { databaseTimestampToDate } from "~/utils/dates";
import type { TournamentMatchLoaderData } from "../loaders/to.$id.matches.$mid.server";
import { type MatchPageTeam, useMatch } from "../match-page-context";
import { organizerSetLeagueTimeSchema } from "../tournament-match-schemas";
import { OrganizerMatchMapListDialog } from "./OrganizerMatchMapListDialog";
import styles from "./TournamentMatchAdminTab.module.css";
import { TournamentMatchToRequest } from "./TournamentMatchToRequest";

export function TournamentMatchAdminTab({
	data,
}: {
	data: TournamentMatchLoaderData;
}) {
	const user = useUser();
	const tournament = useTournament();
	const {
		teams: [teamOne, teamTwo],
	} = useMatch();

	const isOrganizer = tournament.isOrganizer(user);
	const canReopen =
		isOrganizer && data.matchIsOver && data.bracketContext.canBeReopened;
	const canEndSet =
		isOrganizer && !data.matchIsOver && data.match.startedAt !== null;

	const topActionsVisible = !!teamOne && !!teamTwo;
	const scheduleSectionVisible =
		isOrganizer &&
		data.schedule.hasScheduling &&
		data.schedule.phase !== "CLOSED";
	const castSectionVisible = !data.matchIsOver;
	const editScoresVisible =
		isOrganizer && !!teamOne && !!teamTwo && data.results.length > 0;

	return (
		<SendouTabPanel id={TAB_KEYS.ADMIN}>
			<div className={styles.root}>
				{data.toRequest ? <TournamentMatchToRequest data={data} /> : null}
				{topActionsVisible ? (
					<div className={styles.buttonRow}>
						<OrganizerMatchMapListDialog data={data} />
						{canReopen ? <ReopenMatchButton /> : null}
						{canEndSet ? <EndSetPopover teams={[teamOne!, teamTwo!]} /> : null}
					</div>
				) : null}
				{scheduleSectionVisible ? (
					<AdminScheduleSection schedule={data.schedule} />
				) : null}
				{castSectionVisible ? (
					<AdminCastSection
						matchId={data.match.id}
						streamStation={data.streamStation}
					/>
				) : null}
				{editScoresVisible ? (
					<EditReportedScoresSection data={data} teams={[teamOne!, teamTwo!]} />
				) : null}
			</div>
		</SendouTabPanel>
	);
}

/** The organizer's final say on when the set is played; a set time closes the candidate board for the teams. */
function AdminScheduleSection({
	schedule,
}: {
	schedule: TournamentMatchLoaderData["schedule"];
}) {
	const { t } = useTranslation(["tournament"]);

	return (
		<section className={styles.castSection}>
			<div className={styles.castLabelRow}>
				<Label spaced={false}>{t("tournament:match.admin.setTime")}</Label>
				<InfoPopover tiny>
					{t("tournament:match.admin.setTimeInfo")}
				</InfoPopover>
			</div>
			<SendouForm
				schema={organizerSetLeagueTimeSchema}
				defaultValues={{
					scheduledAt: schedule.scheduledAt
						? databaseTimestampToDate(schedule.scheduledAt)
						: roundToNearestHours(new Date(), { roundingMethod: "ceil" }),
				}}
				submitButtonText={t("tournament:match.admin.setTime")}
				submitButtonSize="small"
				submitButtonTestId="organizer-set-time-button"
				fullWidth
			>
				{({ FormField }) => <FormField name="scheduledAt" />}
			</SendouForm>
		</section>
	);
}

function AdminCastSection({
	matchId,
	streamStation,
}: {
	matchId: number;
	streamStation: TournamentMatchLoaderData["streamStation"];
}) {
	const { t } = useTranslation(["tournament"]);
	const user = useUser();
	const tournament = useTournament();

	const castAccounts = tournament.ctx.castAccounts ?? [];
	const entry = tournament.streamQueueEntryByMatchId(matchId);
	const entryChannel = entry
		? castAccounts.find((castAccount) =>
				LiveStream.isSameAccount(castAccount, entry),
			)
		: undefined;
	const streamQueueRoute = tournamentStreamQueueRoute(tournament.ctx.id);

	return (
		<section className={styles.castSection}>
			<div className={styles.castLabelRow}>
				<Label spaced={false}>{t("tournament:match.admin.streamQueue")}</Label>
				<InfoPopover tiny>
					{tournament.isLan
						? t("tournament:match.admin.streamQueueInfoLan")
						: t("tournament:match.admin.streamQueueInfo")}
				</InfoPopover>
			</div>
			{castAccounts.length === 0 ? (
				<p className={styles.castEmptyHint}>
					{tournament.isOrganizer(user)
						? t("tournament:match.admin.streamQueueConfigureHint")
						: t("tournament:match.admin.streamQueueAskOrganizerHint")}
				</p>
			) : entry ? (
				<>
					<p className={styles.castStatus} data-testid="stream-queue-status">
						{entry.isOnStream
							? t("tournament:match.admin.onStream", {
									channel: entryChannel?.name ?? entry.account,
								})
							: t("tournament:match.admin.inQueue", {
									channel: entryChannel?.name ?? entry.account,
								})}
						{tournament.isMatchHeldForCast(matchId) ? (
							<span className={styles.castEmptyHint}>
								{t("tournament:match.admin.held")}
							</span>
						) : null}
						{streamStation?.isPlayingMatch ? (
							<span
								className={styles.castEmptyHint}
								data-testid="stream-station-hint"
							>
								{t("tournament:match.admin.playedOnStreamStation", {
									station: streamStation.name,
								})}
							</span>
						) : null}
					</p>
					{streamStation?.isPlayingMatch ? null : (
						<div className={styles.lockRow}>
							{!entry.isOnStream &&
							entry.status !== "FLAGGED" &&
							entry.status !== "WAITING_FOR_TEAMS" &&
							!streamStation ? (
								<ActionButton
									schema={streamQueueActionSchema}
									action="PUT_ON_STREAM"
									fields={{ entryId: entry.id }}
									formAction={streamQueueRoute}
									size="small"
									icon={<CirclePlay size={16} />}
									testId="put-on-stream-button"
								>
									{t("tournament:streamQueue.putOnStream")}
								</ActionButton>
							) : null}
							{tournament.isMatchHeldForCast(matchId) ? (
								<ActionButton
									schema={streamQueueActionSchema}
									action="RELEASE"
									fields={{ entryId: entry.id }}
									formAction={streamQueueRoute}
									size="small"
									icon={<LockOpen size={16} />}
									testId="release-match-button"
								>
									{t("tournament:streamQueue.letThemPlay")}
								</ActionButton>
							) : null}
							<ActionButton
								schema={streamQueueActionSchema}
								action="REMOVE_FROM_QUEUE"
								fields={{ entryId: entry.id }}
								formAction={streamQueueRoute}
								size="small"
								variant="minimal-destructive"
								icon={<X size={16} />}
								testId="remove-from-queue-button"
							>
								{t("tournament:streamQueue.remove")}
							</ActionButton>
						</div>
					)}
				</>
			) : (
				<div className={styles.lockRow}>
					{castAccounts.map((castAccount) => (
						<ActionButton
							key={LiveStream.key(castAccount)}
							schema={streamQueueActionSchema}
							action="ADD_TO_QUEUE"
							fields={{
								matchId,
								channel: {
									platform: castAccount.platform,
									account: castAccount.account,
								},
							}}
							formAction={streamQueueRoute}
							size="small"
							variant="outlined"
							icon={<ListPlus size={16} />}
							testId={`add-to-queue-${castAccount.account}-button`}
						>
							{castAccounts.length === 1
								? t("tournament:match.admin.addToStreamQueue")
								: t("tournament:match.admin.addToChannelQueue", {
										channel: castAccount.name,
									})}
						</ActionButton>
					))}
				</div>
			)}
		</section>
	);
}

function ReopenMatchButton() {
	const { t } = useTranslation(["tournament"]);

	return (
		<ActionButton
			schema={matchSchema}
			action="REOPEN_MATCH"
			variant="destructive"
			size="small"
			icon={<RotateCcw size={16} />}
			testId="reopen-match-button"
		>
			{t("tournament:match.action.reopenMatch")}
		</ActionButton>
	);
}

function EndSetPopover({ teams }: { teams: [MatchPageTeam, MatchPageTeam] }) {
	const { t } = useTranslation(["tournament"]);
	const [selectedWinner, setSelectedWinner] = React.useState<
		number | null | undefined
	>(undefined);

	return (
		<SendouPopover
			placement="top"
			trigger={
				<SendouButton
					size="small"
					variant="destructive"
					icon={<Ban size={16} />}
				>
					{t("tournament:match.action.endSet")}
				</SendouButton>
			}
		>
			<Form method="post" className="stack md">
				<div className="stack sm">
					<Label className="mx-auto">
						{t("tournament:match.endSet.selectWinner")}
					</Label>

					<label className="stack horizontal sm items-center">
						<input
							type="radio"
							name="winnerSelection"
							value="random"
							checked={selectedWinner === null}
							onChange={() => setSelectedWinner(null)}
						/>
						<span>{t("tournament:match.endSet.randomWinner")}</span>
					</label>

					<label className="stack horizontal sm items-center">
						<input
							type="radio"
							name="winnerSelection"
							value={teams[0].id}
							checked={selectedWinner === teams[0].id}
							onChange={() => setSelectedWinner(teams[0].id)}
						/>
						<span>{teams[0].name}</span>
					</label>

					<label className="stack horizontal sm items-center">
						<input
							type="radio"
							name="winnerSelection"
							value={teams[1].id}
							checked={selectedWinner === teams[1].id}
							onChange={() => setSelectedWinner(teams[1].id)}
						/>
						<span>{teams[1].name}</span>
					</label>
				</div>

				<input
					type="hidden"
					name="winnerTeamId"
					value={selectedWinner === null ? "null" : (selectedWinner ?? "")}
				/>

				<SubmitButton
					schema={matchSchema}
					_action="END_SET"
					testId="end-set-button"
					size="small"
					className="mx-auto"
					isDisabled={selectedWinner === undefined}
				>
					{t("tournament:match.action.confirmEndSet")}
				</SubmitButton>
			</Form>
		</SendouPopover>
	);
}

function EditReportedScoresSection({
	data,
	teams,
}: {
	data: TournamentMatchLoaderData;
	teams: [MatchPageTeam, MatchPageTeam];
}) {
	const { t } = useTranslation(["tournament"]);

	const withKo = data.bracketContext.collectsKos;

	return (
		<div className={styles.editSection}>
			<Label>{t("tournament:match.admin.editReportedScores")}</Label>
			<div className={styles.resultList}>
				{data.results.map((result, index) => (
					<EditReportedScoreRow
						key={result.id}
						index={index}
						result={result}
						teams={teams}
						withKo={withKo}
					/>
				))}
			</div>
		</div>
	);
}

function EditReportedScoreRow({
	index,
	result,
	teams,
	withKo,
}: {
	index: number;
	result: TournamentMatchLoaderData["results"][number];
	teams: [MatchPageTeam, MatchPageTeam];
	withKo: boolean;
}) {
	const { t } = useTranslation(["common", "game-misc", "tournament"]);
	const tournament = useTournament();
	const fetcher = useFetcher();
	const [editing, setEditing] = React.useState(false);

	// close once our own submit succeeds (action returns null); on failure the action redirects
	// with an error toast and data stays unset, keeping the form open
	const [previousFetcherState, setPreviousFetcherState] = React.useState(
		fetcher.state,
	);
	if (previousFetcherState !== fetcher.state) {
		setPreviousFetcherState(fetcher.state);
		if (fetcher.state === "idle" && fetcher.data === null && editing) {
			setEditing(false);
		}
	}

	const isKo = Boolean(result.ko);

	if (!editing) {
		return (
			<div className={styles.resultRow}>
				<div>
					<span className={styles.mapIndex}>
						{t("tournament:match.admin.mapNumber", { number: index + 1 })}
					</span>
					<span className={styles.winnerName}>
						{t(`common:modes.short.${result.mode}`)}{" "}
						{t(`game-misc:STAGE_${result.stageId}`)}
						{isKo ? ` ${t("tournament:match.admin.koSuffix")}` : null}
					</span>
				</div>
				<SendouButton
					icon={<SquarePen />}
					variant="outlined"
					size="small"
					onClick={() => setEditing(true)}
					data-testid={`edit-result-${index}-button`}
				>
					{t("common:actions.edit")}
				</SendouButton>
			</div>
		);
	}

	return (
		<EditReportedScoreForm
			fetcher={fetcher}
			result={result}
			teams={teams}
			withKo={withKo}
			minMembersPerTeam={tournament.minMembersPerTeam}
			onCancel={() => setEditing(false)}
			index={index}
		/>
	);
}

function EditReportedScoreForm({
	fetcher,
	result,
	teams,
	withKo,
	minMembersPerTeam,
	onCancel,
	index,
}: {
	fetcher: ReturnType<typeof useFetcher>;
	result: TournamentMatchLoaderData["results"][number];
	teams: [MatchPageTeam, MatchPageTeam];
	withKo: boolean;
	minMembersPerTeam: number;
	onCancel: () => void;
	index: number;
}) {
	const { t } = useTranslation(["common", "q"]);
	const [checkedPlayers, setCheckedPlayers] = React.useState<
		[number[], number[]]
	>(() => {
		return [
			result.participants
				.filter((p) => p.tournamentTeamId === teams[0].id)
				.map((p) => p.userId),
			result.participants
				.filter((p) => p.tournamentTeamId === teams[1].id)
				.map((p) => p.userId),
		];
	});
	const [isKO, setIsKO] = React.useState(Boolean(result.ko));

	const formValid = checkedPlayers.every(
		(team) => team.length === minMembersPerTeam,
	);

	const togglePlayer = (teamIdx: 0 | 1, userId: number) => {
		setCheckedPlayers((prev) => {
			const next: [number[], number[]] = [prev[0].slice(), prev[1].slice()];
			if (next[teamIdx].includes(userId)) {
				next[teamIdx] = next[teamIdx].filter((id) => id !== userId);
			} else {
				next[teamIdx] = [...next[teamIdx], userId];
			}
			return next;
		});
	};

	return (
		<fetcher.Form method="post" className={styles.resultRowEditing}>
			<div className={styles.rosterColumns}>
				{teams.map((team, teamIdx) => (
					<fieldset key={team.id} className={styles.teamFieldset}>
						<legend>{team.name}</legend>
						<div className="stack sm">
							{team.members.map((member, memberIdx) => {
								const checked = checkedPlayers[teamIdx as 0 | 1].includes(
									member.userId,
								);
								return (
									<label
										key={member.userId}
										className="stack horizontal sm items-center"
									>
										<input
											type="checkbox"
											checked={checked}
											onChange={() =>
												togglePlayer(teamIdx as 0 | 1, member.userId)
											}
											data-testid={`edit-result-player-checkbox-${teamIdx === 0 ? "alpha" : "bravo"}-${memberIdx}`}
										/>
										<span>{member.username}</span>
									</label>
								);
							})}
						</div>
					</fieldset>
				))}
			</div>
			<input type="hidden" name="resultId" value={result.id} />
			<input
				type="hidden"
				name="rosters"
				value={JSON.stringify(checkedPlayers)}
			/>
			{withKo ? (
				<>
					<input type="hidden" name="ko" value={String(isKO)} />
					<label className="stack horizontal sm items-center mx-auto">
						<input
							type="checkbox"
							checked={isKO}
							onChange={(e) => setIsKO(e.target.checked)}
						/>
						<span>{t("q:match.action.ko")}</span>
					</label>
				</>
			) : null}
			<div className={styles.buttonRow}>
				<SubmitButton
					size="small"
					state={fetcher.state}
					schema={matchSchema}
					_action="UPDATE_REPORTED_SCORE"
					isDisabled={!formValid}
					testId={`save-result-${index}-button`}
				>
					{t("common:actions.save")}
				</SubmitButton>
				<SendouButton variant="destructive" size="small" onClick={onCancel}>
					{t("common:actions.cancel")}
				</SendouButton>
			</div>
		</fetcher.Form>
	);
}
