import { addHours } from "date-fns";
import { db } from "~/db/sql";
import * as LobbySet from "~/features/lobbies/core/LobbySet";
import type * as LobbyMatchRepositoryModule from "~/features/lobbies/LobbyMatchRepository.server";
import * as LobbyRepository from "~/features/lobbies/LobbyRepository.server";
import { databaseTimestampNow, dateToDatabaseTimestamp } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import { actAs } from "../core/actAs";
import { defineFactory } from "../core/defineFactory";

type InsertArgs = Parameters<typeof LobbyRepository.insert>[0];

/**
 * How far a started lobby has been played, see {@link progress}. Needs a start in the past and everyone with a spot
 * checked in. Not for the e2e test process, which can't run the progression: there `progressLobby`
 * (`e2e/helpers/lobby.ts`) has the server do it.
 */
type ProgressOptions = {
	/** Sign up once the lobby has started, waiting for a spot in the room */
	lateWaitlistedUserIds?: number[];
	/** Sets played out and confirmed after the lobby starts, alpha winning every map */
	playedSetCount?: number;
	/** Maps reported in the set after the played ones */
	reportedMapCount?: number;
	/** Bravo disputes the set after the played ones, needs `reportedMapCount` to decide it */
	isDisputed?: boolean;
	/** Leave the lobby once the above is done, in the middle of the set if they play one */
	leftUserIds?: number[];
};

type Options = ProgressOptions & {
	/** Sign up after the host, in order, within the room size if there's room */
	signedUpUserIds?: number[];
	/** Applied to join the lobby, pending. Pair with `isApplicationRequired`. */
	appliedUserIds?: number[];
	/** Applied and declined by the host, so they can't apply again */
	deniedUserIds?: number[];
	/** Of the signed up (host included), who has checked in. Opens check-in, whoever has signed up. */
	checkedInUserIds?: number[];
	/** Asked by an open ready check to take a vacant spot in the room, not confirmed yet */
	readyCheckUserIds?: number[];
	/** Signed up, then kicked by the host before anything was played */
	kickedUserIds?: number[];
	isEnded?: boolean;
};

/** `hostUserId` makes the lobby and is its first participant. Starts in an hour, public, by default. */
export const { create } = defineFactory({
	defaults: ({ seq }) => ({
		name: `Lobby ${seq}`,
		label: "CASUAL" as const,
		startsAt: dateToDatabaseTimestamp(addHours(new Date(), 1)),
		bestOf: 3 as const,
		modes: ["SZ", "TC", "RM", "CB"] satisfies InsertArgs["modes"],
		mapPool: null as InsertArgs["mapPool"],
		mapsTournamentId: null as InsertArgs["mapsTournamentId"],
		roomSize: 8 as const,
		visibility: null,
	}),
	insert: async (args: InsertArgs) => ({
		id: await LobbyRepository.insert(args),
		roomSize: args.roomSize,
	}),
	applyOptions: async (
		lobby,
		{
			signedUpUserIds,
			appliedUserIds,
			deniedUserIds,
			checkedInUserIds,
			readyCheckUserIds,
			kickedUserIds,
			isEnded,
			...progressOptions
		}: Options,
	) => {
		for (const [i, userId] of (signedUpUserIds ?? []).entries()) {
			await LobbyRepository.insertParticipant({
				lobbyId: lobby.id,
				userId,
				// the host is the first participant
				status: i + 1 < lobby.roomSize ? "REGISTERED" : "WAITLISTED",
			});
		}

		for (const userId of kickedUserIds ?? []) {
			await LobbyRepository.insertParticipant({
				lobbyId: lobby.id,
				userId,
				status: "REGISTERED",
			});
			await LobbyRepository.kickParticipant({
				lobbyId: lobby.id,
				userId,
				unfinishedSetId: null,
			});
		}

		for (const userId of [
			...(appliedUserIds ?? []),
			...(deniedUserIds ?? []),
		]) {
			await LobbyRepository.insertApplication({ lobbyId: lobby.id, userId });
		}
		for (const userId of deniedUserIds ?? []) {
			await LobbyRepository.denyApplication({ lobbyId: lobby.id, userId });
		}

		if (checkedInUserIds && checkedInUserIds.length > 0) {
			await LobbyRepository.update({
				id: lobby.id,
				checkInOpenedAt: databaseTimestampNow(),
			});
		}
		for (const userId of checkedInUserIds ?? []) {
			await LobbyRepository.updateParticipant({
				lobbyId: lobby.id,
				userId,
				status: "CHECKED_IN",
			});
		}

		if (readyCheckUserIds) {
			const { insertReadyCheck } = await import(
				"~/features/lobbies/LobbyMatchRepository.server"
			);
			await insertReadyCheck({
				lobbyId: lobby.id,
				expiresAt: dateToDatabaseTimestamp(addHours(new Date(), 1)),
				userIds: readyCheckUserIds,
			});
		}

		if (isProgressed(progressOptions)) {
			await progress(lobby.id, progressOptions);
		}

		if (isEnded) await LobbyRepository.end(lobby.id);
	},
});

/**
 * Starts the lobby and plays it forward until it is in the state the options describe. Each option is a state to reach
 * and not a step to take, so calling it again with the same options changes nothing.
 */
