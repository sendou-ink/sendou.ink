import type { CommonUser } from "../../utils/kysely.server";
import type { LUTI_DIVS } from "./scrims-constants";

export type LutiDiv = (typeof LUTI_DIVS)[number];

export type ScrimSide = "ALPHA" | "BRAVO";

export interface ScrimPost {
	id: number;
	/** When the scrim starts. For an accepted post this is the booked time, not the window start. */
	startsAt: Temporal.Instant;
	rangeEndsAt: Temporal.Instant | null;
	createdAt: Temporal.Instant;
	text: string | null;
	divs: {
		/** the highest div is "X", the lowest "11" */
		max: LutiDiv;
		min: LutiDiv;
	} | null;
	maps: "SZ" | "ALL" | "RANKED" | null;
	mapsTournament: {
		id: number;
		name: string;
		avatarUrl: string;
	} | null;
	team: ScrimPostTeam | null;
	users: Array<ScrimPostUser>;
	chatRoomId: number | null;
	requests: Array<ScrimPostRequest>;
	/** Is the post visible only to some (association members, friends etc.) right now? */
	isPrivate: boolean;
	permissions: {
		MANAGE_REQUESTS: number[];
		DELETE_POST: number[];
		CANCEL: number[];
		MANAGE_TRACKING: number[];
	};
	managedByAnyone: boolean;
	/** When the post was made was it scheduled for a future time slot (as opposed to looking now) */
	isScheduledForFuture: boolean;
	canceled: {
		at: Temporal.Instant;
		byUser: ScrimPostUser;
		reason: string;
	} | null;
}

export interface ScrimPostRequest {
	id: number;
	isAccepted: boolean;
	users: Array<ScrimPostUser>;
	team: ScrimPostTeam | null;
	message: string | null;
	startsAt: Temporal.Instant | null;
	permissions: {
		CANCEL: number[];
	};
	createdAt: Temporal.Instant;
}

export interface ScrimPostUser extends CommonUser {
	isOwner: boolean;
	inGameName: string | null;
}

interface ScrimPostTeam {
	name: string;
	customUrl: string;
	avatarUrl: string | null;
}

interface TimeRange {
	start: string;
	end: string;
}

export interface ScrimFilters {
	weekdayTimes: TimeRange | null;
	weekendTimes: TimeRange | null;
	divs: {
		min: LutiDiv | null;
		max: LutiDiv | null;
	} | null;
}
