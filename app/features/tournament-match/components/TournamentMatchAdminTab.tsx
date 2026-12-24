import { roundToNearestHours } from "date-fns";
import { createSignal, For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { SendouTabPanel } from "~/components/elements/Tabs";
import { InfoPopover } from "~/components/InfoPopover";
import {
	Ban,
	CirclePlay,
	ListPlus,
	LockOpen,
	RotateCcw,
	SquarePen,
	X,
} from "~/components/icons/lucide";
import { Label } from "~/components/Label";
import { TAB_KEYS } from "~/components/match-page/MatchTabs";
import { useUser } from "~/features/auth/core/user";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import { useTournament } from "~/features/tournament/tournament-context";
import * as streamQueueMutations from "~/features/tournament-stream-queue/api/tournament-stream-queue-mutations";
import { SendouForm } from "~/form/SendouForm";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import * as mutations from "../api/tournament-match-mutations";
import {
	type MatchPageTeam,
	type TournamentMatchData,
	useMatch,
} from "../match-page-context";
import { organizerSetLeagueTimeSchema } from "../tournament-match-schemas";
import { OrganizerMatchMapListDialog } from "./OrganizerMatchMapListDialog";
import styles from "./TournamentMatchAdminTab.module.css";
import { TournamentMatchToRequest } from "./TournamentMatchToRequest";

export function TournamentMatchAdminTab(props: { data: TournamentMatchData }) {
	const user = useUser();
	const tournament = useTournament();
	const match = useMatch();

	const bothTeams = (): [MatchPageTeam, MatchPageTeam] | null => {
		const [teamOne, teamTwo] = match.teams();

		return teamOne && teamTwo ? [teamOne, teamTwo] : null;
	};

	const isOrganizer = () => tournament().isOrganizer(user());
	const canReopen = () =>
		isOrganizer() &&
		props.data.matchIsOver &&
		props.data.bracketContext.canBeReopened;
	const canEndSet = () =>
		isOrganizer() &&
		!props.data.matchIsOver &&
		props.data.match.startedAt !== null;

	const scheduleSectionVisible = () =>
		isOrganizer() &&
		props.data.schedule.hasScheduling &&
		props.data.schedule.phase !== "CLOSED";
	const castSectionVisible = () => !props.data.matchIsOver;
	const editScoresTeams = () =>
		isOrganizer() && props.data.results.length > 0 ? bothTeams() : null;

	return (
		<SendouTabPanel id={TAB_KEYS.ADMIN}>
			<div class={styles.root}>
				{props.data.toRequest ? (
					<TournamentMatchToRequest data={props.data} />
				) : null}
				<Show when={bothTeams()}>
					{(teams) => (
						<div class={styles.buttonRow}>
							<OrganizerMatchMapListDialog data={props.data} />
							{canReopen() ? <ReopenMatchButton /> : null}
							{canEndSet() ? <EndSetPopover teams={teams()} /> : null}
						</div>
					)}
				</Show>
				{scheduleSectionVisible() ? (
					<AdminScheduleSection schedule={props.data.schedule} />
				) : null}
				{castSectionVisible() ? (
					<AdminCastSection
						matchId={props.data.match.id}
						matchStatus={props.data.match.status}
						streamStation={props.data.streamStation}
					/>
				) : null}
				<Show when={editScoresTeams()}>
					{(teams) => (
						<EditReportedScoresSection data={props.data} teams={teams()} />
					)}
				</Show>
			</div>
		</SendouTabPanel>
	);
}

/** The organizer's final say on when the set is played; a set time closes the candidate board for the teams. */
function AdminScheduleSection(props: {
	schedule: TournamentMatchData["schedule"];
}) {
	const { t } = useTranslation(["tournament"]);
	const match = useMatch();

	return (
		<section class={styles.castSection}>
			<div class={styles.castLabelRow}>
				<Label spaced={false}>{t("tournament:match.admin.setTime")}</Label>
				<InfoPopover tiny>
					{t("tournament:match.admin.setTimeInfo")}
				</InfoPopover>
			</div>
			<SendouForm
				schema={organizerSetLeagueTimeSchema}
				mutation={mutations.organizerSetTime}
				defaultValues={{
					...match.ref(),
					scheduledAt: props.schedule.scheduledAt
						? databaseTimestampToDate(props.schedule.scheduledAt)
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

function AdminCastSection(props: {
	matchId: number;
	matchStatus: TournamentMatchData["match"]["status"];
	streamStation: TournamentMatchData["streamStation"];
}) {
	const { t } = useTranslation(["tournament"]);
	const user = useUser();
	const tournament = useTournament();

	const castAccounts = () => tournament().ctx.castAccounts ?? [];
	const entry = () => tournament().streamQueueEntryByMatchId(props.matchId);
	const entryChannel = () => {
		const current = entry();

		return current
			? castAccounts().find((castAccount) =>
					LiveStream.isSameAccount(castAccount, current),
				)
			: undefined;
	};
	// created here as the buttons calling them go once their change lands
	const addToQueue = useMutation(streamQueueMutations.addToQueue);
	const putOnStream = useMutation(streamQueueMutations.putOnStream);
	const release = useMutation(streamQueueMutations.release);
	const removeFromQueue = useMutation(streamQueueMutations.removeFromQueue);
	let addingAccount: string | null = null;
	const isHeld = () => tournament().isMatchHeldForCast(props.matchId);

	return (
		<section class={styles.castSection}>
			<div class={styles.castLabelRow}>
				<Label spaced={false}>{t("tournament:match.admin.streamQueue")}</Label>
				<InfoPopover tiny>
					{tournament().isLan
						? t("tournament:match.admin.streamQueueInfoLan")
						: t("tournament:match.admin.streamQueueInfo")}
				</InfoPopover>
			</div>
			<Show
				when={castAccounts().length > 0}
				fallback={
					<p class={styles.castEmptyHint}>
						{tournament().isOrganizer(user())
							? t("tournament:match.admin.streamQueueConfigureHint")
							: t("tournament:match.admin.streamQueueAskOrganizerHint")}
					</p>
				}
			>
				<Show
					when={entry()}
					fallback={
						<div class={styles.lockRow}>
							<For
								each={castAccounts()}
								keyed={(castAccount) => LiveStream.key(castAccount)}
							>
								{(castAccount) => (
									<SendouButton
										size="small"
										variant="outlined"
										icon={<ListPlus size={16} />}
										isPending={
											addToQueue.pending() &&
											addingAccount === LiveStream.key(castAccount())
										}
										onClick={() => {
											addingAccount = LiveStream.key(castAccount());
											void addToQueue({
												tournamentId: tournament().ctx.id,
												matchId: props.matchId,
												channel: {
													platform: castAccount().platform,
													account: castAccount().account,
												},
											});
										}}
										testId={`add-to-queue-${castAccount().account}-button`}
									>
										{castAccounts().length === 1
											? t("tournament:match.admin.addToStreamQueue")
											: t("tournament:match.admin.addToChannelQueue", {
													channel: castAccount().name,
												})}
									</SendouButton>
								)}
							</For>
						</div>
					}
				>
					{(currentEntry) => (
						<>
							<p class={styles.castStatus} data-testid="stream-queue-status">
								{currentEntry().isOnStream
									? t("tournament:match.admin.onStream", {
											channel: entryChannel()?.name ?? currentEntry().account,
										})
									: t("tournament:match.admin.inQueue", {
											channel: entryChannel()?.name ?? currentEntry().account,
										})}
								{isHeld() ? (
									<span class={styles.castEmptyHint}>
										{t("tournament:match.admin.held")}
									</span>
								) : null}
								<Show when={props.streamStation?.isPlayingMatch}>
									<span
										class={styles.castEmptyHint}
										data-testid="stream-station-hint"
									>
										{t("tournament:match.admin.playedOnStreamStation", {
											station: props.streamStation!.name,
										})}
									</span>
								</Show>
							</p>
							{props.streamStation?.isPlayingMatch ? null : (
								<div class={styles.lockRow}>
									{!currentEntry().isOnStream &&
									currentEntry().status !== "FLAGGED" &&
									// not the entry's: a broadcast of the match's teams becoming known leaves the layout as it was
									props.matchStatus !== "PENDING" &&
									!props.streamStation ? (
										<SendouButton
											size="small"
											icon={<CirclePlay size={16} />}
											isPending={putOnStream.pending()}
											onClick={() =>
												void putOnStream({
													tournamentId: tournament().ctx.id,
													entryId: currentEntry().id,
												})
											}
											testId="put-on-stream-button"
										>
											{t("tournament:streamQueue.putOnStream")}
										</SendouButton>
									) : null}
									{isHeld() ? (
										<SendouButton
											size="small"
											icon={<LockOpen size={16} />}
											isPending={release.pending()}
											onClick={() =>
												void release({
													tournamentId: tournament().ctx.id,
													entryId: currentEntry().id,
												})
											}
											testId="release-match-button"
										>
											{t("tournament:streamQueue.letThemPlay")}
										</SendouButton>
									) : null}
									<SendouButton
										size="small"
										variant="minimal-destructive"
										icon={<X size={16} />}
										isPending={removeFromQueue.pending()}
										onClick={() =>
											void removeFromQueue({
												tournamentId: tournament().ctx.id,
												entryId: currentEntry().id,
											})
										}
										testId="remove-from-queue-button"
									>
										{t("tournament:streamQueue.remove")}
									</SendouButton>
								</div>
							)}
						</>
					)}
				</Show>
			</Show>
		</section>
	);
}

function ReopenMatchButton() {
	const { t } = useTranslation(["tournament"]);
	const match = useMatch();

	return (
		<SendouButton
			variant="destructive"
			size="small"
			icon={<RotateCcw size={16} />}
			isPending={match.mutations.reopenMatch.pending()}
			onClick={() => void match.mutations.reopenMatch(match.ref())}
			testId="reopen-match-button"
		>
			{t("tournament:match.action.reopenMatch")}
		</SendouButton>
	);
}

function EndSetPopover(props: { teams: [MatchPageTeam, MatchPageTeam] }) {
	const { t } = useTranslation(["tournament"]);
	const match = useMatch();
	const [selectedWinner, setSelectedWinner] = createSignal<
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
			<form
				class="stack md"
				onSubmit={(event) => {
					event.preventDefault();
					const winnerTeamId = selectedWinner();
					if (winnerTeamId === undefined) return;

					void match.mutations.endSet({ ...match.ref(), winnerTeamId });
				}}
			>
				<div class="stack sm">
					<Label class="mx-auto">
						{t("tournament:match.endSet.selectWinner")}
					</Label>

					<label class="stack horizontal sm items-center">
						<input
							type="radio"
							name="winnerSelection"
							value="random"
							checked={selectedWinner() === null}
							onChange={() => setSelectedWinner(null)}
						/>
						<span>{t("tournament:match.endSet.randomWinner")}</span>
					</label>

					<label class="stack horizontal sm items-center">
						<input
							type="radio"
							name="winnerSelection"
							value={String(props.teams[0].id)}
							checked={selectedWinner() === props.teams[0].id}
							onChange={() => setSelectedWinner(props.teams[0].id)}
						/>
						<span>{props.teams[0].name}</span>
					</label>

					<label class="stack horizontal sm items-center">
						<input
							type="radio"
							name="winnerSelection"
							value={String(props.teams[1].id)}
							checked={selectedWinner() === props.teams[1].id}
							onChange={() => setSelectedWinner(props.teams[1].id)}
						/>
						<span>{props.teams[1].name}</span>
					</label>
				</div>

				<SendouButton
					type="submit"
					testId="end-set-button"
					size="small"
					class="mx-auto"
					isPending={match.mutations.endSet.pending()}
					isDisabled={selectedWinner() === undefined}
				>
					{t("tournament:match.action.confirmEndSet")}
				</SendouButton>
			</form>
		</SendouPopover>
	);
}

function EditReportedScoresSection(props: {
	data: TournamentMatchData;
	teams: [MatchPageTeam, MatchPageTeam];
}) {
	const { t } = useTranslation(["tournament"]);

	return (
		<div class={styles.editSection}>
			<Label>{t("tournament:match.admin.editReportedScores")}</Label>
			<div class={styles.resultList}>
				<For each={props.data.results} keyed={(result) => result.id}>
					{(result, index) => (
						<EditReportedScoreRow
							index={index()}
							result={result()}
							teams={props.teams}
							withKo={props.data.bracketContext.collectsKos}
						/>
					)}
				</For>
			</div>
		</div>
	);
}

function EditReportedScoreRow(props: {
	index: number;
	result: TournamentMatchData["results"][number];
	teams: [MatchPageTeam, MatchPageTeam];
	withKo: boolean;
}) {
	const { t } = useTranslation(["common", "game-misc", "tournament"]);
	const tournament = useTournament();
	const [editing, setEditing] = createSignal(false);

	const isKo = () => Boolean(props.result.ko);

	return (
		<Show
			when={editing()}
			fallback={
				<div class={styles.resultRow}>
					<div>
						<span class={styles.mapIndex}>
							{t("tournament:match.admin.mapNumber", {
								number: props.index + 1,
							})}
						</span>
						<span class={styles.winnerName}>
							{t(`common:modes.short.${props.result.mode}`)}{" "}
							{t(`game-misc:STAGE_${props.result.stageId}`)}
							{isKo() ? ` ${t("tournament:match.admin.koSuffix")}` : null}
						</span>
					</div>
					<SendouButton
						icon={<SquarePen />}
						variant="outlined"
						size="small"
						onClick={() => setEditing(true)}
						data-testid={`edit-result-${props.index}-button`}
					>
						{t("common:actions.edit")}
					</SendouButton>
				</div>
			}
		>
			<EditReportedScoreForm
				result={props.result}
				teams={props.teams}
				withKo={props.withKo}
				minMembersPerTeam={tournament().minMembersPerTeam}
				onCancel={() => setEditing(false)}
				onSaved={() => setEditing(false)}
				index={props.index}
			/>
		</Show>
	);
}

function EditReportedScoreForm(props: {
	result: TournamentMatchData["results"][number];
	teams: [MatchPageTeam, MatchPageTeam];
	withKo: boolean;
	minMembersPerTeam: number;
	onCancel: () => void;
	onSaved: () => void;
	index: number;
}) {
	const { t } = useTranslation(["common", "q"]);
	const match = useMatch();
	const [checkedPlayers, setCheckedPlayers] = createSeededSignal<
		[number[], number[]]
	>((): [number[], number[]] => [
		props.result.participants
			.filter((p) => p.tournamentTeamId === props.teams[0].id)
			.map((p) => p.userId),
		props.result.participants
			.filter((p) => p.tournamentTeamId === props.teams[1].id)
			.map((p) => p.userId),
	]);
	const [isKO, setIsKO] = createSeededSignal(() => Boolean(props.result.ko));

	const formValid = () =>
		checkedPlayers().every((team) => team.length === props.minMembersPerTeam);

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
		<form
			class={styles.resultRowEditing}
			onSubmit={async (event) => {
				event.preventDefault();
				const result = await match.mutations.updateReportedScore({
					...match.ref(),
					resultId: props.result.id,
					rosters: checkedPlayers(),
					...(props.withKo ? { ko: isKO() } : {}),
				});
				// a rejected edit gives an error toast instead, keeping the form open
				if (result?.saved) props.onSaved();
			}}
		>
			<div class={styles.rosterColumns}>
				<For each={props.teams} keyed={(team) => team.id}>
					{(team, teamIdx) => (
						<fieldset class={styles.teamFieldset}>
							<legend>{team().name}</legend>
							<div class="stack sm">
								<For each={team().members} keyed={(member) => member.userId}>
									{(member, memberIdx) => (
										<label class="stack horizontal sm items-center">
											<input
												type="checkbox"
												checked={checkedPlayers()[teamIdx() as 0 | 1].includes(
													member().userId,
												)}
												onChange={() =>
													togglePlayer(teamIdx() as 0 | 1, member().userId)
												}
												data-testid={`edit-result-player-checkbox-${teamIdx() === 0 ? "alpha" : "bravo"}-${memberIdx()}`}
											/>
											<span>{member().username}</span>
										</label>
									)}
								</For>
							</div>
						</fieldset>
					)}
				</For>
			</div>
			{props.withKo ? (
				<label class="stack horizontal sm items-center mx-auto">
					<input
						type="checkbox"
						checked={isKO()}
						onChange={(e) => setIsKO(e.currentTarget.checked)}
					/>
					<span>{t("q:match.action.ko")}</span>
				</label>
			) : null}
			<div class={styles.buttonRow}>
				<SendouButton
					type="submit"
					size="small"
					isPending={match.mutations.updateReportedScore.pending()}
					isDisabled={!formValid()}
					testId={`save-result-${props.index}-button`}
				>
					{t("common:actions.save")}
				</SendouButton>
				<SendouButton
					variant="destructive"
					size="small"
					onClick={() => props.onCancel()}
				>
					{t("common:actions.cancel")}
				</SendouButton>
			</div>
		</form>
	);
}
