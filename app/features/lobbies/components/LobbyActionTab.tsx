import { type Accessor, createMemo, createSignal, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouMenu, SendouMenuItem } from "~/components/elements/Menu";
import { SendouTabPanel } from "~/components/elements/Tabs";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import {
	DoorClosed,
	DoorOpen,
	Flag,
	MoreHorizontal,
	Undo2,
} from "~/components/icons/lucide";
import { MatchActionTab } from "~/components/match-page/MatchActionTab";
import { TAB_KEYS } from "~/components/match-page/MatchTabs";
import { MatchTimeline } from "~/components/match-page/MatchTimeline";
import { useMatchWeaponReport } from "~/components/match-page/useMatchWeaponReport";
import { WeaponReporter } from "~/components/match-page/WeaponReporter";
import { cooldownsPersisted } from "~/features/chat/chat-persisted";
import * as Cooldowns from "~/features/chat/core/Cooldowns";
import { useCooldown } from "~/hooks/useCooldown";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasPermission } from "~/modules/permissions/hooks";
import { usePersistedState } from "~/modules/persisted-state/hooks";
import * as mutations from "../api/lobby-mutations";
import * as LobbySet from "../core/LobbySet";
import {
	DROP_AFTER_SET_COOLDOWN_KEY,
	DROP_AFTER_SET_COOLDOWN_MS,
	LOBBY_SIDE_TEAM_ID,
	type LobbySide,
} from "../lobbies-constants";
import { type LobbySetData, useLobbyView } from "../lobbies-hooks";
import styles from "./LobbyActionTab.module.css";
import { usersOf } from "./LobbyMatchBanner";
import { LobbyRolledWeapons } from "./LobbyRolledWeapons";

/** Reporting the maps of the viewer's set, then confirming (or undoing) its result, and leaving the lobby after or during it. */
export function LobbyActionTab() {
	const { currentSet, viewerSide } = useLobbyView();

	return (
		<Show when={currentSet()}>
			{(set) => (
				<Show when={viewerSide()}>
					{(side) => (
						<Show
							when={LobbySet.status(set()) === "REPORTING"}
							fallback={<ConfirmationTab set={set()} viewerSide={side()} />}
						>
							<ReportingTab set={set()} viewerSide={side()} />
						</Show>
					)}
				</Show>
			)}
		</Show>
	);
}

