/**
 * Lobby status over time (upcoming, check-in, pending, active, ended), when check-in opens, when an idle lobby closes,
 * who takes over as host and what the viewer may do on the lobby page.
 */
import {
	AUTO_CLOSE_MINUTES,
	CHECK_IN_LEAD_MINUTES,
	type LobbyApplicationState,
	type LobbyParticipantStatus,
	PLAYERS_PER_SET,
} from "../lobbies-constants";
import * as LobbySet from "./LobbySet";

/**
 * - `UPCOMING`: before check-in opens, people sign up
 * - `CHECK_IN`: check-in is open, the lobby starts at its start time
 * - `PENDING`: started but no set is being played (fewer than 8 in the room)
 * - `ACTIVE`: a set is being played
 * - `ENDED`: ended by the host or closed for inactivity
 */
export type LobbyStatus =
	| "UPCOMING"
	| "CHECK_IN"
	| "PENDING"
	| "ACTIVE"
	| "ENDED";

/**
 * Current status of the lobby, see {@link LobbyStatus}. Callers go through {@link statusAndCheckIn}.
 * @internal
 */
export function status({
	lobby,
	isPlaying,
	isCheckInOpen: checkInOpen,
	now,
}: {
	lobby: { startsAt: Temporal.Instant; endedAt: Temporal.Instant | null };
	/** The room's latest set is unfinished */
	isPlaying: boolean;
	/** See {@link isCheckInOpen} */
	isCheckInOpen: boolean;
	now: Temporal.Instant;
}): LobbyStatus {
	if (lobby.endedAt !== null) return "ENDED";
	if (Temporal.Instant.compare(now, lobby.startsAt) < 0)
		return checkInOpen ? "CHECK_IN" : "UPCOMING";

	return isPlaying ? "ACTIVE" : "PENDING";
}

/**
 * Whether check-in is open: once enough for a set have signed up and the start is at most some minutes away
 * (or past). Stays open after it has opened, even if people leave.
 */
export function isCheckInOpen({
	lobby,
	participants,
	now,
}: {
	lobby: {
		startsAt: Temporal.Instant;
		checkInOpenedAt: Temporal.Instant | null;
	};
	participants: Array<{ status: LobbyParticipantStatus }>;
	now: Temporal.Instant;
}) {
	if (lobby.checkInOpenedAt !== null) return true;

	return (
		Temporal.Instant.compare(now, checkInOpensAt(lobby.startsAt)) >= 0 &&
		signedUpCount(participants) >= PLAYERS_PER_SET
	);
}

/** The lobby's {@link status} together with the {@link isCheckInOpen} it's derived from. */
export function statusAndCheckIn({
	lobby,
	participants,
	isPlaying,
	now,
}: {
	lobby: {
		startsAt: Temporal.Instant;
		endedAt: Temporal.Instant | null;
		checkInOpenedAt: Temporal.Instant | null;
	};
	participants: Array<{ status: LobbyParticipantStatus }>;
	/** The room's latest set is unfinished */
	isPlaying: boolean;
	now: Temporal.Instant;
}) {
	const checkInOpen = isCheckInOpen({ lobby, participants, now });

	return {
		status: status({ lobby, isPlaying, isCheckInOpen: checkInOpen, now }),
		isCheckInOpen: checkInOpen,
	};
}

/** Earliest check-in can open: some minutes before the start, if enough have signed up by then. */
export function checkInOpensAt(startsAt: Temporal.Instant) {
	return startsAt.subtract({ minutes: CHECK_IN_LEAD_MINUTES });
}

/**
 * When the status next changes by the clock alone: check-in opening (if enough have signed up already), then the
 * start. `null` once started.
 */
export function nextStatusChangeAt({
	status: lobbyStatus,
	startsAt,
	participants,
}: {
	status: LobbyStatus;
	startsAt: Temporal.Instant;
	participants: Array<{ status: LobbyParticipantStatus }>;
}) {
	if (
		lobbyStatus === "UPCOMING" &&
		signedUpCount(participants) >= PLAYERS_PER_SET
	) {
		return checkInOpensAt(startsAt);
	}
	if (lobbyStatus === "UPCOMING" || lobbyStatus === "CHECK_IN") return startsAt;

	return null;
}

/** Whether a lobby has gone long enough without anything happening to be closed. */
export function isAutoCloseDue({
	status: lobbyStatus,
	lastActivityAt,
	pendingSince,
	now,
}: {
	status: LobbyStatus;
	/** Latest map reported or set started */
	lastActivityAt: Temporal.Instant | null;
	pendingSince: Temporal.Instant | null;
	now: Temporal.Instant;
}) {
	const closesIdleSince = now.subtract({ minutes: AUTO_CLOSE_MINUTES });

	if (lobbyStatus === "ACTIVE") {
		return (
			lastActivityAt !== null &&
			Temporal.Instant.compare(lastActivityAt, closesIdleSince) <= 0
		);
	}
	if (lobbyStatus === "PENDING") {
		return (
			pendingSince !== null &&
			Temporal.Instant.compare(pendingSince, closesIdleSince) <= 0
		);
	}

	return false;
}

