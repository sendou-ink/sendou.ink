/**
 * Decides the next change a lobby goes through (opening check-in, starting, promoting from the waitlist, filling the
 * room, ready checks and who of the waitlist they give the open slots to, starting a set, passing on the host, ending or
 * deleting) from its current state. Pure, applied by `LobbyProgression`.
 */
import * as R from "remeda";
import {
	type LobbyParticipantStatus,
	PLAYERS_PER_SET,
} from "../lobbies-constants";
import * as LobbySet from "./LobbySet";
import * as LobbyState from "./LobbyState";

/** Everything the next transition of a lobby is decided from. */
export interface ProgressionState {
	lobby: {
		hostUserId: number;
		startsAt: Temporal.Instant;
		roomSize: number;
		pendingSince: Temporal.Instant | null;
		endedAt: Temporal.Instant | null;
		checkInOpenedAt: Temporal.Instant | null;
	};
	/** In sign-up order */
	participants: Array<{
		userId: number;
		status: LobbyParticipantStatus;
		joinedAt: Temporal.Instant;
		isDroppingAfterSet: boolean;
		/** Set by the host, takes a room slot but plays no sets */
		isSittingOut: boolean;
	}>;
	latestSet:
		| (LobbySet.SetLike & {
				/** Latest map report or the set's start */
				lastActivityAt: Temporal.Instant;
		  })
		| null;
	readyChecks: Array<{
		id: number;
		expiresAt: Temporal.Instant;
		users: Array<{ userId: number; confirmedAt: Temporal.Instant | null }>;
	}>;
}

/** A change to the lobby's state, applied by `LobbyProgression.advance` one at a time. */
export type Transition =
	| { type: "END" }
	/** Before the start: everyone left, nothing of the lobby is worth keeping */
	| { type: "DELETE" }
	| { type: "TRANSFER_HOST"; userId: number }
	/** Marks check-in open for good, notifying those with a spot */
	| { type: "OPEN_CHECK_IN" }
	/** Before the start: waitlisted get spots freed in the room */
	| { type: "PROMOTE"; userIds: number[] }
	/** Fills the room with the checked in, once those with a spot who didn't check in are removed */
	| { type: "START"; userIds: number[] }
	| { type: "REMOVE"; userIds: number[] }
	| { type: "START_SET" }
	| { type: "OPEN_SLOT_CHECK" }
	/** Moves participants into the room's free slots */
	| { type: "FILL_SLOTS"; userIds: number[] }
	| { type: "CLOSE_CHECK"; readyCheckId: number }
	| { type: "SET_PENDING_SINCE"; pendingSince: Temporal.Instant | null };

/**
 * The next transition the lobby should go through, `null` when it's settled. Applying the result and asking
 * again eventually settles: every transition moves the lobby closer to a state where nothing is due.
 */
export function next(
	state: ProgressionState,
	now: Temporal.Instant,
): Transition | null {
	if (state.lobby.endedAt !== null) return null;

	const { lobby, participants, latestSet } = state;
	const hasStarted = Temporal.Instant.compare(now, lobby.startsAt) >= 0;
	const isPlaying = latestSet !== null && !LobbySet.isFinished(latestSet);

	if (participants.length === 0) {
		return hasStarted ? { type: "END" } : { type: "DELETE" };
	}

	if (!participants.some((p) => p.userId === lobby.hostUserId)) {
		const userId = LobbyState.nextHost(participants);
		if (userId !== null) return { type: "TRANSFER_HOST", userId };
	}

	const { status, isCheckInOpen } = LobbyState.statusAndCheckIn({
		lobby,
		participants,
		isPlaying,
		now,
	});
	if (
		LobbyState.isAutoCloseDue({
			status,
			lastActivityAt: isPlaying ? latestSet.lastActivityAt : null,
			pendingSince: lobby.pendingSince,
			now,
		})
	) {
		return { type: "END" };
	}

	if (isCheckInOpen && lobby.checkInOpenedAt === null) {
		return { type: "OPEN_CHECK_IN" };
	}

	if (!hasStarted) return promotions(state);

	const memberIds = roomMemberIds(state);
	if (memberIds.length === 0 && latestSet === null) {
		const checkedIn = participants
			.filter((p) => p.status === "CHECKED_IN")
			.map((p) => p.userId);
		if (checkedIn.length >= PLAYERS_PER_SET) {
			const notCheckedIn = participants
				.filter((p) => p.status === "REGISTERED")
				.map((p) => p.userId);
			if (notCheckedIn.length > 0) {
				return { type: "REMOVE", userIds: notCheckedIn };
			}

			return { type: "START", userIds: checkedIn.slice(0, lobby.roomSize) };
		}

		return pendingSinceTransition(state, false, now);
	}

	const playing = new Set(
		isPlaying
			? latestSet.participants
					.filter((participant) => participant.side !== null)
					.map((participant) => participant.userId)
			: [],
	);
	const leaving = participants.filter(
		(p) => p.isDroppingAfterSet && !playing.has(p.userId),
	);
	if (leaving.length > 0) {
		return { type: "REMOVE", userIds: leaving.map((p) => p.userId) };
	}

	return (
		readyCheckTransition(state, memberIds, now) ??
		placementTransition(state, memberIds, now) ??
		slotCheckTransition(state, memberIds, isPlaying) ??
		setTransition(state, isPlaying) ??
		pendingSinceTransition(state, isPlaying, now)
	);
}

