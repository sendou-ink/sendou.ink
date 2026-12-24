import { revalidate } from "@solidjs/router";
import {
	type Accessor,
	createContext,
	createEffect,
	useContext,
} from "solid-js";
import { resolveRoomPass } from "~/components/match-page/utils";
import { databaseTimestampToDate } from "~/utils/dates";
import type { LobbyData, LobbyWeaponsData } from "./api/lobby-queries";
import * as queries from "./api/lobby-queries";
import * as LobbyState from "./core/LobbyState";

// past the server's second-precision clock flipping the status too
const STATUS_CHANGE_MARGIN_MS = 1000;
// our clock ran ahead of the server's, it still told the old status
const STATUS_CHANGE_RETRY_MS = 5000;
const MAX_STATUS_CHANGE_WAIT_MS = 24 * 60 * 60 * 1000;

export type LobbySetData = LobbyData["sets"][number];

/**
 * The lobby of the lobby page (`queries.lobbyView`) and its reported weapons, scoreboards and leaderboard (`queries.lobbyWeapons`),
 * for the page's components, with `lobbyRef` naming the lobby to its mutations: its id and the share key of the
 * page's address.
 */
export const LobbyContext = createContext<{
	data: Accessor<LobbyData>;
	weapons: Accessor<LobbyWeaponsData>;
	lobbyRef: Accessor<{ lobbyId: number; shareKey: string | null }>;
}>();

/** The lobby page's data plus the room's current set and members, all accessors. */
export function useLobbyView() {
	const { data, weapons, lobbyRef } = useContext(LobbyContext);

	const currentSet = () => data().sets.at(-1) ?? null;
	const roomMembers = () =>
		data().lobby.participants.filter(
			(participant) => participant.status === "IN_ROOM",
		);
	const isBeforeStart = () =>
		data().status === "UPCOMING" || data().status === "CHECK_IN";
	const hasPlaceInRoom = () =>
		data().viewer?.status === (isBeforeStart() ? "CHECKED_IN" : "IN_ROOM");

	return {
		data,
		weapons,
		lobbyRef,
		currentSet,
		roomMembers,
		/** Participants in line for a spot in the room, first in line first */
		waitlist: () =>
			data().lobby.participants.filter((participant) =>
				isBeforeStart()
					? participant.status === "WAITLISTED"
					: participant.status !== "IN_ROOM",
			),
		/** The room has formed at some point */
		hasStarted: () => roomMembers().length > 0 || currentSet() !== null,
		viewerSide: () => data().viewer?.side ?? null,
		/** The in-game private battle to join, shown to those with a place in the room */
		joinInfo: () =>
			hasPlaceInRoom()
				? {
						pool: `LB${(data().lobby.id % 9) + 1}`,
						pass: resolveRoomPass(data().lobby.id),
					}
				: null,
	};
}

/** Refreshes the lobby as its status changes by the clock alone (check-in opening with enough signed up, the start), which no live event announces. */
export function useRevalidateOnStatusChange() {
	const { data } = useLobbyView();

	createEffect(
		// data: a refresh still telling the old status tries again
		() => ({
			lobby: data().lobby,
			changesAt: LobbyState.nextStatusChangeAt({
				status: data().status,
				startsAt: data().lobby.startsAt,
				participants: data().lobby.participants,
			}),
		}),
		({ changesAt }) => {
			if (changesAt === null) return;

			const remainingMs =
				databaseTimestampToDate(changesAt).getTime() - Date.now();
			if (remainingMs > MAX_STATUS_CHANGE_WAIT_MS) return;

			const timeout = setTimeout(
				() => revalidate(queries.LOBBY_PAGE_KEYS),
				remainingMs > 0
					? remainingMs + STATUS_CHANGE_MARGIN_MS
					: STATUS_CHANGE_RETRY_MS,
			);

			return () => clearTimeout(timeout);
		},
	);
}