export function nextHost<
	T extends { userId: number; joinedAt: Temporal.Instant },
>(participants: T[]): number | null {
	const [first] = participants.toSorted(
		(a, b) =>
			Temporal.Instant.compare(a.joinedAt, b.joinedAt) || a.userId - b.userId,
	);

	return first?.userId ?? null;
}

/** What the viewer may do on the lobby page, see {@link viewerState}. */
export interface ViewerActions {
	/** Sign up, or apply to a lobby requiring it */
	SIGN_UP: boolean;
	CHECK_IN: boolean;
	/** Leave the lobby right away, forfeiting a set being played */
	LEAVE: boolean;
	/** Toggle leaving once the set being played is confirmed */
	DROP_AFTER_SET: boolean;
}

/**
 * The lobby's status and what the viewer may do in it right now, the one place the lobby page and its mutations decide
 * the viewer's gates from. `side` is the viewer's side of the set being played while in the room.
 */
export function viewerState({
	lobby,
	sets,
	viewer,
	hasFriendCode,
	now,
}: {
	lobby: {
		startsAt: Temporal.Instant;
		endedAt: Temporal.Instant | null;
		checkInOpenedAt: Temporal.Instant | null;
		roomSize: number;
		participants: Array<{ status: LobbyParticipantStatus }>;
		isViewerKicked: boolean;
		/** The viewer's application to the lobby, while it requires applying */
		viewerApplication: LobbyApplicationState | null;
	};
	/** The lobby's sets, oldest first */
	sets: LobbySet.SetLike[];
	/** The viewer as a participant of the lobby, `null` if they aren't one */
	viewer: { id: number; status: LobbyParticipantStatus } | null;
	hasFriendCode: boolean;
	now: Temporal.Instant;
}) {
	const latestSet = sets.at(-1) ?? null;
	const isPlaying = latestSet !== null && !LobbySet.isFinished(latestSet);
	const { status: lobbyStatus, isCheckInOpen: checkInOpen } = statusAndCheckIn({
		lobby,
		participants: lobby.participants,
		isPlaying,
		now,
	});

	const side =
		latestSet && viewer?.status === "IN_ROOM"
			? LobbySet.sideOf(latestSet, viewer.id)
			: null;
	const isPlayingUnfinishedSet = isPlaying && side !== null;

	return {
		status: lobbyStatus,
		isCheckInOpen: checkInOpen,
		side,
		isPlayingUnfinishedSet,
		actions: viewerActions({
			status: lobbyStatus,
			viewer,
			isPlayingUnfinishedSet,
			hasFriendCode,
			isKicked: lobby.isViewerKicked,
			application: lobby.viewerApplication,
			isCheckInOpen: checkInOpen,
			activeCount: activeCount(lobby.participants),
			roomSize: lobby.roomSize,
			now,
			startsAt: lobby.startsAt,
		}),
	};
}

/**
 * What the viewer may do in the lobby right now. Callers go through {@link viewerState}.
 * @internal
 */
export function viewerActions({
	status: lobbyStatus,
	viewer,
	isPlayingUnfinishedSet,
	hasFriendCode,
	isKicked,
	application,
	isCheckInOpen: checkInOpen,
	activeCount: presentCount,
	roomSize,
	now,
	startsAt,
}: {
	status: LobbyStatus;
	viewer: { status: LobbyParticipantStatus } | null;
	isPlayingUnfinishedSet: boolean;
	hasFriendCode: boolean;
	isKicked: boolean;
	/** The viewer's application to the lobby, while it requires applying */
	application: LobbyApplicationState | null;
	/** See {@link isCheckInOpen} */
	isCheckInOpen: boolean;
	/** Participants present (checked in or in the room) */
	activeCount: number;
	roomSize: number;
	now: Temporal.Instant;
	startsAt: Temporal.Instant;
}): ViewerActions {
	if (lobbyStatus === "ENDED") {
		return {
			SIGN_UP: false,
			CHECK_IN: false,
			LEAVE: false,
			DROP_AFTER_SET: false,
		};
	}

	if (!viewer) {
		return {
			SIGN_UP: hasFriendCode && !isKicked && application === null,
			CHECK_IN: false,
			LEAVE: false,
			DROP_AFTER_SET: false,
		};
	}

	const hasStarted = Temporal.Instant.compare(now, startsAt) >= 0;
	const canCheckIn =
		checkInOpen &&
		(hasStarted
			? viewer.status !== "CHECKED_IN" &&
				viewer.status !== "IN_ROOM" &&
				presentCount < roomSize
			: viewer.status === "REGISTERED");

	return {
		SIGN_UP: false,
		CHECK_IN: canCheckIn,
		LEAVE: true,
		DROP_AFTER_SET: isPlayingUnfinishedSet,
	};
}

export function activeCount(
	participants: Array<{ status: LobbyParticipantStatus }>,
) {
	return participants.filter(
		(p) => p.status === "IN_ROOM" || p.status === "CHECKED_IN",
	).length;
}

export function signedUpCount(
	participants: Array<{ status: LobbyParticipantStatus }>,
) {
	return participants.filter((p) => p.status !== "WAITLISTED").length;
}
