import type { TFunction } from "i18next";
import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
	Match,
	Show,
	Switch,
} from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { SendouTabPanel } from "~/components/elements/Tabs";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Ban, Check, Undo2, X } from "~/components/icons/lucide";
import { MatchActionTab } from "~/components/match-page/MatchActionTab";
import { TAB_KEYS } from "~/components/match-page/MatchTabs";
import { MatchTimeline } from "~/components/match-page/MatchTimeline";
import { useMatchWeaponReport } from "~/components/match-page/useMatchWeaponReport";
import {
	WeaponReporter,
	type WeaponReporterMap,
} from "~/components/match-page/WeaponReporter";
import { useUser } from "~/features/auth/core/user";
import { FormField } from "~/form/FormField";
import { SendouForm } from "~/form/SendouForm";
import { useCooldown } from "~/hooks/useCooldown";
import { type Mutation, useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import { databaseTimestampNow } from "~/utils/dates";
import * as mutations from "../api/q-match-mutations";
import type { SendouQMatchData } from "../api/q-match-queries";
import {
	resolveGroupNames,
	resolveTimelineMaps,
	resolveTimelineTeams,
} from "../core/match-timeline";
import * as SendouQMatch from "../core/SendouQMatch";
import {
	useSendouQMatch,
	useSendouQMatchGuess,
	useSendouQMatchReportedWeapons,
} from "../q-match-hooks";
import { cancelMatchFormSchema } from "../q-match-schemas";
import {
	MatchmadeRejoinSection,
	OffSeasonRejoinSection,
	TrustedRejoinSection,
} from "./RejoinSections";
import styles from "./SendouQMatchActionTab.module.css";

const CONFIRM_COOLDOWN_MS = 5_000;
const CONFIRM_LOSS_ARMED_MS = 5_000;
/** Guards against an accidental double-click satisfying the loss "tap again". */
const CONFIRM_LOSS_MIN_GAP_MS = 300;
const MAP_CHANGED_COOLDOWN_MS = 10_000;

type ViewerSide = "ALPHA" | "BRAVO" | null;

export function SendouQMatchActionTab(props: {
	currentMap?: { stageId: StageId; mode: ModeShort };
	ownTeamId: number | null;
	reportedCount: number;
	viewerSide: ViewerSide;
}) {
	const user = useUser();
	const data = useSendouQMatch();
	const guess = useSendouQMatchGuess();

	const match = () => data.match;
	const isStaffOnly = () => props.ownTeamId === null;

	// created here, not in the tabs calling them: a guess ending the set (or an undo reopening it) swaps those tabs
	const reportMap = useMutation(mutations.reportScore, {
		optimistic: ({ winnerId, reportedCount }) => {
			const reporter = user();
			// staff ending the set finalize it, which can't be guessed
			if (!reporter || isStaffOnly()) return;

			guess((draft) =>
				SendouQMatch.guessMapReport(draft.match, {
					winnerId,
					reportedCount,
					reportedByUserId: reporter.id,
					reportedAt: databaseTimestampNow(),
				}),
			);
		},
	});
	const undoMapReport = useMutation(mutations.undoMapReport, {
		optimistic: ({ mapIndex }) =>
			guess((draft) =>
				SendouQMatch.guessMapReportUndo(draft.match, {
					mapIndex,
					clearsReport: false,
				}),
			),
	});
	const undoMatchReport = useMutation(mutations.undoMatchReport, {
		optimistic: () =>
			guess((draft) =>
				SendouQMatch.guessMapReportUndo(draft.match, {
					mapIndex: draft.match.mapList.findLastIndex(
						(map) => map.winnerGroupId !== null,
					),
					clearsReport: true,
				}),
			),
	});

	const awaitingConfirmation = () =>
		!match().isLocked && SendouQMatch.score(match()).isDecisive;
	const isLocked = () => Boolean(match().isLocked);

	const cancelRequestedByGroupId = () => {
		const cancelRequesterSide = SendouQMatch.resolveGroupMemberOf({
			groupAlpha: match().groupAlpha,
			groupBravo: match().groupBravo,
			userId: match().cancelRequestedByUserId,
		});

		return cancelRequesterSide === "ALPHA"
			? match().groupAlpha.id
			: cancelRequesterSide === "BRAVO"
				? match().groupBravo.id
				: undefined;
	};

	const isCancelOpen = () =>
		!awaitingConfirmation() && !isLocked() && !isStaffOnly();

	return (
		<Show when={user()}>
			{(loggedInUser) => (
				<Switch>
					<Match
						when={
							isCancelOpen() && cancelRequestedByGroupId() === props.ownTeamId
						}
					>
						<CancelPendingTab />
					</Match>
					<Match
						when={
							isCancelOpen() &&
							cancelRequestedByGroupId() !== undefined &&
							cancelRequestedByGroupId() !== props.ownTeamId
						}
					>
						<CancelRespondTab />
					</Match>
					<Match when={isLocked()}>
						<RequeueTab
							viewerSide={props.viewerSide}
							isStaffOnly={isStaffOnly()}
							awaitingConfirmation={false}
							undoMatchReport={undoMatchReport}
						/>
					</Match>
					<Match when={awaitingConfirmation()}>
						<RequeueTab
							viewerSide={props.viewerSide}
							isStaffOnly={isStaffOnly()}
							awaitingConfirmation={true}
							undoMatchReport={undoMatchReport}
						/>
					</Match>
					<Match when={props.currentMap}>
						{(currentMap) => (
							<InProgressTab
								currentMap={currentMap()}
								ownTeamId={props.ownTeamId}
								reportedCount={props.reportedCount}
								userId={loggedInUser().id}
								reportMap={reportMap}
								undoMapReport={undoMapReport}
							/>
						)}
					</Match>
				</Switch>
			)}
		</Show>
	);
}

function CancelPendingTab() {
	const { t } = useTranslation(["q"]);
	return (
		<SendouTabPanel id={TAB_KEYS.ACTION}>
			<div class={styles.cancelWaiting}>
				{t("q:match.cancelPendingConfirmation")}
			</div>
		</SendouTabPanel>
	);
}

function CancelRespondTab() {
	const { t } = useTranslation(["q", "common"]);
	const data = useSendouQMatch();
	const refuseCancel = useMutation(mutations.refuseCancel);

	return (
		<SendouTabPanel id={TAB_KEYS.ACTION}>
			<div class={styles.cancelRespondRoot}>
				<div class={styles.cancelRespondHeader}>
					{t("q:match.action.acceptCancelingSet")}
				</div>
				<div class={styles.cancelRespondButtons}>
					<SendouButton
						variant="outlined"
						icon={<X />}
						isDisabled={refuseCancel.pending()}
						onClick={() => {
							void refuseCancel({ matchId: data.match.id });
						}}
					>
						{t("common:actions.refuse")}
					</SendouButton>
					<SendouDialog
						trigger={
							<SendouButton variant="outlined" icon={<Check />}>
								{t("common:actions.accept")}
							</SendouButton>
						}
						heading={t("q:match.cancelMatch")}
						showCloseButton
					>
						<CancelMatchForm
							match={data.match}
							mutation={mutations.acceptCancel}
						/>
					</SendouDialog>
				</div>
			</div>
		</SendouTabPanel>
	);
}

function CancelMatchForm(props: {
	match: SendouQMatchData["match"];
	mutation: typeof mutations.requestCancel | typeof mutations.acceptCancel;
}) {
	const { t } = useTranslation(["q"]);

	const playerOptions = () =>
		SendouQMatch.allMembers(props.match).map((member) => ({
			value: String(member.id),
			label: () => member.username,
		}));

	return (
		<div class="stack md">
			<p class="text-lighter text-sm">{t("q:match.cancelMatch.explanation")}</p>
			<SendouForm
				schema={cancelMatchFormSchema}
				mutation={props.mutation}
				defaultValues={{ matchId: props.match.id }}
				submitButtonTestId="cancel-match-submit"
			>
				<FormField name="nominatedUserIds" options={playerOptions()} />
				<FormField name="reason" />
			</SendouForm>
		</div>
	);
}

function RequeueTab(props: {
	viewerSide: ViewerSide;
	isStaffOnly: boolean;
	awaitingConfirmation: boolean;
	undoMatchReport: Mutation<
		Parameters<typeof mutations.undoMatchReport>,
		unknown
	>;
}) {
	const { t } = useTranslation(["q"]);
	const user = useUser();
	const data = useSendouQMatch();
	const reportedWeapons = useSendouQMatchReportedWeapons();

	const match = () => data.match;
	const score = () => {
		const { alphaWins, bravoWins } = SendouQMatch.score(match());
		return { alpha: alphaWins, bravo: bravoWins };
	};
	const teams = () => resolveTimelineTeams(match(), t);
	const maps = () =>
		resolveTimelineMaps(match(), reportedWeapons(), data.ingestedScoreboards);

	const viewerGroup = () =>
		props.viewerSide === "ALPHA"
			? match().groupAlpha
			: props.viewerSide === "BRAVO"
				? match().groupBravo
				: null;

	const reporterSide = () => {
		const decidingReportedByUserId = [...match().mapList]
			.reverse()
			.find((m) => m.winnerGroupId !== null)?.reportedByUserId;

		return SendouQMatch.resolveGroupMemberOf({
			groupAlpha: match().groupAlpha,
			groupBravo: match().groupBravo,
			userId: decidingReportedByUserId,
		});
	};
	const isOnReporterTeam = () =>
		props.awaitingConfirmation && reporterSide() === props.viewerSide;
	const isOnConfirmerTeam = () =>
		props.awaitingConfirmation &&
		reporterSide() !== null &&
		reporterSide() !== props.viewerSide;

	const showTimeline = () => !match().isLocked;

	return (
		<SendouTabPanel id={TAB_KEYS.ACTION}>
			<Show
				when={
					!props.isStaffOnly && viewerGroup() && user()
						? { group: viewerGroup()!, user: user()! }
						: null
				}
				fallback={
					<div class={styles.rematchContent}>
						{showTimeline() ? (
							<MatchTimeline
								compact
								teams={teams()}
								score={score()}
								maps={maps()}
							/>
						) : null}
						{props.isStaffOnly && props.awaitingConfirmation ? (
							<ScoreConfirmerSection viewerSide={null} />
						) : null}
					</div>
				}
			>
				{(viewer) => (
					<div class={styles.rematchContent}>
						{data.isOffSeason ? <OffSeasonRejoinSection /> : null}
						{!data.isOffSeason && viewer().group.matchmade ? (
							<MatchmadeRejoinSection
								viewerGroup={viewer().group}
								viewerUserId={viewer().user.id}
								awaitingConfirmation={props.awaitingConfirmation}
								isOnReporterTeam={isOnReporterTeam()}
							/>
						) : null}
						{!data.isOffSeason &&
						!viewer().group.matchmade &&
						(!props.awaitingConfirmation || isOnReporterTeam()) ? (
							<TrustedRejoinSection
								viewerGroup={viewer().group}
								hasJoinedNewGroup={data.hasJoinedNewGroup}
								someGroupMemberHasJoinedNewGroup={
									data.someGroupMemberHasJoinedNewGroup
								}
							/>
						) : null}
						{isOnReporterTeam() ? <hr class={styles.divider} /> : null}

						{showTimeline() ? (
							<MatchTimeline
								compact
								teams={teams()}
								score={score()}
								maps={maps()}
							/>
						) : null}
						{isOnConfirmerTeam() ? (
							<ScoreConfirmerSection viewerSide={props.viewerSide} />
						) : null}
						{isOnReporterTeam() ? (
							<ReporterUndoSection undoReport={props.undoMatchReport} />
						) : null}
						{match().isCanceled ? null : (
							<WeaponReportSection viewerUserId={viewer().user.id} />
						)}
					</div>
				)}
			</Show>
		</SendouTabPanel>
	);
}

function WeaponReportSection(props: { viewerUserId: number }) {
	const data = useSendouQMatch();

	const completedMaps = () =>
		data.match.mapList.filter((m) => m.winnerGroupId !== null);

	const weaponReport = useViewerWeaponReport(() => ({
		maps: completedMaps().map((m, mapIndex) => ({
			mapIndex,
			stageId: m.stageId,
			mode: m.mode,
		})),
		viewerUserId: props.viewerUserId,
	}));

	return (
		<Show when={completedMaps().length > 0}>
			<WeaponReporter {...weaponReport} />
		</Show>
	);
}

function ScoreConfirmerSection(props: {
	/** `null` for staff confirming on a team's behalf, who get a neutral button. */
	viewerSide: ViewerSide;
}) {
	const { t } = useTranslation(["q"]);
	const data = useSendouQMatch();
	const confirmScore = useMutation(mutations.reportScore);
	const disputeScore = useMutation(mutations.disputeScore);
	const cooldownUntil = Date.now() + CONFIRM_COOLDOWN_MS;
	const cooldownSecondsLeft = useCooldown(() => cooldownUntil);
	const [lossArmedAt, setLossArmedAt] = createSignal<number | null>(null);
	const lossArmedSecondsLeft = useCooldown(() => {
		const armedAt = lossArmedAt();
		return typeof armedAt === "number" ? armedAt + CONFIRM_LOSS_ARMED_MS : null;
	});
	const isLossArmed = () => lossArmedSecondsLeft() > 0;
	const [hasDisputed, setHasDisputed] = createSignal(false);

	const match = () => data.match;

	const decidingMap = () =>
		[...match().mapList].reverse().find((m) => m.winnerGroupId !== null);
	const reportedCount = () =>
		match().mapList.filter((m) => m.winnerGroupId !== null).length;

	const score = () => SendouQMatch.score(match());
	const winnerSide = () =>
		decidingMap()?.winnerGroupId === match().groupAlpha.id ? "ALPHA" : "BRAVO";
	const reporterSide = () =>
		SendouQMatch.resolveGroupMemberOf({
			groupAlpha: match().groupAlpha,
			groupBravo: match().groupBravo,
			userId: decidingMap()?.reportedByUserId,
		});
	const groupNames = () => resolveGroupNames(match(), t);
	const scoreFor = (side: "ALPHA" | "BRAVO") =>
		side === "ALPHA"
			? `${score().alphaWins}-${score().bravoWins}`
			: `${score().bravoWins}-${score().alphaWins}`;

	const outcome = () =>
		props.viewerSide === null
			? null
			: props.viewerSide === winnerSide()
				? "win"
				: "loss";
	const ownScore = () =>
		props.viewerSide === null ? null : scoreFor(props.viewerSide);

	const buttonLabel = () => {
		if (outcome() === "win") {
			return t("q:match.confirmScore.win", { score: ownScore() });
		}
		if (outcome() === "loss") {
			return isLossArmed()
				? t("q:match.confirmScore.lossAgain")
				: t("q:match.confirmScore.loss", { score: ownScore() });
		}
		return t("q:match.confirmScore");
	};

	const submitConfirmation = () => {
		const map = decidingMap();
		if (!map?.winnerGroupId) return;
		void confirmScore({
			matchId: match().id,
			winnerId: map.winnerGroupId,
			reportedCount: reportedCount(),
			confirmingReportedAt: map.reportedAt ?? undefined,
		});
	};

	return (
		<div class="stack md items-center">
			<Show when={reporterSide()}>
				{(side) => (
					<p class="text-sm text-center">
						{side() === winnerSide()
							? t("q:match.confirmScore.reportedWin", {
									team: groupNames()[side() === "ALPHA" ? "alpha" : "bravo"],
									score: scoreFor(side()),
								})
							: t("q:match.confirmScore.reportedLoss", {
									team: groupNames()[side() === "ALPHA" ? "alpha" : "bravo"],
									score: scoreFor(side()),
								})}
					</p>
				)}
			</Show>
			<p class="text-lighter text-xs text-center">
				{t("q:match.confirmScore.check")}
			</p>
			<SendouButton
				variant={
					outcome() === "win"
						? "success"
						: outcome() === "loss"
							? "destructive"
							: "primary"
				}
				isDisabled={cooldownSecondsLeft() > 0}
				isPending={confirmScore.pending()}
				onClick={() => {
					if (outcome() === "loss") {
						if (!isLossArmed()) {
							setLossArmedAt(Date.now());
							return;
						}
						const armedAt = lossArmedAt();
						if (
							typeof armedAt === "number" &&
							Date.now() - armedAt < CONFIRM_LOSS_MIN_GAP_MS
						) {
							return;
						}
					}
					submitConfirmation();
				}}
				testId="confirm-score-button"
			>
				{cooldownSecondsLeft() > 0
					? `${buttonLabel()} (${cooldownSecondsLeft()})`
					: buttonLabel()}
			</SendouButton>
			{props.viewerSide === null ? null : hasDisputed() ? (
				<p class="text-lighter text-xs text-center">
					{t("q:match.confirmScore.wrongSent")}
				</p>
			) : (
				<SendouButton
					variant="minimal-destructive"
					size="small"
					isPending={disputeScore.pending()}
					onClick={() => {
						setHasDisputed(true);
						void disputeScore({ matchId: match().id });
					}}
				>
					{t("q:match.confirmScore.wrong")}
				</SendouButton>
			)}
		</div>
	);
}

function ReporterUndoSection(props: {
	undoReport: Mutation<Parameters<typeof mutations.undoMatchReport>, unknown>;
}) {
	const { t } = useTranslation(["q"]);
	const data = useSendouQMatch();

	return (
		<div class="stack md items-center">
			<p class="text-lighter text-sm">{t("q:match.waitingForConfirmation")}</p>
			<SendouButton
				variant="outlined"
				size="small"
				isPending={props.undoReport.pending()}
				onClick={() => {
					void props.undoReport({ matchId: data.match.id });
				}}
			>
				{t("q:match.undoReport")}
			</SendouButton>
		</div>
	);
}

function InProgressTab(props: {
	currentMap: { stageId: StageId; mode: ModeShort };
	ownTeamId: number | null;
	reportedCount: number;
	userId: number;
	reportMap: Mutation<Parameters<typeof mutations.reportScore>, unknown>;
	undoMapReport: Mutation<Parameters<typeof mutations.undoMapReport>, unknown>;
}) {
	const { t } = useTranslation(["q", "common"]);
	const data = useSendouQMatch();
	const adminCancel = useMutation(mutations.adminCancel);

	const reportedCount = createMemo(() => props.reportedCount);

	// the reported counts this viewer's own report or undo in flight moves the match to: its guess, the server's
	// answer, and back again when it fails; a change to any other count came from someone else
	const ownReportedCounts = new Set<number>();
	const isOwnChangePending = () =>
		props.reportMap.pending() || props.undoMapReport.pending();
	const [mapChangeCooldownUntil, setMapChangeCooldownUntil] = createSignal<
		number | null
	>(null);
	let previousCount: number | undefined;
	createEffect(
		() => ({ count: reportedCount(), isPending: isOwnChangePending() }),
		({ count, isPending }) => {
			if (previousCount !== undefined && count !== previousCount) {
				setMapChangeCooldownUntil(
					ownReportedCounts.has(count)
						? null
						: Date.now() + MAP_CHANGED_COOLDOWN_MS,
				);
			}
			previousCount = count;
			// the call settled together with the count it left the match at
			if (!isPending) ownReportedCounts.clear();
		},
	);
	const ownChange = (movesTo: number, call: () => Promise<unknown>) => {
		ownReportedCounts.add(movesTo).add(props.reportedCount);
		void call();
	};

	const isStaffOnly = () => props.ownTeamId === null;

	const match = () => data.match;
	const score = () => SendouQMatch.score(match());

	const setEnding = () => {
		const { mapsToWin, alphaWins: alphaScore, bravoWins: bravoScore } = score();

		const setEndingTeamIds: number[] = [];
		if (alphaScore + 1 === mapsToWin) {
			setEndingTeamIds.push(match().groupAlpha.id);
		}
		if (bravoScore + 1 === mapsToWin) {
			setEndingTeamIds.push(match().groupBravo.id);
		}

		return setEndingTeamIds.length > 0
			? {
					...buildSendouQSetEndingData({
						match: match(),
						scores: [alphaScore, bravoScore],
						t,
					}),
					setEndingTeamIds,
				}
			: undefined;
	};

	const scoreIsNotZero = () => score().alphaWins > 0 || score().bravoWins > 0;

	const weaponReport = useViewerWeaponReport(() => ({
		maps: match()
			.mapList.slice(0, props.reportedCount + 1)
			.map((m, mapIndex) => ({ mapIndex, stageId: m.stageId, mode: m.mode })),
		viewerUserId: props.userId,
	}));

	const groupNames = () => resolveGroupNames(match(), t);

	return (
		<Show when={String(reportedCount())} keyed>
			{(_reportedCountKey) => (
				<MatchActionTab
					teams={[
						{ id: match().groupAlpha.id, name: groupNames().alpha },
						{ id: match().groupBravo.id, name: groupNames().bravo },
					]}
					ownTeamId={props.ownTeamId}
					stageId={props.currentMap.stageId}
					mode={props.currentMap.mode}
					withKo={false}
					isSubmitting={props.reportMap.pending()}
					setEnding={setEnding()}
					submitCooldownUntil={mapChangeCooldownUntil()}
					onSubmit={({ winnerId }) => {
						ownChange(props.reportedCount + 1, () =>
							props.reportMap({
								matchId: match().id,
								winnerId,
								reportedCount: props.reportedCount,
							}),
						);
					}}
					secondaryAction={
						isStaffOnly() ? null : <WeaponReporter {...weaponReport} />
					}
					actionButtons={
						<>
							{isStaffOnly() ? (
								<FormWithConfirm
									dialogHeading={t("q:match.adminCancel.confirm")}
									submitButtonText={t("common:actions.confirm")}
									onConfirm={() => void adminCancel({ matchId: match().id })}
								>
									<SendouButton
										variant="minimal-destructive"
										size="miniscule"
										icon={<Ban size={16} />}
									>
										{t("q:match.action.adminCancel")}
									</SendouButton>
								</FormWithConfirm>
							) : (
								<SendouDialog
									trigger={
										<SendouButton
											variant="minimal-destructive"
											size="miniscule"
											icon={<Ban size={16} />}
										>
											{t("q:match.action.requestCancel")}
										</SendouButton>
									}
									heading={t("q:match.cancelMatch")}
									showCloseButton
								>
									<CancelMatchForm
										match={match()}
										mutation={mutations.requestCancel}
									/>
								</SendouDialog>
							)}
							<SendouButton
								variant="minimal-destructive"
								size="miniscule"
								icon={<Undo2 size={16} />}
								isPending={props.undoMapReport.pending()}
								isDisabled={!scoreIsNotZero()}
								onClick={() => {
									const mapIndex = match().mapList.findLastIndex(
										(m) => m.winnerGroupId !== null,
									);
									if (mapIndex < 0) return;
									ownChange(props.reportedCount - 1, () =>
										props.undoMapReport({ matchId: match().id, mapIndex }),
									);
								}}
							>
								{t("q:match.undoReport")}
							</SendouButton>
						</>
					}
				/>
			)}
		</Show>
	);
}

function buildSendouQSetEndingData({
	match,
	scores,
	t,
}: {
	match: SendouQMatchData["match"];
	scores: [number, number];
	t: TFunction<["q"]>;
}) {
	const completedMaps = match.mapList.filter((m) => m.winnerGroupId !== null);

	const previousMaps = completedMaps.map((map) => ({
		stageId: map.stageId,
		mode: map.mode,
		timestamp: Date.now(),
		winner:
			map.winnerGroupId === match.groupAlpha.id
				? ("ALPHA" as const)
				: ("BRAVO" as const),
		rosters: {
			alpha: match.groupAlpha.members,
			bravo: match.groupBravo.members,
		},
	}));

	return {
		teams: resolveTimelineTeams(match, t),
		score: { alpha: scores[0], bravo: scores[1] },
		maps: previousMaps,
		currentRosters: {
			alpha: match.groupAlpha.members,
			bravo: match.groupBravo.members,
		},
	};
}

/** The viewer's weapon report of the maps given, through the match's weapon report mutations. */
function useViewerWeaponReport(
	args: Accessor<{ maps: WeaponReporterMap[]; viewerUserId: number }>,
) {
	const data = useSendouQMatch();
	const reportedWeapons = useSendouQMatchReportedWeapons();

	return useMatchWeaponReport(
		() => ({
			maps: args().maps,
			pastReported: (reportedWeapons() ?? [])
				.filter((w) => w.userId === args().viewerUserId)
				.map((w) => ({ mapIndex: w.mapIndex, weaponSplId: w.weaponSplId })),
			weaponPoolIds: SendouQMatch.allMembers(data.match)
				.find((member) => member.id === args().viewerUserId)
				?.weapons?.map((weapon) => weapon.weaponSplId),
		}),
		{
			report: (report) =>
				mutations.reportWeapon({ matchId: data.match.id, ...report }),
			undo: (undo) =>
				mutations.undoWeaponReport({ matchId: data.match.id, ...undo }),
		},
	);
}