/** Queue of the waitlist, everyone not in the room, highest first. */
export function waitlist(state: Pick<ProgressionState, "participants">) {
	return state.participants
		.filter((p) => p.status !== "IN_ROOM")
		.map((p) => p.userId);
}

/**
 * Who of the waitlist gets the room's open slots. During the priority window a slot goes to the highest in
 * the waitlist who confirmed, decided early once nobody above them can still claim it. After the window
 * everyone who confirmed within it is ranked by waitlist order, then later confirmers first come, first served.
 *
 * @param queue user ids of the waitlist in order, highest first
 * @internal
 */
export function slotWinners({
	slotCount,
	queue,
	confirmedAtByUserId,
	priorityEndsAt,
	now,
}: {
	slotCount: number;
	queue: number[];
	confirmedAtByUserId: Map<number, Temporal.Instant>;
	priorityEndsAt: Temporal.Instant;
	now: Temporal.Instant;
}): number[] {
	if (slotCount <= 0) return [];

	if (Temporal.Instant.compare(now, priorityEndsAt) < 0) {
		// everyone above could still confirm, so only the top slots are certain
		return queue
			.slice(0, slotCount)
			.filter((userId) => confirmedAtByUserId.has(userId));
	}

	const queuePosition = (userId: number) => queue.indexOf(userId);
	const confirmers = queue.filter((userId) => confirmedAtByUserId.has(userId));

	return R.sortBy(
		confirmers,
		[
			(userId) =>
				Temporal.Instant.compare(
					confirmedAtByUserId.get(userId)!,
					priorityEndsAt,
				) > 0
					? Number.MAX_SAFE_INTEGER
					: queuePosition(userId),
			"asc",
		],
		[(userId) => confirmedAtByUserId.get(userId)!.epochMilliseconds, "asc"],
	).slice(0, slotCount);
}

function roomMemberIds(state: ProgressionState) {
	return state.participants
		.filter((p) => p.status === "IN_ROOM")
		.map((p) => p.userId);
}

function promotions(state: ProgressionState): Transition | null {
	const withSpot = state.participants.filter(
		(p) => p.status === "REGISTERED" || p.status === "CHECKED_IN",
	);
	const freeSpots = state.lobby.roomSize - withSpot.length;
	if (freeSpots <= 0) return null;

	const userIds = state.participants
		.filter((p) => p.status === "WAITLISTED")
		.slice(0, freeSpots)
		.map((p) => p.userId);

	return userIds.length > 0 ? { type: "PROMOTE", userIds } : null;
}

function readyCheckTransition(
	state: ProgressionState,
	memberIds: number[],
	now: Temporal.Instant,
): Transition | null {
	for (const check of state.readyChecks) {
		const slotCount = state.lobby.roomSize - memberIds.length;
		if (slotCount <= 0) {
			return { type: "CLOSE_CHECK", readyCheckId: check.id };
		}

		const queue = waitlist(state);
		const winners = slotWinners({
			slotCount,
			queue,
			confirmedAtByUserId: new Map(
				check.users.flatMap((user) =>
					user.confirmedAt !== null && queue.includes(user.userId)
						? [[user.userId, user.confirmedAt] as const]
						: [],
				),
			),
			priorityEndsAt: check.expiresAt,
			now,
		});
		if (winners.length > 0) {
			return { type: "FILL_SLOTS", userIds: winners };
		}
	}

	return null;
}

/** Present participants waiting for a spot fill the room's free slots, unless a ready check gives them out in waitlist order. */
function placementTransition(
	state: ProgressionState,
	memberIds: number[],
	now: Temporal.Instant,
): Transition | null {
	const slotCount = state.lobby.roomSize - memberIds.length;
	if (slotCount <= 0) return null;
	if (
		state.readyChecks.some(
			(check) => Temporal.Instant.compare(now, check.expiresAt) < 0,
		)
	)
		return null;

	const userIds = state.participants
		.filter((p) => p.status === "CHECKED_IN")
		.slice(0, slotCount)
		.map((p) => p.userId);

	return userIds.length > 0 ? { type: "FILL_SLOTS", userIds } : null;
}

function slotCheckTransition(
	state: ProgressionState,
	memberIds: number[],
	isPlaying: boolean,
): Transition | null {
	if (playableMemberCount(state) >= PLAYERS_PER_SET || isPlaying) return null;
	if (memberIds.length >= state.lobby.roomSize) return null;
	if (state.readyChecks.length > 0 || waitlist(state).length === 0) {
		return null;
	}

	return { type: "OPEN_SLOT_CHECK" };
}

function setTransition(
	state: ProgressionState,
	isPlaying: boolean,
): Transition | null {
	if (isPlaying || playableMemberCount(state) < PLAYERS_PER_SET) return null;

	return { type: "START_SET" };
}

function playableMemberCount(state: ProgressionState) {
	return state.participants.filter(
		(p) => p.status === "IN_ROOM" && !p.isSittingOut,
	).length;
}

function pendingSinceTransition(
	state: ProgressionState,
	isPlaying: boolean,
	now: Temporal.Instant,
): Transition | null {
	if (isPlaying && state.lobby.pendingSince !== null) {
		return { type: "SET_PENDING_SINCE", pendingSince: null };
	}
	if (!isPlaying && state.lobby.pendingSince === null) {
		return { type: "SET_PENDING_SINCE", pendingSince: now };
	}

	return null;
}