function ReportingTab(props: { set: LobbySetData; viewerSide: LobbySide }) {
	const { t } = useTranslation(["lobbies", "q"]);
	const { lobbyRef } = useLobbyView();
	const reportMap = useMutation(mutations.reportMap);
	const undoReport = useMutation(mutations.undoMapReport);
	const weaponReport = useLobbyWeaponReport(() => props.set);
	const teams = useSideTeams();

	const currentGame = () =>
		props.set.games[LobbySet.currentGameIndex(props.set)!];
	const reportedCount = createMemo(() => LobbySet.reportedCount(props.set));
	const score = () => LobbySet.score(props.set);

	const sideOfTeamId = (teamId: number): LobbySide =>
		teamId === LOBBY_SIDE_TEAM_ID.ALPHA ? "ALPHA" : "BRAVO";

	const setEndingTeamIds = () => {
		const { alpha, bravo, mapsToWin } = score();

		return [
			...(alpha + 1 === mapsToWin ? [LOBBY_SIDE_TEAM_ID.ALPHA] : []),
			...(bravo + 1 === mapsToWin ? [LOBBY_SIDE_TEAM_ID.BRAVO] : []),
		];
	};
	const rosters = () => ({
		alpha: usersOf(props.set, "ALPHA"),
		bravo: usersOf(props.set, "BRAVO"),
	});

	return (
		// keyed so a reported map resets the selection
		<Show when={String(reportedCount())} keyed>
			{(_reportedCountKey) => (
				<MatchActionTab
					teams={[teams().ALPHA, teams().BRAVO]}
					ownTeamId={LOBBY_SIDE_TEAM_ID[props.viewerSide]}
					stageId={currentGame().stageId}
					mode={currentGame().mode}
					withKo={false}
					isSubmitting={reportMap.pending()}
					setEnding={
						setEndingTeamIds().length > 0
							? {
									teams: {
										alpha: { name: teams().ALPHA.name },
										bravo: { name: teams().BRAVO.name },
									},
									score: { alpha: score().alpha, bravo: score().bravo },
									maps: props.set.games
										.filter((game) => game.winnerSide !== null)
										.map((game) => ({
											stageId: game.stageId,
											mode: game.mode,
											timestamp: Date.now(),
											winner: game.winnerSide!,
											rosters: rosters(),
										})),
									currentRosters: rosters(),
									setEndingTeamIds: setEndingTeamIds(),
								}
							: undefined
					}
					onSubmit={({ winnerId }) =>
						reportMap({
							...lobbyRef(),
							setId: props.set.id,
							winnerSide: sideOfTeamId(winnerId),
							reportedCount: reportedCount(),
						})
					}
					besideSubmit={
						props.set.rolledWeapons
							? [
									<LobbyRolledWeapons
										weapons={props.set.rolledWeapons.ALPHA}
										isOwnTeam={props.viewerSide === "ALPHA"}
										narrowLabel={t("lobbies:side.ALPHA")}
									/>,
									<LobbyRolledWeapons
										weapons={props.set.rolledWeapons.BRAVO}
										isOwnTeam={props.viewerSide === "BRAVO"}
										narrowLabel={t("lobbies:side.BRAVO")}
									/>,
								]
							: undefined
					}
					secondaryAction={<WeaponReporter {...weaponReport} />}
					actionButtons={
						<>
							<SendouButton
								variant="minimal-destructive"
								size="miniscule"
								icon={<Undo2 size={16} />}
								isPending={undoReport.pending()}
								isDisabled={reportedCount() === 0}
								onClick={() =>
									undoReport({
										...lobbyRef(),
										setId: props.set.id,
										reportedCount: reportedCount(),
									})
								}
							>
								{t("q:match.undoReport")}
							</SendouButton>
							<LeaveActions set={props.set} />
						</>
					}
				/>
			)}
		</Show>
	);
}

