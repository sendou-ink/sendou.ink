import { roundToNearestHours } from "date-fns";
import { createEffect, createSignal, For, Show } from "solid-js";
import { ActionButton } from "~/components/ActionButton";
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
import { SubmitButton } from "~/components/SubmitButton";
import { useUser } from "~/features/auth/core/user";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import { useTournament } from "~/features/tournament/tournament-context";
import { matchSchema } from "~/features/tournament-bracket/tournament-bracket-schemas";
import { streamQueueActionSchema } from "~/features/tournament-stream-queue/tournament-stream-queue-schemas";
import { tournamentStreamQueueRoute } from "~/features/tournament-stream-queue/tournament-stream-queue-urls";
import { SendouForm } from "~/form/SendouForm";
import { type Fetcher, useFetcher } from "~/glue/fetcher";
import { useFormAction } from "~/glue/form-action";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import type { TournamentMatchLoaderData } from "../loaders/to.$id.matches.$mid.server";
import { type MatchPageTeam, useMatch } from "../match-page-context";
import { organizerSetLeagueTimeSchema } from "../tournament-match-schemas";
import { OrganizerMatchMapListDialog } from "./OrganizerMatchMapListDialog";
import styles from "./TournamentMatchAdminTab.module.css";
import { TournamentMatchToRequest } from "./TournamentMatchToRequest";

export function TournamentMatchAdminTab(props: {
	data: TournamentMatchLoaderData;
}) {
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
	schedule: TournamentMatchLoaderData["schedule"];
}) {
	const { t } = useTranslation(["tournament"]);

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
				defaultValues={{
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
	streamStation: TournamentMatchLoaderData["streamStation"];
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
	const streamQueueRoute = () =>
		tournamentStreamQueueRoute(tournament().ctx.id);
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
									<ActionButton
										schema={streamQueueActionSchema}
										action="ADD_TO_QUEUE"
										fields={{
											matchId: props.matchId,
											channel: {
												platform: castAccount().platform,
												account: castAccount().account,
											},
										}}
										formAction={streamQueueRoute()}
										size="small"
										variant="outlined"
										icon={<ListPlus size={16} />}
										testId={`add-to-queue-${castAccount().account}-button`}
									>
										{castAccounts().length === 1
											? t("tournament:match.admin.addToStreamQueue")
											: t("tournament:match.admin.addToChannelQueue", {
													channel: castAccount().name,
												})}
									</ActionButton>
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
									currentEntry().status !== "WAITING_FOR_TEAMS" &&
									!props.streamStation ? (
										<ActionButton
											schema={streamQueueActionSchema}
											action="PUT_ON_STREAM"
											fields={{ entryId: currentEntry().id }}
											formAction={streamQueueRoute()}
											size="small"
											icon={<CirclePlay size={16} />}
											testId="put-on-stream-button"
										>
											{t("tournament:streamQueue.putOnStream")}
										</ActionButton>
									) : null}
									{isHeld() ? (
										<ActionButton
											schema={streamQueueActionSchema}
											action="RELEASE"
											fields={{ entryId: currentEntry().id }}
											formAction={streamQueueRoute()}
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
										fields={{ entryId: currentEntry().id }}
										formAction={streamQueueRoute()}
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
					)}
				</Show>
			</Show>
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

function EndSetPopover(props: { teams: [MatchPageTeam, MatchPageTeam] }) {
	const { t } = useTranslation(["tournament"]);
	const fetcher = useFetcher();
	const formAction = useFormAction(() => undefined);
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
				method="post"
				action={formAction()}
				class="stack md"
				onSubmit={(event) => {
					event.preventDefault();
					void fetcher.submit(
						new FormData(event.currentTarget, event.submitter),
						{ method: "post" },
					);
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

				<input
					type="hidden"
					name="winnerTeamId"
					value={
						selectedWinner() === null ? "null" : String(selectedWinner() ?? "")
					}
				/>

				<SubmitButton
					schema={matchSchema}
					_action="END_SET"
					testId="end-set-button"
					size="small"
					class="mx-auto"
					isDisabled={selectedWinner() === undefined}
				>
					{t("tournament:match.action.confirmEndSet")}
				</SubmitButton>
			</form>
		</SendouPopover>
	);
}

function EditReportedScoresSection(props: {
	data: TournamentMatchLoaderData;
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
	result: TournamentMatchLoaderData["results"][number];
	teams: [MatchPageTeam, MatchPageTeam];
	withKo: boolean;
}) {
	const { t } = useTranslation(["common", "game-misc", "tournament"]);
	const tournament = useTournament();
	const fetcher = useFetcher();
	const [editing, setEditing] = createSignal(false);

	// close once our own submit succeeds (action returns null); on failure the action redirects
	// with an error toast and data stays unset, keeping the form open
	createEffect(
		() => ({ state: fetcher.state(), data: fetcher.data() }),
		(current, previous) => {
			if (!previous || previous.state === current.state) return;
			if (current.state === "idle" && current.data === null) {
				setEditing(false);
			}
		},
	);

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
				fetcher={fetcher}
				result={props.result}
				teams={props.teams}
				withKo={props.withKo}
				minMembersPerTeam={tournament().minMembersPerTeam}
				onCancel={() => setEditing(false)}
				index={props.index}
			/>
		</Show>
	);
}

function EditReportedScoreForm(props: {
	fetcher: Fetcher<unknown>;
	result: TournamentMatchLoaderData["results"][number];
	teams: [MatchPageTeam, MatchPageTeam];
	withKo: boolean;
	minMembersPerTeam: number;
	onCancel: () => void;
	index: number;
}) {
	const { t } = useTranslation(["common", "q"]);
	const formAction = useFormAction(() => undefined);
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
			method="post"
			action={formAction()}
			class={styles.resultRowEditing}
			onSubmit={(event) => {
				event.preventDefault();
				void props.fetcher.submit(
					new FormData(event.currentTarget, event.submitter),
					{ method: "post" },
				);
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
			<input type="hidden" name="resultId" value={props.result.id} />
			<input
				type="hidden"
				name="rosters"
				value={JSON.stringify(checkedPlayers())}
			/>
			{props.withKo ? (
				<>
					<input type="hidden" name="ko" value={String(isKO())} />
					<label class="stack horizontal sm items-center mx-auto">
						<input
							type="checkbox"
							checked={isKO()}
							onChange={(e) => setIsKO(e.currentTarget.checked)}
						/>
						<span>{t("q:match.action.ko")}</span>
					</label>
				</>
			) : null}
			<div class={styles.buttonRow}>
				<SubmitButton
					size="small"
					state={props.fetcher.state()}
					schema={matchSchema}
					_action="UPDATE_REPORTED_SCORE"
					isDisabled={!formValid()}
					testId={`save-result-${props.index}-button`}
				>
					{t("common:actions.save")}
				</SubmitButton>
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
