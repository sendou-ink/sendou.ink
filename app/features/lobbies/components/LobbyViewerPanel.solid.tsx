// twin-of: LobbyViewerPanel.tsx@2b5018ce5fd4
import { differenceInSeconds } from "date-fns";
import { Show } from "solid-js";
import { ActionButton } from "~/components/ActionButton";
import { FriendCodePopover } from "~/components/FriendCodePopover";
import { LogOut } from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import { formatMinutesSeconds } from "~/utils/duration";
import type { LobbyLoaderData } from "../loaders/lobbies.$id.server";
import { PLAYERS_PER_SET } from "../lobbies-constants";
import { useLobbyView } from "../lobbies-hooks";
import { lobbyActionSchema } from "../lobbies-schemas";
import styles from "./LobbyViewerPanel.module.css";

type LoggedInUser = NonNullable<ReturnType<ReturnType<typeof useUser>>>;
type Viewer = NonNullable<LobbyLoaderData["viewer"]>;

/** What the viewer's standing in the lobby is and what they can do about it: sign up (or apply), check in, confirm, leave. Hidden while they play a set, its Action tab has their options then. */
export function LobbyViewerPanel() {
	const user = useUser();
	const { data } = useLobbyView();

	const shownUser = () =>
		data.status === "ENDED" || data.viewer?.isPlayingUnfinishedSet
			? undefined
			: user();

	return (
		<Show when={shownUser()}>
			{(loggedInUser) => (
				<Show
					when={data.viewer}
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
	const { data } = useLobbyView();

	return (
		<div class={styles.root}>
			<div class={styles.text} data-testid="lobby-viewer-status">
				{data.lobby.isViewerKicked
					? t("lobbies:viewer.kicked")
					: data.lobby.viewerApplication === "DENIED"
						? t("lobbies:viewer.applicationDeclined")
						: data.lobby.viewerApplication === "PENDING"
							? t("lobbies:viewer.applied")
							: !props.user.friendCode
								? t("lobbies:viewer.friendCodeNeeded")
								: data.lobby.isApplicationRequired
									? t("lobbies:viewer.notApplied")
									: t("lobbies:viewer.notSignedUp")}
			</div>
			{!props.user.friendCode &&
			!data.lobby.isViewerKicked &&
			!data.lobby.viewerApplication ? (
				<FriendCodePopover size="small" />
			) : null}
			{data.viewerActions.SIGN_UP ? (
				<div class={styles.buttons}>
					<ActionButton
						schema={lobbyActionSchema}
						action="SIGN_UP"
						size="small"
						testId={
							data.lobby.isApplicationRequired
								? "lobby-apply-button"
								: "lobby-sign-up-button"
						}
					>
						{data.lobby.isApplicationRequired
							? t("common:actions.apply")
							: t("lobbies:actions.signUp")}
					</ActionButton>
				</div>
			) : null}
			{data.lobby.viewerApplication === "PENDING" ? (
				<div class={styles.buttons}>
					<ActionButton
						schema={lobbyActionSchema}
						action="WITHDRAW_APPLICATION"
						size="small"
						variant="outlined-destructive"
						testId="lobby-withdraw-application-button"
					>
						{t("lobbies:actions.withdrawApplication")}
					</ActionButton>
				</div>
			) : null}
		</div>
	);
}

function ParticipantPanel(props: { viewer: Viewer }) {
	const { t } = useTranslation(["lobbies", "common"]);
	const { data } = useLobbyView();

	const openReadyCheck = () =>
		props.viewer.status === "IN_ROOM" ? undefined : data.readyChecks.at(0);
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
					<ActionButton
						schema={lobbyActionSchema}
						action="CONFIRM_READY"
						size="small"
						testId="lobby-confirm-ready-button"
					>
						{t("lobbies:actions.ready")}
					</ActionButton>
				) : null}
				{data.viewerActions.CHECK_IN && !openReadyCheck() ? (
					<ActionButton
						schema={lobbyActionSchema}
						action="CHECK_IN"
						size="small"
						testId="lobby-check-in-button"
					>
						{t("lobbies:actions.checkIn")}
					</ActionButton>
				) : null}
				<ActionButton
					schema={lobbyActionSchema}
					action="LEAVE"
					size="small"
					variant="outlined-destructive"
					icon={<LogOut />}
					testId="lobby-leave-button"
					confirm={{
						dialogHeading: t("lobbies:leave.heading"),
						submitButtonText: t("lobbies:actions.leave"),
						submitButtonVariant: "destructive",
					}}
				>
					{t("lobbies:actions.leave")}
				</ActionButton>
			</div>
		</div>
	);
}

function ViewerStatusText() {
	const { t } = useTranslation(["lobbies"]);
	const { data, waitlist, hasStarted } = useLobbyView();

	const text = () => {
		const viewer = data.viewer;
		if (!viewer) return null;

		switch (viewer.status) {
			case "REGISTERED":
				return data.isCheckInOpen
					? t("lobbies:viewer.checkInNow")
					: t("lobbies:viewer.registered");
			case "WAITLISTED": {
				const position = waitlist().findIndex((p) => p.id === viewer.id) + 1;

				return t("lobbies:viewer.waitlisted", { position });
			}
			case "CHECKED_IN":
				if (data.status === "UPCOMING" || data.status === "CHECK_IN") {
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
	check: LobbyLoaderData["readyChecks"][number];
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