function ConfirmationTab(props: { set: LobbySetData; viewerSide: LobbySide }) {
	const { t } = useTranslation(["lobbies", "q", "common"]);
	const { data, lobbyRef } = useLobbyView();
	const confirmSet = useMutation(mutations.confirmSet);
	const disputeSet = useMutation(mutations.disputeSet);
	const undoReport = useMutation(mutations.undoMapReport);
	const hostConfirmSet = useMutation(mutations.hostConfirmSet);
	const weaponReport = useLobbyWeaponReport(() => props.set);
	const teams = useSideTeams();
	const isHost = useHasPermission(() => data().lobby, "MANAGE");

	const viewerId = () => data().viewer?.id ?? -1;
	const score = () => LobbySet.score(props.set);
	const winner = () => LobbySet.winnerSide(props.set);
	const ownScore = () =>
		props.viewerSide === "ALPHA"
			? `${score().alpha}-${score().bravo}`
			: `${score().bravo}-${score().alpha}`;
	const isDisputed = () => LobbySet.status(props.set) === "DISPUTED";
	const canConfirm = () => LobbySet.canConfirm(props.set, viewerId());
	const canUndo = () =>
		LobbySet.canUndo(props.set, viewerId(), { isHost: isHost() });
	const canHostConfirm = () => isHost() && isDisputed() && !canConfirm();
	const shownResult = () => LobbySet.shownResult(props.set);

	return (
		<SendouTabPanel id={TAB_KEYS.ACTION}>
			<div class={styles.confirmation}>
				<MatchTimeline
					compact
					teams={{
						alpha: { name: teams().ALPHA.name },
						bravo: { name: teams().BRAVO.name },
					}}
					score={{ alpha: score().alpha, bravo: score().bravo }}
					maps={[]}
				/>
				{isDisputed() ? (
					<p class="text-warning text-sm text-center">
						{t("lobbies:confirm.disputed")}
					</p>
				) : null}
				{canConfirm() ? (
					<p class="text-lighter text-xs text-center">
						{t("q:match.confirmScore.check")}
					</p>
				) : null}
				{LobbySet.canUndo(props.set, viewerId()) && !isDisputed() ? (
					<p class="text-lighter text-sm text-center">
						{t("q:match.waitingForConfirmation")}
					</p>
				) : null}
				<div class="stack horizontal sm justify-center flex-wrap">
					{canConfirm() ? (
						<SendouButton
							variant={
								winner() === props.viewerSide ? "success" : "destructive"
							}
							isPending={confirmSet.pending()}
							onClick={() =>
								confirmSet({
									...lobbyRef(),
									setId: props.set.id,
									...shownResult(),
								})
							}
							testId="lobby-confirm-set-button"
						>
							{winner() === props.viewerSide
								? t("q:match.confirmScore.win", { score: ownScore() })
								: t("q:match.confirmScore.loss", { score: ownScore() })}
						</SendouButton>
					) : null}
					{canUndo() ? (
						<SendouButton
							variant="outlined"
							isPending={undoReport.pending()}
							onClick={() =>
								undoReport({
									...lobbyRef(),
									setId: props.set.id,
									reportedCount: LobbySet.reportedCount(props.set),
								})
							}
						>
							{t("q:match.undoReport")}
						</SendouButton>
					) : null}
					{canHostConfirm() ? (
						<FormWithConfirm
							dialogHeading={t("lobbies:hostDispute.heading", {
								side: t(`lobbies:side.${winner()!}`),
								score:
									winner() === "ALPHA"
										? `${score().alpha}-${score().bravo}`
										: `${score().bravo}-${score().alpha}`,
							})}
							description={t("lobbies:hostDispute.explanation")}
							submitButtonText={t("common:actions.confirm")}
							onConfirm={() =>
								void hostConfirmSet({
									...lobbyRef(),
									setId: props.set.id,
									...shownResult(),
								})
							}
						>
							<SendouButton
								isPending={hostConfirmSet.pending()}
								testId="lobby-host-confirm-set-button"
							>
								{t("lobbies:hostDispute.confirm")}
							</SendouButton>
						</FormWithConfirm>
					) : null}
				</div>
				{LobbySet.canDispute(props.set, viewerId()) ? (
					<div class="stack items-center">
						<SendouButton
							variant="minimal-destructive"
							size="small"
							isPending={disputeSet.pending()}
							onClick={() =>
								disputeSet({
									...lobbyRef(),
									setId: props.set.id,
									...shownResult(),
								})
							}
						>
							{t("q:match.confirmScore.wrong")}
						</SendouButton>
					</div>
				) : null}
				<div class="stack horizontal sm justify-center items-center">
					<LeaveActions set={props.set} />
				</div>
				<WeaponReporter {...weaponReport} />
			</div>
		</SendouTabPanel>
	);
}

function LeaveActions(props: { set: LobbySetData }) {
	const { t } = useTranslation(["lobbies"]);
	const { data, lobbyRef } = useLobbyView();
	const toggleDropAfterSet = useMutation(mutations.toggleDropAfterSet);
	const isDroppingAfterSet = () => data().viewer?.isDroppingAfterSet ?? false;
	const [cooldowns] = usePersistedState(cooldownsPersisted);
	const cooldownSecondsLeft = useCooldown(
		() => cooldowns()[DROP_AFTER_SET_COOLDOWN_KEY] ?? null,
	);
	const isOnCooldown = () => !isDroppingAfterSet() && cooldownSecondsLeft() > 0;

	return (
		<>
			<SendouButton
				size="miniscule"
				variant="minimal"
				icon={
					isDroppingAfterSet() ? (
						<DoorClosed size={16} />
					) : (
						<DoorOpen size={16} />
					)
				}
				testId="lobby-drop-after-set-button"
				isDisabled={isOnCooldown()}
				isPending={toggleDropAfterSet.pending()}
				onClick={() => {
					if (isDroppingAfterSet()) {
						Cooldowns.start(
							[DROP_AFTER_SET_COOLDOWN_KEY],
							DROP_AFTER_SET_COOLDOWN_MS,
						);
					}
					void toggleDropAfterSet(lobbyRef());
				}}
			>
				{isDroppingAfterSet()
					? t("lobbies:actions.stayAfterSet")
					: isOnCooldown()
						? t("lobbies:actions.dropAfterSetCooldown", {
								seconds: cooldownSecondsLeft(),
							})
						: t("lobbies:actions.dropAfterSet")}
			</SendouButton>
			<LeaveNowMenu isForfeiting={LobbySet.reportedCount(props.set) > 0} />
		</>
	);
}