export async function progress(
	lobbyId: number,
	{
		lateWaitlistedUserIds = [],
		playedSetCount = 0,
		reportedMapCount = 0,
		isDisputed = false,
		leftUserIds = [],
	}: ProgressOptions = {},
) {
	// imported only here: the e2e process can't load what notifications pull in (locale JSON)
	const LobbyProgression = await import(
		"~/features/lobbies/core/LobbyProgression.server"
	);
	const LobbyMatchRepository = await import(
		"~/features/lobbies/LobbyMatchRepository.server"
	);

	await LobbyProgression.advance(lobbyId);

	for (const userId of lateWaitlistedUserIds) {
		if (await isParticipant(lobbyId, userId)) continue;

		await LobbyRepository.insertParticipant({
			lobbyId,
			userId,
			status: "WAITLISTED",
		});
	}

	let finishedCount = await finishedSetCount(LobbyMatchRepository, lobbyId);
	while (finishedCount < playedSetCount) {
		for (const set of await unfinishedSets(LobbyMatchRepository, lobbyId)) {
			await reportMaps(LobbyMatchRepository, set, Math.ceil(set.bestOf / 2));
			await actAs(LobbySet.playersOf(set, "BRAVO")[0], () =>
				LobbyMatchRepository.confirmSet({ setId: set.id }),
			);
		}
		await LobbyProgression.advance(lobbyId);

		const finishedCountNow = await finishedSetCount(
			LobbyMatchRepository,
			lobbyId,
		);
		invariant(
			finishedCountNow > finishedCount,
			"The lobby has no set that can be played out",
		);
		finishedCount = finishedCountNow;
	}

	for (const set of await unfinishedSets(LobbyMatchRepository, lobbyId)) {
		await reportMaps(LobbyMatchRepository, set, reportedMapCount);
		if (isDisputed && !set.disputedAt) {
			await actAs(LobbySet.playersOf(set, "BRAVO")[0], () =>
				LobbyMatchRepository.disputeSet({ setId: set.id }),
			);
		}
	}

	for (const userId of leftUserIds) {
		if (!(await isParticipant(lobbyId, userId))) continue;

		const [setPlayed] = (
			await unfinishedSets(LobbyMatchRepository, lobbyId)
		).filter((set) => LobbySet.sideOf(set, userId));
		await LobbyRepository.removeParticipant({
			lobbyId,
			userId,
			unfinishedSetId: setPlayed?.id ?? null,
		});
		await LobbyProgression.advance(lobbyId, {
			hasChanged: true,
			affectedUserIds: [userId],
		});
	}
}

/** Moves the start and map reports of the lobby's sets to `at`, as if nothing had happened in the room since. */
export async function backdateSets(lobbyId: number, at: Date) {
	const timestamp = dateToDatabaseTimestamp(at);

	await db
		.updateTable("LobbySet")
		.set({ createdAt: timestamp })
		.where("lobbyId", "=", lobbyId)
		.execute();
	await db
		.updateTable("LobbyGame")
		.set({ reportedAt: timestamp })
		.where("reportedAt", "is not", null)
		.where("setId", "in", (eb) =>
			eb.selectFrom("LobbySet").select("id").where("lobbyId", "=", lobbyId),
		)
		.execute();
}

/** Ends the priority window of the lobby's open ready checks, as if it had run out. */
export async function expireReadyChecks(lobbyId: number) {
	await db
		.updateTable("LobbyReadyCheck")
		.set({ expiresAt: dateToDatabaseTimestamp(new Date()) - 1 })
		.where("lobbyId", "=", lobbyId)
		.execute();
}

function isProgressed(options: ProgressOptions) {
	return Object.values(options).some((option) =>
		Array.isArray(option) ? option.length > 0 : Boolean(option),
	);
}

async function isParticipant(lobbyId: number, userId: number) {
	const lobby = await LobbyRepository.findProgressionStateById(lobbyId);
	invariant(lobby, "Lobby not found");

	return lobby.participants.some(
		(participant) => participant.userId === userId,
	);
}

async function finishedSetCount(
	LobbyMatchRepository: typeof LobbyMatchRepositoryModule,
	lobbyId: number,
) {
	const sets = await LobbyMatchRepository.findAllSetsByLobbyId(lobbyId);

	return sets.filter(LobbySet.isFinished).length;
}

async function unfinishedSets(
	LobbyMatchRepository: typeof LobbyMatchRepositoryModule,
	lobbyId: number,
) {
	const sets = await LobbyMatchRepository.findAllSetsByLobbyId(lobbyId);

	return sets.filter((set) => !LobbySet.isFinished(set));
}

async function reportMaps(
	LobbyMatchRepository: typeof LobbyMatchRepositoryModule,
	set: Awaited<ReturnType<typeof unfinishedSets>>[number],
	count: number,
) {
	const reporterId = LobbySet.playersOf(set, "ALPHA")[0];

	for (let i = LobbySet.reportedCount(set); i < count; i++) {
		await actAs(reporterId, () =>
			LobbyMatchRepository.reportGame({
				setId: set.id,
				winnerSide: "ALPHA",
				reportedCount: i,
			}),
		);
	}
}
