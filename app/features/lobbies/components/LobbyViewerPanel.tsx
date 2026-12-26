import { differenceInSeconds } from "date-fns";
import { Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { FriendCodePopover } from "~/components/FriendCodePopover";
import { LogOut } from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import { formatMinutesSeconds } from "~/utils/duration";
import * as mutations from "../api/lobby-mutations";
import type { LobbyData } from "../api/lobby-queries";
import { PLAYERS_PER_SET } from "../lobbies-constants";
import { useLobbyView } from "../lobbies-hooks";
import styles from "./LobbyViewerPanel.module.css";

type LoggedInUser = NonNullable<ReturnType<ReturnType<typeof useUser>>>;
type Viewer = NonNullable<LobbyData["viewer"]>;

/** What the viewer's standing in the lobby is and what they can do about it: sign up (or apply), check in, confirm, leave. Hidden while they play a set, its Action tab has their options then. */
export function LobbyViewerPanel() {
	const user = useUser();
	const { data } = useLobbyView();

	const shownUser = () =>
		data().status === "ENDED" || data().viewer?.isPlayingUnfinishedSet
			? undefined
			: user();

	return (
		<Show when={shownUser()}>
			{(loggedInUser) => (
				<Show
					when={data().viewer}
					fallback={<NonParticipantPanel user={loggedInUser()} />}
				>
					{(viewer) => <ParticipantPanel viewer={viewer()} />}
				</Show>
			)}
		</Show>
	);
}

function NonParticipantPanel(props: { user: LoggedInUser }) {
	const { t } = useTranslation(["lobbies", "common"]);
	const { data, lobbyRef } = useLobbyView();
	const signUp = useMutation(mutations.signUp);
	const withdrawApplication = useMutation(mutations.withdrawApplication);

	return (
		<div class={styles.root}>
			<div class={styles.text} data-testid="lobby-viewer-status">
				{data().lobby.isViewerKicked
					? t("lobbies:viewer.kicked")
					: data().lobby.viewerApplication === "DENIED"
						? t("lobbies:viewer.applicationDeclined")
						: data().lobby.viewerApplication === "PENDING"
							? t("lobbies:viewer.applied")
							: !props.user.friendCode
								? t("lobbies:viewer.friendCodeNeeded")
								: data().lobby.isApplicationRequired
									? t("lobbies:viewer.notApplied")
									: t("lobbies:viewer.notSignedUp")}
			</div>
			{!props.user.friendCode &&
			!data().lobby.isViewerKicked &&
			!data().lobby.viewerApplication ? (
				<FriendCodePopover size="small" />
			) : null}
			{data().viewerActions.SIGN_UP ? (
				<div class={styles.buttons}>
					<SendouButton
						size="small"
						isPending={signUp.pending()}
						onClick={() => signUp(lobbyRef())}
						testId={
							data().lobby.isApplicationRequired
								? "lobby-apply-button"
								: "lobby-sign-up-button"
						}
					>
						{data().lobby.isApplicationRequired
							? t("common:actions.apply")
							: t("lobbies:actions.signUp")}
					</SendouButton>
				</div>
			) : null}
			{data().lobby.viewerApplication === "PENDING" ? (
				<div class={styles.buttons}>
					<SendouButton
						size="small"
						variant="outlined-destructive"
						isPending={withdrawApplication.pending()}
						onClick={() => withdrawApplication(lobbyRef())}
						testId="lobby-withdraw-application-button"
					>
						{t("lobbies:actions.withdrawApplication")}
					</SendouButton>
				</div>
			) : null}
		</div>
	);
}

function ParticipantPanel(props: { viewer: Viewer }) {
	const { t } = useTranslation(["lobbies", "common"]);
	const { data, lobbyRef } = useLobbyView();
	const confirmReady = useMutation(mutations.confirmReady);
	const checkIn = useMutation(mutations.checkIn);
	const leave = useMutation(mutations.leave);

	const openReadyCheck = () =>
		props.viewer.status === "IN_ROOM" ? undefined : data().readyChecks.at(0);
	const hasConfirmedReady = () =>
		openReadyCheck()?.users.some(
			(checkUser) =>
				checkUser.userId === props.viewer.id && checkUser.confirmedAt !== null,
		) ?? false;

	return (
		<div class={styles.root}>
			<div class={styles.text} data-testid="lobby-viewer-status">
				<Show when={openReadyCheck()} fallback={<ViewerStatusText />}>
					{(check) => (
						<ReadyCheckText
							check={check()}
							hasConfirmed={hasConfirmedReady()}
						/>
					)}
				</Show>
			</div>
			<div class={styles.buttons}>
				{openReadyCheck() && !hasConfirmedReady() ? (
					<SendouButton
						size="small"
						isPending={confirmReady.pending()}
						onClick={() => confirmReady(lobbyRef())}
						testId="lobby-confirm-ready-button"
					>
						{t("lobbies:actions.ready")}
					</SendouButton>
				) : null}
				{data().viewerActions.CHECK_IN && !openReadyCheck() ? (
					<SendouButton
						size="small"
						isPending={checkIn.pending()}
						onClick={() => checkIn(lobbyRef())}
						testId="lobby-check-in-button"
					>
						{t("lobbies:actions.checkIn")}
					</SendouButton>
				) : null}
				<FormWithConfirm
					dialogHeading={t("lobbies:leave.heading")}
					submitButtonText={t("lobbies:actions.leave")}
					submitButtonVariant="destructive"
					onConfirm={() => void leave(lobbyRef())}
				>
					<SendouButton
						size="small"
						variant="outlined-destructive"
						icon={<LogOut />}
						isPending={leave.pending()}
						testId="lobby-leave-button"
					>
						{t("lobbies:actions.leave")}
					</SendouButton>
				</FormWithConfirm>
			</div>
		</div>
	);
}

function ViewerStatusText() {
	const { t } = useTranslation(["lobbies"]);
	const { data, waitlist, hasStarted } = useLobbyView();

	const text = () => {
		const viewer = data().viewer;
		if (!viewer) return null;

		switch (viewer.status) {
			case "REGISTERED":
				return data().isCheckInOpen
					? t("lobbies:viewer.checkInNow")
					: t("lobbies:viewer.registered");
			case "WAITLISTED": {
				const position = waitlist().findIndex((p) => p.id === viewer.id) + 1;

				return t("lobbies:viewer.waitlisted", { position });
			}
			case "CHECKED_IN":
				if (data().status === "UPCOMING" || data().status === "CHECK_IN") {
					return t("lobbies:viewer.checkedIn");
				}
				return hasStarted()
					? t("lobbies:viewer.waitingForSpot")
					: t("lobbies:viewer.waitingForCheckIns", { count: PLAYERS_PER_SET });
			case "IN_ROOM": {
				if (viewer.isSittingOut) {
					return t("lobbies:viewer.sittingOut");
				}
				if (viewer.side === null) {
					return t("lobbies:viewer.spectating");
				}
				return t("lobbies:viewer.inRoom");
			}
		}
	};

	return <>{text()}</>;
}

/** Tells the viewer waiting for a spot that one opened up and how long their priority lasts. */
function ReadyCheckText(props: {
	check: LobbyData["readyChecks"][number];
	hasConfirmed: boolean;
}) {
	const { t } = useTranslation(["lobbies"]);

	return (
		<div class="stack xxxs" data-testid="lobby-ready-check">
			<div>
				{props.hasConfirmed
					? t("lobbies:readyCheck.confirmed")
					: t("lobbies:readyCheck.slot")}
			</div>
			<PriorityCountdown endsAt={props.check.expiresAt} />
		</div>
	);
}

function PriorityCountdown(props: { endsAt: number }) {
	const { t } = useTranslation(["lobbies"]);
	const now = useAutoRerender("second");

	const secondsLeft = () =>
		Math.max(
			0,
			differenceInSeconds(databaseTimestampToDate(props.endsAt), now()),
		);

	return (
		<div
			class={[styles.countdown, "text-lighter text-xs font-body"]}
			data-testid="lobby-ready-check-countdown"
		>
			{secondsLeft() > 0
				? t("lobbies:readyCheck.priorityEndsIn", {
						time: formatMinutesSeconds(secondsLeft()),
					})
				: t("lobbies:readyCheck.firstComeFirstServed")}
		</div>
	);
}
