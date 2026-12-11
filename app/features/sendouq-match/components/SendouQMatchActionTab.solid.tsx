// twin-of: SendouQMatchActionTab.tsx@ef7e6dd605e9
import type { TFunction } from "i18next";
import {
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
import { WeaponReporter } from "~/components/match-page/WeaponReporter";
import { useUser } from "~/features/auth/core/user";
import { FormField } from "~/form/FormField";
import { SendouForm } from "~/form/SendouForm";
import type { FormObjectSchema } from "~/form/types";
import { useFetcher } from "~/glue/fetcher";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useCooldown } from "~/hooks/useCooldown";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import {
	resolveGroupNames,
	resolveTimelineMaps,
	resolveTimelineTeams,
} from "../core/match-timeline";
import * as SendouQMatch from "../core/SendouQMatch";
import type { SendouQMatchLoaderData } from "../loaders/q.match.$id.server";
import {
	acceptCancelSchema,
	matchSchema,
	requestCancelSchema,
} from "../q-match-schemas";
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
	data: SendouQMatchLoaderData;
	currentMap?: { stageId: StageId; mode: ModeShort };
	ownTeamId: number | null;
	reportedCount: number;
	viewerSide: ViewerSide;
}) {
	const user = useUser();

	const match = () => props.data.match;
	const isStaffOnly = () => props.ownTeamId === null;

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
						<CancelRespondTab data={props.data} />
					</Match>
					<Match when={isLocked()}>
						<RequeueTab
							data={props.data}
							viewerSide={props.viewerSide}
							isStaffOnly={isStaffOnly()}
							awaitingConfirmation={false}
						/>
					</Match>
					<Match when={awaitingConfirmation()}>
						<RequeueTab
							data={props.data}
							viewerSide={props.viewerSide}
							isStaffOnly={isStaffOnly()}
							awaitingConfirmation={true}
						/>
					</Match>
					<Match when={props.currentMap}>
						{(currentMap) => (
							<InProgressTab
								data={props.data}
								currentMap={currentMap()}
								ownTeamId={props.ownTeamId}
								reportedCount={props.reportedCount}
								userId={loggedInUser().id}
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

function CancelRespondTab(props: { data: SendouQMatchLoaderData }) {
	const { t } = useTranslation(["q", "common"]);
	const refuseCancel = useActionSubmit(matchSchema);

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
						isDisabled={refuseCancel.state() !== "idle"}
						onClick={() => {
							refuseCancel.submit("REFUSE_CANCEL");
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
						<CancelMatchForm match={props.data.match} action="ACCEPT_CANCEL" />
					</SendouDialog>
				</div>
			</div>
		</SendouTabPanel>
	);
}

function CancelMatchForm(props: {
	match: SendouQMatchLoaderData["match"];
	action: "REQUEST_CANCEL" | "ACCEPT_CANCEL";
}) {
	const { t } = useTranslation(["q"]);

	const playerOptions = () =>
		SendouQMatch.allMembers(props.match).map((member) => ({
			value: String(member.id),
			label: () => member.username,
		}));

	const schema = (): FormObjectSchema =>
		props.action === "REQUEST_CANCEL"
			? requestCancelSchema
			: acceptCancelSchema;

	return (
		<div class="stack md">
			<p class="text-lighter text-sm">{t("q:match.cancelMatch.explanation")}</p>
			<SendouForm schema={schema()} submitButtonTestId="cancel-match-submit">
				<FormField name="nominatedUserIds" options={playerOptions()} />
				<FormField name="reason" />
			</SendouForm>
		</div>
	);
}

function RequeueTab(props: {
	data: SendouQMatchLoaderData;
	viewerSide: ViewerSide;
	isStaffOnly: boolean;
	awaitingConfirmation: boolean;
}) {
	const { t } = useTranslation(["q"]);
	const user = useUser();

	const match = () => props.data.match;
	const score = () => {
		const { alphaWins, bravoWins } = SendouQMatch.score(match());
		return { alpha: alphaWins, bravo: bravoWins };
	};
	const teams = () => resolveTimelineTeams(match(), t);
	const maps = () =>
		resolveTimelineMaps(
			match(),
			props.data.reportedWeapons,
			props.data.ingestedScoreboards,
		);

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
							<ScoreConfirmerSection data={props.data} viewerSide={null} />
						) : null}
					</div>
				}
			>
				{(viewer) => (
					<div class={styles.rematchContent}>
						{props.data.isOffSeason ? <OffSeasonRejoinSection /> : null}
						{!props.data.isOffSeason && viewer().group.matchmade ? (
							<MatchmadeRejoinSection
								data={props.data}
								viewerGroup={viewer().group}
								viewerUserId={viewer().user.id}
								awaitingConfirmation={props.awaitingConfirmation}
								isOnReporterTeam={isOnReporterTeam()}
							/>
						) : null}
						{!props.data.isOffSeason &&
						!viewer().group.matchmade &&
						(!props.awaitingConfirmation || isOnReporterTeam()) ? (
							<TrustedRejoinSection
								viewerGroup={viewer().group}
								hasJoinedNewGroup={props.data.hasJoinedNewGroup}
								someGroupMemberHasJoinedNewGroup={
									props.data.someGroupMemberHasJoinedNewGroup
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
							<ScoreConfirmerSection
								data={props.data}
								viewerSide={props.viewerSide}
							/>
						) : null}
						{isOnReporterTeam() ? <ReporterUndoSection /> : null}
						{match().isCanceled ? null : (
							<WeaponReportSection
								data={props.data}
								viewerUserId={viewer().user.id}
							/>
						)}
					</div>
				)}
			</Show>
		</SendouTabPanel>
	);
}

function WeaponReportSection(props: {
	data: SendouQMatchLoaderData;
	viewerUserId: number;
}) {
	const completedMaps = () =>
		props.data.match.mapList.filter((m) => m.winnerGroupId !== null);

	const weaponReport = useMatchWeaponReport(() => ({
		maps: completedMaps().map((m, mapIndex) => ({
			mapIndex,
			stageId: m.stageId,
			mode: m.mode,
		})),
		pastReported: props.data.reportedWeapons
			? props.data.reportedWeapons
					.filter((w) => w.userId === props.viewerUserId)
					.map((w) => ({ mapIndex: w.mapIndex, weaponSplId: w.weaponSplId }))
			: [],
		weaponPoolIds: viewerWeaponPoolIds(props.data, props.viewerUserId),
	}));

	return (
		<Show when={completedMaps().length > 0}>
			<WeaponReporter {...weaponReport} />
		</Show>
	);
}

function ScoreConfirmerSection(props: {
	data: SendouQMatchLoaderData;
	/** `null` for staff confirming on a team's behalf, who get a neutral button. */
	viewerSide: ViewerSide;
}) {
	const { t } = useTranslation(["q"]);
	const confirmScore = useActionSubmit(matchSchema);
	const disputeScore = useActionSubmit(matchSchema);
	const cooldownUntil = Date.now() + CONFIRM_COOLDOWN_MS;
	const cooldownSecondsLeft = useCooldown(() => cooldownUntil);
	const [lossArmedAt, setLossArmedAt] = createSignal<number | null>(null);
	const lossArmedSecondsLeft = useCooldown(() => {
		const armedAt = lossArmedAt();
		return typeof armedAt === "number" ? armedAt + CONFIRM_LOSS_ARMED_MS : null;
	});
	const isLossArmed = () => lossArmedSecondsLeft() > 0;
	const [hasDisputed, setHasDisputed] = createSignal(false);

	const match = () => props.data.match;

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
		confirmScore.submit("REPORT_SCORE", {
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
				isPending={confirmScore.state() !== "idle"}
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
					isPending={disputeScore.state() !== "idle"}
					onClick={() => {
						setHasDisputed(true);
						disputeScore.submit("DISPUTE_SCORE");
					}}
				>
					{t("q:match.confirmScore.wrong")}
				</SendouButton>
			)}
		</div>
	);
}