/** Menu with the viewer's option to leave mid-set, kept out of sight so it isn't pressed by accident. */
function LeaveNowMenu(props: { isForfeiting: boolean }) {
	const { t } = useTranslation(["lobbies"]);
	const [isConfirming, setIsConfirming] = createSignal(false);
	const { lobbyRef } = useLobbyView();
	const leave = useMutation(mutations.leave);

	const leaveNowText = () =>
		props.isForfeiting
			? t("lobbies:actions.leaveNowForfeit")
			: t("lobbies:actions.leaveNowCallOff");

	return (
		<>
			<SendouMenu
				trigger={
					<SendouButton
						size="miniscule"
						variant="minimal"
						icon={<MoreHorizontal size={16} />}
						aria-label="More actions"
						testId="lobby-viewer-menu-button"
					/>
				}
			>
				<SendouMenuItem
					icon={<Flag />}
					isDestructive
					onAction={() => setIsConfirming(true)}
					data-testid="lobby-leave-now-menu-item"
				>
					{leaveNowText()}
				</SendouMenuItem>
			</SendouMenu>
			<FormWithConfirm
				isOpen={isConfirming()}
				onOpenChange={setIsConfirming}
				dialogHeading={
					props.isForfeiting
						? t("lobbies:leave.forfeitHeading")
						: t("lobbies:leave.heading")
				}
				description={
					props.isForfeiting
						? t("lobbies:leave.forfeitWarning")
						: t("lobbies:leave.callOffWarning")
				}
				submitButtonText={leaveNowText()}
				onConfirm={() => void leave(lobbyRef())}
			/>
		</>
	);
}

function useSideTeams() {
	const { t } = useTranslation(["lobbies"]);

	return () => ({
		ALPHA: { id: LOBBY_SIDE_TEAM_ID.ALPHA, name: t("lobbies:side.ALPHA") },
		BRAVO: { id: LOBBY_SIDE_TEAM_ID.BRAVO, name: t("lobbies:side.BRAVO") },
	});
}

function useLobbyWeaponReport(set: Accessor<LobbySetData>) {
	const { data, weapons, lobbyRef } = useLobbyView();

	return useMatchWeaponReport(
		() => {
			const viewerId = data().viewer?.id;
			const playableCount = Math.min(
				set().games.length,
				LobbySet.reportedCount(set()) + (LobbySet.winnerSide(set()) ? 0 : 1),
			);

			return {
				maps: set()
					.games.slice(0, playableCount)
					.map((game) => ({
						mapIndex: game.index,
						stageId: game.stageId,
						mode: game.mode,
					})),
				pastReported: weapons()
					.reportedWeapons.filter(
						(weapon) =>
							weapon.lobbySetId === set().id && weapon.userId === viewerId,
					)
					.map((weapon) => ({
						mapIndex: weapon.mapIndex,
						weaponSplId: weapon.weaponSplId,
					})),
				weaponPoolIds: data().viewer?.weaponPool,
			};
		},
		{
			report: (report) => mutations.reportWeapon({ ...lobbyRef(), ...report }),
			undo: (undo) => mutations.undoWeaponReport({ ...lobbyRef(), ...undo }),
		},
	);
}