function ReporterUndoSection() {
	const { t } = useTranslation(["q"]);
	const undoReport = useActionSubmit(matchSchema);

	return (
		<div class="stack md items-center">
			<p class="text-lighter text-sm">{t("q:match.waitingForConfirmation")}</p>
			<SendouButton
				variant="outlined"
				size="small"
				isPending={undoReport.state() !== "idle"}
				onClick={() => {
					undoReport.submit("UNDO_MATCH_REPORT");
				}}
			>
				{t("q:match.undoReport")}
			</SendouButton>
		</div>
	);
}

function InProgressTab(props: {
	data: SendouQMatchLoaderData;
	currentMap: { stageId: StageId; mode: ModeShort };
	ownTeamId: number | null;
	reportedCount: number;
	userId: number;
}) {
	const { t } = useTranslation(["q", "common"]);
	const reportScore = useActionSubmit(matchSchema);
	const undoReport = useActionSubmit(matchSchema);
	const cancelFetcher = useFetcher();

	const reportedCount = createMemo(() => props.reportedCount);

	// the reported count this viewer's own last report or undo would move the match
	// to; a change to any other count came from someone else
	let expectedReportedCount: number | null = null;
	const [mapChangeCooldownUntil, setMapChangeCooldownUntil] = createSignal<
		number | null
	>(null);
	createEffect(
		reportedCount,
		(count) => {
			const changedByOthers = expectedReportedCount !== count;
			setMapChangeCooldownUntil(
				changedByOthers ? Date.now() + MAP_CHANGED_COOLDOWN_MS : null,
			);
			expectedReportedCount = null;
		},
		{ defer: true },
	);

	const isStaffOnly = () => props.ownTeamId === null;

	const match = () => props.data.match;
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

	const weaponReport = useMatchWeaponReport(() => ({
		maps: match()
			.mapList.slice(0, props.reportedCount + 1)
			.map((m, mapIndex) => ({ mapIndex, stageId: m.stageId, mode: m.mode })),
		pastReported: props.data.reportedWeapons
			? props.data.reportedWeapons
					.filter((w) => w.userId === props.userId)
					.map((w) => ({ mapIndex: w.mapIndex, weaponSplId: w.weaponSplId }))
			: [],
		weaponPoolIds: viewerWeaponPoolIds(props.data, props.userId),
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
					isSubmitting={reportScore.state() !== "idle"}
					setEnding={setEnding()}
					submitCooldownUntil={mapChangeCooldownUntil()}
					onSubmit={({ winnerId }) => {
						expectedReportedCount = props.reportedCount + 1;
						reportScore.submit("REPORT_SCORE", {
							winnerId,
							reportedCount: props.reportedCount,
						});
					}}
					secondaryAction={
						isStaffOnly() ? null : <WeaponReporter {...weaponReport} />
					}
					actionButtons={
						<>
							{isStaffOnly() ? (
								<FormWithConfirm
									fields={[["_action", "ADMIN_CANCEL"]]}
									dialogHeading={t("q:match.adminCancel.confirm")}
									submitButtonText={t("common:actions.confirm")}
									fetcher={cancelFetcher}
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
									<CancelMatchForm match={match()} action="REQUEST_CANCEL" />
								</SendouDialog>
							)}
							<SendouButton
								variant="minimal-destructive"
								size="miniscule"
								icon={<Undo2 size={16} />}
								isPending={undoReport.state() !== "idle"}
								isDisabled={!scoreIsNotZero()}
								onClick={() => {
									const mapIndex = match().mapList.findLastIndex(
										(m) => m.winnerGroupId !== null,
									);
									if (mapIndex < 0) return;
									expectedReportedCount = props.reportedCount - 1;
									undoReport.submit("UNDO_MAP_REPORT", { mapIndex });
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
	match: SendouQMatchLoaderData["match"];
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

function viewerWeaponPoolIds(
	data: SendouQMatchLoaderData,
	viewerUserId: number,
) {
	return [...data.match.groupAlpha.members, ...data.match.groupBravo.members]
		.find((member) => member.id === viewerUserId)
		?.weapons?.map((weapon) => weapon.weaponSplId);
}
