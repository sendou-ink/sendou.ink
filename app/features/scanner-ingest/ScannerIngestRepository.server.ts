import { createHash } from "node:crypto";
import { subDays } from "date-fns";
import { sql, type Transaction } from "kysely";
import { db } from "~/db/sql";
import type { DB } from "~/db/tables";
import { LOBBY_SIDE_TEAM_ID } from "~/features/lobbies/lobbies-constants";
import type { ScannerMatch } from "~/features/scanner/core/scanner-match";
import {
	isLinkableLobby,
	SCANNER_LOBBIES,
} from "~/features/scanner/scanner-types";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { assertUnreachable } from "~/utils/types";
import * as Matches from "./core/Matches";
import type {
	IngestableGame,
	IngestableGameWithContext,
	IngestContext,
} from "./core/Scoreboards";
import * as Scoreboards from "./core/Scoreboards";
import * as StoredMatches from "./core/StoredMatches.server";

const opponentOneId = sql<number>`"TournamentMatch"."opponentOne" ->> '$.id'`;
const opponentTwoId = sql<number>`"TournamentMatch"."opponentTwo" ->> '$.id'`;
const replayCode = sql<
	string | null
>`"IngestedMatch"."data" ->> '$.replayCode'`;

/** Max playedAt distance for a stored match to load as a merge candidate; only bounds the query, Matches.isSameMatch checks content. */
const MERGE_CANDIDATE_PLAYED_AT_WINDOW_DAYS = 1;
/** How recently a playedAt-less stored match must have been created to be a candidate. */
const MERGE_CANDIDATE_CREATED_AT_WINDOW_DAYS = 7;
const MERGE_CANDIDATE_LIMIT = 50;

/** Most stored matches a game report relinks: a match's players send a handful each within the window. */
const UNLINKED_MATCHES_LIMIT = 100;

/** Most stored matches of one capture loaded to fit a console clock offset: a long battle log browse. */
const CAPTURED_MATCHES_LIMIT = 100;

const LINKABLE_LOBBIES = SCANNER_LOBBIES.filter((lobby) =>
	isLinkableLobby(lobby),
);

/** How long before the events' timestamp their match may have started (long sets, swiss rounds get startedAt at creation). */
const MATCH_WINDOW_BEFORE_SECONDS = 4 * 60 * 60;
/** Event timestamps come from client clocks, so allow the match to have "started" a little after them. */
const MATCH_WINDOW_AFTER_SECONDS = 5 * 60;

/** SendouQ sets run well under this long; matches created further before the events cannot be theirs. */
const GROUP_MATCH_WINDOW_BEFORE_SECONDS = 2 * 60 * 60;
/** Event timestamps come from client clocks, so allow the match to have been created a little after them. */
const GROUP_MATCH_WINDOW_AFTER_SECONDS = 5 * 60;

/** Returns the games a user played in a tournament, in chronological order. */
export function gamesPlayedByUserInTournament(params: {
	userId: number;
	tournamentId: number;
}) {
	return tournamentGames(params);
}

/** Games a user played in any tournament since the timestamp, chronological — candidates for Scoreboards.resolveContext. */
export function gamesPlayedByUserSince(params: {
	userId: number;
	/** database timestamp (seconds) */
	since: number;
}) {
	return tournamentGames(params);
}

/** Games of a tournament's casted sets (streamed now plus cast history), chronological — candidates for cast footage, whose submitter is staff. */
export async function castedGamesInTournament(tournamentId: number) {
	const tournament = await db
		.selectFrom("Tournament")
		.select("castedMatchesInfo")
		.where("Tournament.id", "=", tournamentId)
		.executeTakeFirst();
	const castedMatchesInfo = tournament?.castedMatchesInfo;

	const tournamentMatchIds = [
		...new Set([
			...(castedMatchesInfo?.castedMatches ?? []).map(
				(casted) => casted.matchId,
			),
			...(castedMatchesInfo?.castedMatchHistory ?? []).map(
				(casted) => casted.matchId,
			),
		]),
	];
	if (tournamentMatchIds.length === 0) return [];

	return tournamentGames({ tournamentId, tournamentMatchIds });
}

/** Reported games of the given tournament matches, chronological — candidates for a live send, which has no sequence to anchor on and must not see the rest of the tournament. */
export function gamesInTournamentMatches(tournamentMatchIds: number[]) {
	return tournamentGames({ tournamentMatchIds });
}

/** A SendouQ match's reported games in map order. Unplayed maps are left out: a scan sent before its game's report stays unlinked until a resend. */
export function gamesInGroupMatch(groupMatchId: number) {
	return sendouqGames({ groupMatchId });
}

/** Reported SendouQ games a user played since the timestamp, chronological — candidates for Scoreboards.resolveContext. */
export function sendouqGamesPlayedByUserSince(params: {
	userId: number;
	/** database timestamp (seconds) */
	since: number;
}) {
	return sendouqGames(params);
}

/** A lobby set's reported games in map order, see {@link gamesInGroupMatch}. */
export function gamesInLobbySet(lobbySetId: number) {
	return lobbyGames({ lobbySetId });
}

/** Reported lobby games a user played since the timestamp, chronological — candidates for Scoreboards.resolveContext. */
export function lobbyGamesPlayedByUserSince(params: {
	userId: number;
	/** database timestamp (seconds) */
	since: number;
}) {
	return lobbyGames(params);
}

/**
 * The tournament match the user was probably playing at `at`: their team's match whose
 * `startedAt` is close enough before it. The most recently started wins — a later round of the
 * same event is still within the window and would scope an earlier set's games out of reach.
 */
export async function tournamentActivityAt({
	userId,
	at,
}: {
	userId: number;
	/** wall-clock ms */
	at: number;
}) {
	const atSeconds = toDbTimestamp(at)!;

	const row = await db
		.selectFrom("TournamentTeamMember")
		.innerJoin(
			"TournamentTeam",
			"TournamentTeam.id",
			"TournamentTeamMember.tournamentTeamId",
		)
		// the opponent ids already tie a match to its team; without the stage
		// detour the `startedAt` index narrows the matches before the join
		.innerJoin("TournamentMatch", (join) =>
			join.on((eb) =>
				eb.or([
					eb(opponentOneId, "=", eb.ref("TournamentTeam.id")),
					eb(opponentTwoId, "=", eb.ref("TournamentTeam.id")),
				]),
			),
		)
		.select(["TournamentTeam.tournamentId", "TournamentMatch.id as matchId"])
		.where("TournamentTeamMember.userId", "=", userId)
		.where(
			"TournamentMatch.startedAt",
			"<=",
			atSeconds + MATCH_WINDOW_AFTER_SECONDS,
		)
		.where(
			"TournamentMatch.startedAt",
			">=",
			atSeconds - MATCH_WINDOW_BEFORE_SECONDS,
		)
		.orderBy(startedNearestBefore("TournamentMatch.startedAt", atSeconds))
		.executeTakeFirst();

	return row
		? { tournamentId: row.tournamentId, tournamentMatchId: row.matchId }
		: null;
}

/**
 * The SendouQ match the user was probably playing at `at`: their group's non-canceled match
 * created close enough before it. The most recently created wins — queueing again right after
 * a set still falls within the window.
 */
export async function groupMatchIdAt({
	userId,
	at,
}: {
	userId: number;
	/** wall-clock ms */
	at: number;
}) {
	const atSeconds = toDbTimestamp(at)!;

	const row = await db
		.selectFrom("GroupMatch")
		.select("GroupMatch.id")
		.where((eb) =>
			eb.exists(
				eb
					.selectFrom("GroupMember")
					.select("GroupMember.userId")
					.where("GroupMember.userId", "=", userId)
					.where((memberEb) =>
						memberEb.or([
							memberEb(
								"GroupMember.groupId",
								"=",
								memberEb.ref("GroupMatch.alphaGroupId"),
							),
							memberEb(
								"GroupMember.groupId",
								"=",
								memberEb.ref("GroupMatch.bravoGroupId"),
							),
						]),
					),
			),
		)
		.where(
			"GroupMatch.createdAt",
			"<=",
			atSeconds + GROUP_MATCH_WINDOW_AFTER_SECONDS,
		)
		.where(
			"GroupMatch.createdAt",
			">=",
			atSeconds - GROUP_MATCH_WINDOW_BEFORE_SECONDS,
		)
		.where("GroupMatch.cancelAcceptedByUserId", "is", null)
		.orderBy(startedNearestBefore("GroupMatch.createdAt", atSeconds))
		.executeTakeFirst();

	return row?.id ?? null;
}

/**
 * The lobby set the user was probably playing at `at`: one they played a side of, started close enough
 * before it. The most recently started wins, sets follow each other back to back.
 */
export async function lobbySetIdAt({
	userId,
	at,
}: {
	userId: number;
	/** wall-clock ms */
	at: number;
}) {
	const atSeconds = toDbTimestamp(at)!;

	const row = await db
		.selectFrom("LobbySetParticipant")
		.innerJoin("LobbySet", "LobbySet.id", "LobbySetParticipant.setId")
		.select("LobbySet.id")
		.where("LobbySetParticipant.userId", "=", userId)
		.where("LobbySetParticipant.side", "is not", null)
		.where(
			"LobbySet.createdAt",
			"<=",
			atSeconds + GROUP_MATCH_WINDOW_AFTER_SECONDS,
		)
		.where(
			"LobbySet.createdAt",
			">=",
			atSeconds - GROUP_MATCH_WINDOW_BEFORE_SECONDS,
		)
		.orderBy(startedNearestBefore("LobbySet.createdAt", atSeconds))
		.executeTakeFirst();

	return row?.id ?? null;
}

/** Tournaments with a match around `at` the user helps run (author, organizer/streamer staff, or org admin/organizer/streamer) — candidate contexts for cast footage. */
export async function staffTournamentIdsAt({
	userId,
	at,
}: {
	userId: number;
	/** wall-clock ms */
	at: number;
}): Promise<number[]> {
	const atSeconds = toDbTimestamp(at)!;

	const rows = await db
		.selectFrom("TournamentMatch")
		.innerJoin(
			"TournamentStage",
			"TournamentStage.id",
			"TournamentMatch.stageId",
		)
		.innerJoin(
			"CalendarEvent",
			"CalendarEvent.tournamentId",
			"TournamentStage.tournamentId",
		)
		.select("TournamentStage.tournamentId")
		.distinct()
		.where(
			"TournamentMatch.startedAt",
			"<=",
			atSeconds + MATCH_WINDOW_AFTER_SECONDS,
		)
		.where(
			"TournamentMatch.startedAt",
			">=",
			atSeconds - MATCH_WINDOW_BEFORE_SECONDS,
		)
		.where((eb) =>
			eb.or([
				eb("CalendarEvent.authorId", "=", userId),
				eb.exists(
					eb
						.selectFrom("TournamentStaff")
						.select("TournamentStaff.userId")
						.whereRef(
							"TournamentStaff.tournamentId",
							"=",
							"TournamentStage.tournamentId",
						)
						.where("TournamentStaff.userId", "=", userId),
				),
				eb.exists(
					eb
						.selectFrom("TournamentOrganizationMember")
						.select("TournamentOrganizationMember.userId")
						.whereRef(
							"TournamentOrganizationMember.organizationId",
							"=",
							"CalendarEvent.organizationId",
						)
						.where("TournamentOrganizationMember.userId", "=", userId)
						.where("TournamentOrganizationMember.role", "in", [
							"ADMIN",
							"ORGANIZER",
							"STREAMER",
						]),
				),
			]),
		)
		.execute();

	return rows.map((row) => row.tournamentId);
}

/** A tournament match's ingested scoreboards with 0-based map indexes, derived from each game's linked ingests. */
export async function findScoreboardsByTournamentMatchId(
	tournamentMatchId: number,
) {
	const scoreboards = await findScoreboardsByTournamentMatchIds([
		tournamentMatchId,
	]);

	return scoreboards.map(({ mapIndex, data }) => ({ mapIndex, data }));
}

/** Ingested scoreboards of several tournament matches in one query, each tagged with its match id and 0-based map index. */
export async function findScoreboardsByTournamentMatchIds(
	tournamentMatchIds: number[],
) {
	if (tournamentMatchIds.length === 0) return [];

	const rows = await db
		.selectFrom("IngestedMatchLink")
		.innerJoin(
			"IngestedMatch",
			"IngestedMatch.id",
			"IngestedMatchLink.ingestedMatchId",
		)
		.innerJoin(
			"TournamentMatchGameResult",
			"TournamentMatchGameResult.id",
			"IngestedMatchLink.tournamentMatchGameResultId",
		)
		.innerJoin(
			"TournamentMatch",
			"TournamentMatch.id",
			"TournamentMatchGameResult.matchId",
		)
		.select([
			"TournamentMatchGameResult.id as matchGameResultId",
			"TournamentMatchGameResult.matchId",
			"TournamentMatchGameResult.number",
			"TournamentMatchGameResult.winnerTeamId",
			opponentOneId.as("opponentOneId"),
			opponentTwoId.as("opponentTwoId"),
			"IngestedMatch.data",
			"IngestedMatch.timelines",
			"IngestedMatch.povUserId",
			"IngestedMatch.createdAt",
		])
		.where("TournamentMatchGameResult.matchId", "in", tournamentMatchIds)
		.orderBy("TournamentMatchGameResult.matchId", "asc")
		.orderBy("TournamentMatchGameResult.number", "asc")
		.orderBy("IngestedMatchLink.createdAt", "asc")
		.orderBy("IngestedMatchLink.id", "asc")
		.execute();

	const byGame = new Map<number, typeof rows>();
	for (const row of rows) {
		const gameRows = byGame.get(row.matchGameResultId) ?? [];
		gameRows.push(row);
		byGame.set(row.matchGameResultId, gameRows);
	}

	const now = new Date();
	return [...byGame.values()].flatMap((gameRows) => {
		const first = gameRows[0]!;
		const loserTeamId =
			first.winnerTeamId === first.opponentOneId
				? first.opponentTwoId
				: first.winnerTeamId === first.opponentTwoId
					? first.opponentOneId
					: null;

		const data = Scoreboards.deriveScoreboardData({
			linked: gameRows.map((row) => ({
				data: StoredMatches.fromStored(row),
				povUserId: row.povUserId,
				createdAt: row.createdAt,
			})),
			winnerTeamId: first.winnerTeamId,
			loserTeamId,
			now,
		});
		if (!data) return [];

		return [
			{ tournamentMatchId: first.matchId, mapIndex: first.number - 1, data },
		];
	});
}

/**
 * Replay codes of a tournament's game results' linked ingests uploaded after `uploadedAfter` with their POV user,
 * earliest link first per game; `createdAt` tells whether the code still opens (`ReplayCodes.isViewable`).
 * Ingests without a POV user are left out.
 */
export function findReplayCodesByTournamentId({
	tournamentId,
	uploadedAfter,
}: {
	tournamentId: number;
	/** Database timestamp, see `ReplayCodes.viewableUploadedAfter`. */
	uploadedAfter: number;
}) {
	return (
		db
			.selectFrom("IngestedMatchLink")
			.innerJoin(
				"IngestedMatch",
				"IngestedMatch.id",
				"IngestedMatchLink.ingestedMatchId",
			)
			.innerJoin(
				"TournamentMatchGameResult",
				"TournamentMatchGameResult.id",
				"IngestedMatchLink.tournamentMatchGameResultId",
			)
			.innerJoin(
				"TournamentMatch",
				"TournamentMatch.id",
				"TournamentMatchGameResult.matchId",
			)
			.innerJoin(
				"TournamentStage",
				"TournamentStage.id",
				"TournamentMatch.stageId",
			)
			.select([
				"IngestedMatchLink.tournamentMatchGameResultId as matchGameResultId",
				"IngestedMatch.povUserId",
				replayCode.as("replayCode"),
				"IngestedMatch.createdAt",
			])
			.where("TournamentStage.tournamentId", "=", tournamentId)
			.where(replayCode, "is not", null)
			// with the replay code, seeks the index of recent replay codes: those few, not the tournament's games, are read
			.where("IngestedMatch.createdAt", ">", uploadedAfter)
			.where("IngestedMatch.povUserId", "is not", null)
			.orderBy("IngestedMatchLink.createdAt", "asc")
			.orderBy("IngestedMatchLink.id", "asc")
			.$narrowType<{
				matchGameResultId: number;
				povUserId: number;
				replayCode: string;
			}>()
			.execute()
	);
}

/** A SendouQ match's ingested scoreboards with 0-based map indexes, derived from each map's linked ingests. */
export async function findScoreboardsByGroupMatchId(groupMatchId: number) {
	const rows = await db
		.selectFrom("IngestedMatchLink")
		.innerJoin(
			"IngestedMatch",
			"IngestedMatch.id",
			"IngestedMatchLink.ingestedMatchId",
		)
		.innerJoin(
			"GroupMatchMap",
			"GroupMatchMap.id",
			"IngestedMatchLink.groupMatchMapId",
		)
		.innerJoin("GroupMatch", "GroupMatch.id", "GroupMatchMap.matchId")
		.select([
			"GroupMatchMap.id as groupMatchMapId",
			"GroupMatchMap.index as mapIndex",
			"GroupMatchMap.winnerGroupId",
			"GroupMatch.alphaGroupId",
			"GroupMatch.bravoGroupId",
			"IngestedMatch.data",
			"IngestedMatch.timelines",
			"IngestedMatch.povUserId",
			"IngestedMatch.createdAt",
		])
		.where("GroupMatchMap.matchId", "=", groupMatchId)
		.where("GroupMatchMap.winnerGroupId", "is not", null)
		.orderBy("GroupMatchMap.index", "asc")
		.orderBy("IngestedMatchLink.createdAt", "asc")
		.orderBy("IngestedMatchLink.id", "asc")
		.execute();

	const byMap = new Map<number, typeof rows>();
	for (const row of rows) {
		const mapRows = byMap.get(row.groupMatchMapId) ?? [];
		mapRows.push(row);
		byMap.set(row.groupMatchMapId, mapRows);
	}

	const now = new Date();
	return [...byMap.values()].flatMap((mapRows) => {
		const first = mapRows[0]!;
		const winnerGroupId = first.winnerGroupId!;
		const loserGroupId =
			winnerGroupId === first.alphaGroupId
				? first.bravoGroupId
				: first.alphaGroupId;

		const data = Scoreboards.deriveScoreboardData({
			linked: mapRows.map((row) => ({
				data: StoredMatches.fromStored(row),
				povUserId: row.povUserId,
				createdAt: row.createdAt,
			})),
			winnerTeamId: winnerGroupId,
			loserTeamId: loserGroupId,
			now,
		});
		if (!data) return [];

		return [{ mapIndex: first.mapIndex, data }];
	});
}

/** The lobby's ingested scoreboards per set and 0-based map index, derived from each map's linked ingests. */
export async function findScoreboardsByLobbyId(lobbyId: number) {
	const rows = await db
		.selectFrom("IngestedMatchLink")
		.innerJoin(
			"IngestedMatch",
			"IngestedMatch.id",
			"IngestedMatchLink.ingestedMatchId",
		)
		.innerJoin("LobbyGame", "LobbyGame.id", "IngestedMatchLink.lobbyGameId")
		.innerJoin("LobbySet", "LobbySet.id", "LobbyGame.setId")
		.select([
			"LobbyGame.id as lobbyGameId",
			"LobbyGame.setId as lobbySetId",
			"LobbyGame.index as mapIndex",
			"LobbyGame.winnerSide",
			"IngestedMatch.data",
			"IngestedMatch.timelines",
			"IngestedMatch.povUserId",
			"IngestedMatch.createdAt",
		])
		.where("LobbySet.lobbyId", "=", lobbyId)
		.where("LobbyGame.winnerSide", "is not", null)
		.orderBy("LobbyGame.id", "asc")
		.orderBy("IngestedMatchLink.createdAt", "asc")
		.orderBy("IngestedMatchLink.id", "asc")
		.execute();

	const byGame = new Map<number, typeof rows>();
	for (const row of rows) {
		const gameRows = byGame.get(row.lobbyGameId) ?? [];
		gameRows.push(row);
		byGame.set(row.lobbyGameId, gameRows);
	}

	const now = new Date();
	return [...byGame.values()].flatMap((gameRows) => {
		const first = gameRows[0]!;
		const winnerSide = first.winnerSide!;

		const data = Scoreboards.deriveScoreboardData({
			linked: gameRows.map((row) => ({
				data: StoredMatches.fromStored(row),
				povUserId: row.povUserId,
				createdAt: row.createdAt,
			})),
			winnerTeamId: LOBBY_SIDE_TEAM_ID[winnerSide],
			loserTeamId:
				LOBBY_SIDE_TEAM_ID[winnerSide === "ALPHA" ? "BRAVO" : "ALPHA"],
			now,
		});
		if (!data) return [];

		return [{ lobbySetId: first.lobbySetId, mapIndex: first.mapIndex, data }];
	});
}

/**
 * Stores ingested matches, merging partials: one `Matches.isSameMatch` recognizes (same POV user
 * scope) enriches the stored row instead of inserting; identical resends are no-ops via the
 * content hash. The resolved context is stamped as tournamentIdHint/groupMatchIdHint (existing
 * hints win, missing ones backfilled even on no-op resends).
 *
 * @returns counts plus the post-merge rows, so a partial after a richer send links with the fuller data
 */
export async function addOrMergeMatches({
	povUserId,
	submitterUserId,
	matches,
	context,
}: {
	povUserId: number | null;
	submitterUserId: number | null;
	matches: ScannerMatch[];
	context: IngestContext | null;
}) {
	const hints = {
		tournamentIdHint:
			context?.type === "tournament" ? context.tournamentId : null,
		groupMatchIdHint: context?.type === "sendouq" ? context.groupMatchId : null,
		lobbySetIdHint: context?.type === "lobby" ? context.lobbySetId : null,
	};

	return db.transaction().execute(async (trx) => {
		let insertedCount = 0;
		let mergedCount = 0;
		const effectiveMatches: Array<{ id: number; data: ScannerMatch }> = [];
		// a request's matches share most merge candidates, each parsed once
		const storedDataById = new Map<number, ScannerMatch>();

		for (const match of matches) {
			const effective = await addOrMergeMatch(trx, {
				povUserId,
				submitterUserId,
				match,
				hints,
				storedDataById,
			});
			if (effective.outcome === "inserted") insertedCount++;
			if (effective.outcome === "merged") mergedCount++;
			effectiveMatches.push({ id: effective.id, data: effective.data });
		}

		return { insertedCount, mergedCount, effectiveMatches };
	});
}

/**
 * Links ingested matches to their matched game results. A row links to at most one game (re-sends
 * are no-ops); a game collects links from many rows (each POV's scan), one per POV user. A known
 * POV player's weapon (Scoreboards.povWeaponId) is reported as a ReportedWeapon tagged with its
 * ingested match, unless they already have one for that game or the row stays linked to another game.
 *
 * @returns count of newly created links
 */
export async function addLinks({
	links,
	povUserId,
}: {
	links: Array<{
		ingestedMatchId: number;
		match: ScannerMatch;
		game: IngestableGame;
	}>;
	povUserId: number | null;
}) {
	return db.transaction().execute(async (trx) => {
		let linkedCount = 0;

		for (const link of links) {
			if (await isGameLinkedByAnotherMatch(trx, link, povUserId)) continue;

			const insertResult = await trx
				.insertInto("IngestedMatchLink")
				.values({
					ingestedMatchId: link.ingestedMatchId,
					tournamentMatchGameResultId:
						link.game.target.type === "tournament"
							? link.game.target.matchGameResultId
							: null,
					groupMatchMapId:
						link.game.target.type === "sendouq"
							? link.game.target.groupMatchMapId
							: null,
					lobbyGameId:
						link.game.target.type === "lobby"
							? link.game.target.lobbyGameId
							: null,
				})
				.onConflict((oc) => oc.column("ingestedMatchId").doNothing())
				.executeTakeFirst();

			const inserted = Number(insertResult.numInsertedOrUpdatedRows ?? 0) > 0;
			if (inserted) linkedCount++;

			if (inserted || (await isLinkedToGame(trx, link))) {
				await reportPovWeapon(trx, link, povUserId);
			}
		}

		return linkedCount;
	});
}

/** Stored matches of the given POV users hinted to the context and played since `playedSince` that no game links yet, chronological, at most `UNLINKED_MATCHES_LIMIT`. */
export async function findUnlinkedMatchesByHint({
	context,
	playedSince,
	povUserIds,
}: {
	context: IngestContext;
	/** database timestamp (seconds) */
	playedSince: number;
	povUserIds: number[];
}) {
	if (povUserIds.length === 0) return [];

	const rows = await db
		.selectFrom("IngestedMatch")
		.select([
			"IngestedMatch.id",
			"IngestedMatch.data",
			"IngestedMatch.timelines",
			"IngestedMatch.povUserId",
		])
		.where((eb) => {
			switch (context.type) {
				case "tournament":
					return eb(
						"IngestedMatch.tournamentIdHint",
						"=",
						context.tournamentId,
					);
				case "sendouq":
					return eb(
						"IngestedMatch.groupMatchIdHint",
						"=",
						context.groupMatchId,
					);
				case "lobby":
					return eb("IngestedMatch.lobbySetIdHint", "=", context.lobbySetId);
				default:
					assertUnreachable(context);
			}
		})
		.where("IngestedMatch.povUserId", "in", povUserIds)
		.where("IngestedMatch.playedAt", ">=", playedSince)
		.where((eb) =>
			eb.not(
				eb.exists(
					eb
						.selectFrom("IngestedMatchLink")
						.select("IngestedMatchLink.id")
						.whereRef(
							"IngestedMatchLink.ingestedMatchId",
							"=",
							"IngestedMatch.id",
						),
				),
			),
		)
		.orderBy("IngestedMatch.playedAt", "asc")
		.limit(UNLINKED_MATCHES_LIMIT)
		.execute();

	return rows.map((row) => ({
		id: row.id,
		data: StoredMatches.fromStored(row),
		povUserId: row.povUserId,
	}));
}

/** The POV user's matches stored between the timestamps, without their timelines, at most `CAPTURED_MATCHES_LIMIT`. */
export async function findMatchesCreatedBetween({
	povUserId,
	createdFrom,
	createdTo,
}: {
	povUserId: number;
	/** database timestamp (seconds) */
	createdFrom: number;
	/** database timestamp (seconds) */
	createdTo: number;
}) {
	const rows = await db
		.selectFrom("IngestedMatch")
		.select("IngestedMatch.data")
		.where("IngestedMatch.povUserId", "=", povUserId)
		.where("IngestedMatch.createdAt", ">=", createdFrom)
		.where("IngestedMatch.createdAt", "<=", createdTo)
		.orderBy("IngestedMatch.createdAt", "asc")
		.limit(CAPTURED_MATCHES_LIMIT)
		.execute();

	return rows.map((row) =>
		StoredMatches.fromStored({ data: row.data, timelines: null }),
	);
}

/** The matches the user stored in the last hour and the size of those stored in the last day, as the ingest quota counts them. */
export async function findIngestQuotaUsage({
	povUserId,
	hourStart,
	dayStart,
}: {
	povUserId: number;
	/** database timestamp (seconds) */
	hourStart: number;
	/** database timestamp (seconds) */
	dayStart: number;
}) {
	const usage = await db
		.selectFrom("IngestedMatch")
		.select((eb) => [
			eb.fn
				.countAll<number>()
				.filterWhere("createdAt", ">=", hourStart)
				.as("matchesInHour"),
			eb.fn
				.coalesce(
					eb.fn.sum<number>(
						sql`length("data") + coalesce(length("timelines"), 0)`,
					),
					sql.lit(0),
				)
				.as("bytesInDay"),
		])
		.where("povUserId", "=", povUserId)
		.where("createdAt", ">=", dayStart)
		.executeTakeFirstOrThrow();

	return { matchesInHour: usage.matchesInHour, bytesInDay: usage.bytesInDay };
}

/** Deletes stored matches created before the timestamp that could have linked (private battles, unread lobbies) but never did, keeping any a reported weapon still points to. */
export function deleteUnlinkedMatchesCreatedBefore(
	/** database timestamp (seconds) */
	createdBefore: number,
) {
	const lobby = sql<string | null>`"IngestedMatch"."data" ->> '$.lobby'`;

	return db
		.deleteFrom("IngestedMatch")
		.where("IngestedMatch.createdAt", "<", createdBefore)
		.where((eb) =>
			eb.or([eb(lobby, "is", null), eb(lobby, "in", LINKABLE_LOBBIES)]),
		)
		.where((eb) =>
			eb.not(
				eb.exists(
					eb
						.selectFrom("IngestedMatchLink")
						.select("IngestedMatchLink.id")
						.whereRef(
							"IngestedMatchLink.ingestedMatchId",
							"=",
							"IngestedMatch.id",
						),
				),
			),
		)
		.where((eb) =>
			eb.not(
				eb.exists(
					eb
						.selectFrom("ReportedWeapon")
						.select("ReportedWeapon.userId")
						.whereRef(
							"ReportedWeapon.ingestedMatchId",
							"=",
							"IngestedMatch.id",
						),
				),
			),
		)
		.executeTakeFirst();
}

/** Unlinks every ingested match from a SendouQ map, as when its report is undone. */
export async function deleteLinksByGroupMatchMapId(
	groupMatchMapId: number,
	trx?: Transaction<DB>,
) {
	await (trx ?? db)
		.deleteFrom("IngestedMatchLink")
		.where("IngestedMatchLink.groupMatchMapId", "=", groupMatchMapId)
		.execute();
}

/** Unlinks every ingested match from a lobby game, as when its report is undone. */
export async function deleteLinksByLobbyGameId(
	lobbyGameId: number,
	trx?: Transaction<DB>,
) {
	await (trx ?? db)
		.deleteFrom("IngestedMatchLink")
		.where("IngestedMatchLink.lobbyGameId", "=", lobbyGameId)
		.execute();
}

type Hints = {
	tournamentIdHint: number | null;
	groupMatchIdHint: number | null;
	lobbySetIdHint: number | null;
};

async function addOrMergeMatch(
	trx: Transaction<DB>,
	{
		povUserId,
		submitterUserId,
		match,
		hints,
		storedDataById,
	}: {
		povUserId: number | null;
		submitterUserId: number | null;
		match: ScannerMatch;
		hints: Hints;
		storedDataById: Map<number, ScannerMatch>;
	},
): Promise<{
	id: number;
	data: ScannerMatch;
	outcome: "inserted" | "merged" | "unchanged";
}> {
	const canonical = Matches.canonicalMatch(match);
	const hash = matchHash({ povUserId, match: canonical });

	const identical = await trx
		.selectFrom("IngestedMatch")
		.select([
			"id",
			"data",
			"timelines",
			"tournamentIdHint",
			"groupMatchIdHint",
			"lobbySetIdHint",
		])
		.where("matchHash", "=", hash)
		.executeTakeFirst();
	if (identical) {
		await backfillHints(trx, identical, hints);
		return {
			id: identical.id,
			data: StoredMatches.fromStored(identical),
			outcome: "unchanged",
		};
	}

	const stored = await findMergeCandidate(trx, {
		povUserId,
		match: canonical,
		storedDataById,
	});
	if (!stored) {
		const inserted = await trx
			.insertInto("IngestedMatch")
			.values({
				povUserId,
				submitterUserId,
				playedAt: toDbTimestamp(canonical.playedAt),
				...storedColumns(canonical),
				matchHash: hash,
				...hints,
			})
			.returning("id")
			.executeTakeFirstOrThrow();
		storedDataById.set(inserted.id, canonical);
		return { id: inserted.id, data: canonical, outcome: "inserted" };
	}

	const { merged, changed } = Matches.mergeMatches(stored.data, canonical);
	if (!changed) {
		await backfillHints(trx, stored, hints);
		return { id: stored.id, data: stored.data, outcome: "unchanged" };
	}

	const mergedCanonical = Matches.canonicalMatch(merged);
	await trx
		.updateTable("IngestedMatch")
		.set({
			playedAt: toDbTimestamp(mergedCanonical.playedAt),
			...storedColumns(mergedCanonical),
			matchHash: matchHash({ povUserId, match: mergedCanonical }),
			tournamentIdHint: stored.tournamentIdHint ?? hints.tournamentIdHint,
			groupMatchIdHint: stored.groupMatchIdHint ?? hints.groupMatchIdHint,
			lobbySetIdHint: stored.lobbySetIdHint ?? hints.lobbySetIdHint,
		})
		.where("id", "=", stored.id)
		.execute();
	storedDataById.set(stored.id, mergedCanonical);
	return { id: stored.id, data: mergedCanonical, outcome: "merged" };
}

async function backfillHints(
	trx: Transaction<DB>,
	stored: { id: number } & Hints,
	hints: Hints,
) {
	const tournamentIdHint = stored.tournamentIdHint ?? hints.tournamentIdHint;
	const groupMatchIdHint = stored.groupMatchIdHint ?? hints.groupMatchIdHint;
	const lobbySetIdHint = stored.lobbySetIdHint ?? hints.lobbySetIdHint;
	if (
		tournamentIdHint === stored.tournamentIdHint &&
		groupMatchIdHint === stored.groupMatchIdHint &&
		lobbySetIdHint === stored.lobbySetIdHint
	) {
		return;
	}

	await trx
		.updateTable("IngestedMatch")
		.set({ tournamentIdHint, groupMatchIdHint, lobbySetIdHint })
		.where("id", "=", stored.id)
		.execute();
}

/** The stored match describing the same game, if any: same POV user scope, near in play time (or recent when either has none), content-checked by Matches.isSameMatch. */
async function findMergeCandidate(
	trx: Transaction<DB>,
	{
		povUserId,
		match,
		storedDataById,
	}: {
		povUserId: number | null;
		match: ScannerMatch;
		/** parsed data of rows already loaded by this request, filled in as more load */
		storedDataById: Map<number, ScannerMatch>;
	},
) {
	const createdAfter = dateToDatabaseTimestamp(
		subDays(new Date(), MERGE_CANDIDATE_CREATED_AT_WINDOW_DAYS),
	);

	// ids first, straight from the covering indexes: sorting full rows would
	// read the data blob of every row in the window. One query per branch
	// (playedAt window / playedAt-less recent rows) instead of an OR, so each
	// can use an index
	const baseQuery = trx
		.selectFrom("IngestedMatch")
		.select(["id", "createdAt"])
		.$if(povUserId === null, (qb) => qb.where("povUserId", "is", null))
		.$if(povUserId !== null, (qb) => qb.where("povUserId", "=", povUserId!))
		.orderBy("createdAt", "desc")
		.limit(MERGE_CANDIDATE_LIMIT);

	const candidateIds = (
		match.playedAt === null
			? await baseQuery.where("createdAt", ">=", createdAfter).execute()
			: newestFirst(
					await baseQuery
						.where(
							"playedAt",
							">=",
							toDbTimestamp(
								subDays(
									match.playedAt,
									MERGE_CANDIDATE_PLAYED_AT_WINDOW_DAYS,
								).getTime(),
							),
						)
						.where(
							"playedAt",
							"<=",
							toDbTimestamp(match.playedAt)! +
								MERGE_CANDIDATE_PLAYED_AT_WINDOW_DAYS * 24 * 60 * 60,
						)
						.execute(),
					await baseQuery
						.where("playedAt", "is", null)
						.where("createdAt", ">=", createdAfter)
						.execute(),
				)
	).map((candidate) => candidate.id);

	const unloadedIds = candidateIds.filter((id) => !storedDataById.has(id));
	if (unloadedIds.length > 0) {
		const loaded = await trx
			.selectFrom("IngestedMatch")
			.select(["id", "data", "timelines"])
			.where("id", "in", unloadedIds)
			.execute();
		for (const row of loaded) {
			storedDataById.set(row.id, StoredMatches.fromStored(row));
		}
	}

	const sameMatchId = candidateIds.find((id) => {
		const data = storedDataById.get(id);
		return data !== undefined && Matches.isSameMatch(data, match);
	});
	if (sameMatchId === undefined) return null;

	const hints = await trx
		.selectFrom("IngestedMatch")
		.select(["tournamentIdHint", "groupMatchIdHint", "lobbySetIdHint"])
		.where("id", "=", sameMatchId)
		.executeTakeFirstOrThrow();

	return { id: sameMatchId, data: storedDataById.get(sameMatchId)!, ...hints };
}

function newestFirst<T extends { createdAt: number }>(a: T[], b: T[]): T[] {
	return [...a, ...b]
		.sort((x, y) => y.createdAt - x.createdAt)
		.slice(0, MERGE_CANDIDATE_LIMIT);
}

/**
 * Orders candidates by how well their start explains a scan at `atSeconds`: most recent start at
 * or before it, else the nearest after (clock-skew allowance). Start alone would prefer whatever
 * started last, the wrong set for back-to-back rounds.
 */
function startedNearestBefore(
	column:
		| "TournamentMatch.startedAt"
		| "GroupMatch.createdAt"
		| "LobbySet.createdAt",
	atSeconds: number,
) {
	const start = sql.ref(column);
	return sql<number>`case when ${start} <= ${atSeconds} then 0 else 1 end, abs(${start} - ${atSeconds})`;
}

/** wall-clock ms → database timestamp (seconds) */
function toDbTimestamp(ms: number | null): number | null {
	return ms === null ? null : Math.floor(ms / 1000);
}

function matchHash({
	povUserId,
	match,
}: {
	povUserId: number | null;
	match: ScannerMatch;
}) {
	return createHash("sha256")
		.update(JSON.stringify([povUserId, match]))
		.digest("hex");
}

async function tournamentGames({
	userId,
	tournamentId,
	tournamentMatchIds,
	since,
}: {
	userId?: number;
	tournamentId?: number;
	tournamentMatchIds?: number[];
	since?: number;
}): Promise<IngestableGameWithContext[]> {
	const rows = await db
		.selectFrom("TournamentMatchGameResult")
		.innerJoin(
			"TournamentMatch",
			"TournamentMatch.id",
			"TournamentMatchGameResult.matchId",
		)
		.innerJoin(
			"TournamentStage",
			"TournamentStage.id",
			"TournamentMatch.stageId",
		)
		.select([
			"TournamentMatchGameResult.id as matchGameResultId",
			"TournamentMatchGameResult.matchId as tournamentMatchId",
			"TournamentMatchGameResult.number",
			"TournamentMatchGameResult.mode",
			"TournamentMatchGameResult.stageId",
			"TournamentMatchGameResult.winnerTeamId",
			"TournamentMatchGameResult.createdAt as playedAt",
			"TournamentStage.tournamentId",
			opponentOneId.as("opponentOneId"),
			opponentTwoId.as("opponentTwoId"),
		])
		// joined (not EXISTS) so the planner drives off the user's own
		// participation index instead of scanning the whole createdAt window
		.$if(userId !== undefined, (qb) =>
			qb.innerJoin("TournamentMatchGameResultParticipant", (join) =>
				join
					.onRef(
						"TournamentMatchGameResultParticipant.matchGameResultId",
						"=",
						"TournamentMatchGameResult.id",
					)
					.on("TournamentMatchGameResultParticipant.userId", "=", userId!),
			),
		)
		.$if(tournamentId !== undefined, (qb) =>
			qb.where("TournamentStage.tournamentId", "=", tournamentId!),
		)
		.$if(tournamentMatchIds !== undefined, (qb) =>
			qb.where("TournamentMatchGameResult.matchId", "in", tournamentMatchIds!),
		)
		.$if(since !== undefined, (qb) =>
			qb.where("TournamentMatchGameResult.createdAt", ">=", since!),
		)
		.orderBy("TournamentMatchGameResult.createdAt", "asc")
		.orderBy("TournamentMatchGameResult.number", "asc")
		.execute();

	const rostersByTeamId = await teamRosters(
		rows.flatMap((row) => [row.opponentOneId, row.opponentTwoId]),
	);
	const participants = await gameParticipants(
		rows.map((row) => row.matchGameResultId),
	);
	const linkedNames = await linkedPlayerNamesByTarget(
		"tournamentMatchGameResultId",
		rows.map((row) => row.matchGameResultId),
	);

	return rows.map((row) => {
		const loserTeamId =
			row.winnerTeamId === row.opponentOneId
				? row.opponentTwoId
				: row.winnerTeamId === row.opponentTwoId
					? row.opponentOneId
					: null;

		const winnerRoster = rostersByTeamId.get(row.winnerTeamId);
		const loserRoster =
			loserTeamId !== null ? rostersByTeamId.get(loserTeamId) : undefined;
		const activeRosters = participants.get(row.matchGameResultId);

		return {
			target: {
				type: "tournament",
				matchGameResultId: row.matchGameResultId,
				tournamentMatchId: row.tournamentMatchId,
			},
			context: { type: "tournament", tournamentId: row.tournamentId },
			mapIndex: row.number - 1,
			mode: row.mode,
			stageId: row.stageId,
			winnerUserIds: activeRosters?.get(row.winnerTeamId) ?? [],
			loserUserIds:
				loserTeamId !== null ? (activeRosters?.get(loserTeamId) ?? []) : [],
			inGameNameByUserId: new Map([
				...(winnerRoster?.inGameNameByUserId ?? []),
				...(loserRoster?.inGameNameByUserId ?? []),
			]),
			playedAt: row.playedAt,
			linkedPlayerNames: linkedNames.get(row.matchGameResultId) ?? null,
		};
	});
}

interface Roster {
	userIds: number[];
	inGameNameByUserId: Map<number, string>;
}

async function teamRosters(teamIds: Array<number | null>) {
	const uniqueTeamIds = [
		...new Set(teamIds.filter((id): id is number => id !== null)),
	];
	if (uniqueTeamIds.length === 0) return new Map<number, Roster>();

	const members = await db
		.selectFrom("TournamentTeamMember")
		.innerJoin("User", "User.id", "TournamentTeamMember.userId")
		.select((eb) => [
			"TournamentTeamMember.tournamentTeamId",
			"TournamentTeamMember.userId",
			eb.fn
				.coalesce("TournamentTeamMember.inGameName", "User.inGameName")
				.as("inGameName"),
		])
		.where("TournamentTeamMember.tournamentTeamId", "in", uniqueTeamIds)
		.execute();

	const result = new Map<number, Roster>();
	for (const member of members) {
		const roster = result.get(member.tournamentTeamId) ?? emptyRoster();
		roster.userIds.push(member.userId);
		if (member.inGameName) {
			roster.inGameNameByUserId.set(member.userId, member.inGameName);
		}
		result.set(member.tournamentTeamId, roster);
	}

	return result;
}

function emptyRoster(): Roster {
	return { userIds: [], inGameNameByUserId: new Map() };
}

/** Each game's active rosters: the user ids who played it, keyed by game result id, then by tournament team id. */
async function gameParticipants(matchGameResultIds: number[]) {
	const result = new Map<number, Map<number, number[]>>();
	if (matchGameResultIds.length === 0) return result;

	const rows = await db
		.selectFrom("TournamentMatchGameResultParticipant")
		.select(["matchGameResultId", "tournamentTeamId", "userId"])
		.where("matchGameResultId", "in", matchGameResultIds)
		.execute();

	for (const row of rows) {
		const byTeamId =
			result.get(row.matchGameResultId) ?? new Map<number, number[]>();
		byTeamId.set(row.tournamentTeamId, [
			...(byTeamId.get(row.tournamentTeamId) ?? []),
			row.userId,
		]);
		result.set(row.matchGameResultId, byTeamId);
	}

	return result;
}

async function sendouqGames({
	groupMatchId,
	userId,
	since,
}: {
	groupMatchId?: number;
	userId?: number;
	since?: number;
}): Promise<IngestableGameWithContext[]> {
	const rows = await db
		.selectFrom("GroupMatchMap")
		.innerJoin("GroupMatch", "GroupMatch.id", "GroupMatchMap.matchId")
		.select((eb) => [
			"GroupMatchMap.id as groupMatchMapId",
			"GroupMatchMap.matchId as groupMatchId",
			"GroupMatchMap.index as mapIndex",
			"GroupMatchMap.mode",
			"GroupMatchMap.stageId",
			"GroupMatchMap.winnerGroupId",
			"GroupMatch.alphaGroupId",
			"GroupMatch.bravoGroupId",
			// the map's own report is when it was played; the match's creation is
			// only when the set was made, and is shared by all of its maps
			eb.fn
				.coalesce("GroupMatchMap.reportedAt", "GroupMatch.createdAt")
				.as("playedAt"),
		])
		.$if(groupMatchId !== undefined, (qb) =>
			qb
				.where("GroupMatchMap.matchId", "=", groupMatchId!)
				.where("GroupMatchMap.winnerGroupId", "is not", null),
		)
		// joined (not EXISTS) so the planner drives off the user's own
		// membership index instead of scanning the whole createdAt window
		.$if(userId !== undefined, (qb) =>
			qb.innerJoin("GroupMember", (join) =>
				join
					.on("GroupMember.userId", "=", userId!)
					.on((eb) =>
						eb.or([
							eb("GroupMember.groupId", "=", eb.ref("GroupMatch.alphaGroupId")),
							eb("GroupMember.groupId", "=", eb.ref("GroupMatch.bravoGroupId")),
						]),
					),
			),
		)
		.$if(since !== undefined, (qb) =>
			qb
				.where("GroupMatch.createdAt", ">=", since!)
				.where("GroupMatchMap.winnerGroupId", "is not", null),
		)
		.orderBy("GroupMatch.createdAt", "asc")
		.orderBy("GroupMatchMap.index", "asc")
		.execute();

	const rostersByGroupId = await groupRosters(
		rows.flatMap((row) => [row.alphaGroupId, row.bravoGroupId]),
	);
	const linkedNames = await linkedPlayerNamesByTarget(
		"groupMatchMapId",
		rows.map((row) => row.groupMatchMapId),
	);

	return rows.map((row) => {
		const loserGroupId =
			row.winnerGroupId === row.alphaGroupId
				? row.bravoGroupId
				: row.winnerGroupId === row.bravoGroupId
					? row.alphaGroupId
					: null;

		const winnerRoster =
			row.winnerGroupId !== null
				? rostersByGroupId.get(row.winnerGroupId)
				: undefined;
		const loserRoster =
			loserGroupId !== null ? rostersByGroupId.get(loserGroupId) : undefined;

		return {
			target: {
				type: "sendouq",
				groupMatchMapId: row.groupMatchMapId,
				groupMatchId: row.groupMatchId,
			},
			context: { type: "sendouq", groupMatchId: row.groupMatchId },
			mapIndex: row.mapIndex,
			mode: row.mode,
			stageId: row.stageId,
			winnerUserIds: winnerRoster?.userIds ?? [],
			loserUserIds: loserRoster?.userIds ?? [],
			inGameNameByUserId: new Map([
				...(winnerRoster?.inGameNameByUserId ?? []),
				...(loserRoster?.inGameNameByUserId ?? []),
			]),
			playedAt: row.playedAt,
			linkedPlayerNames: linkedNames.get(row.groupMatchMapId) ?? null,
		};
	});
}

async function groupRosters(groupIds: number[]) {
	const uniqueGroupIds = [...new Set(groupIds)];
	if (uniqueGroupIds.length === 0) return new Map<number, Roster>();

	const members = await db
		.selectFrom("GroupMember")
		.innerJoin("User", "User.id", "GroupMember.userId")
		.select(["GroupMember.groupId", "GroupMember.userId", "User.inGameName"])
		.where("GroupMember.groupId", "in", uniqueGroupIds)
		.execute();

	const result = new Map<number, Roster>();
	for (const member of members) {
		const roster = result.get(member.groupId) ?? emptyRoster();
		roster.userIds.push(member.userId);
		if (member.inGameName) {
			roster.inGameNameByUserId.set(member.userId, member.inGameName);
		}
		result.set(member.groupId, roster);
	}

	return result;
}

/** Winner-first player names of each game's earliest linked ingest with recognizable names, keyed by the link target column's value. */
async function linkedPlayerNamesByTarget(
	column: "tournamentMatchGameResultId" | "groupMatchMapId" | "lobbyGameId",
	targetIds: number[],
) {
	const result = new Map<number, string[]>();
	if (targetIds.length === 0) return result;

	const rows = await db
		.selectFrom("IngestedMatchLink")
		.innerJoin(
			"IngestedMatch",
			"IngestedMatch.id",
			"IngestedMatchLink.ingestedMatchId",
		)
		.select([`IngestedMatchLink.${column} as targetId`, "IngestedMatch.data"])
		.where(`IngestedMatchLink.${column}`, "in", targetIds)
		.orderBy("IngestedMatchLink.createdAt", "asc")
		.orderBy("IngestedMatchLink.id", "asc")
		.execute();

	for (const row of rows) {
		if (row.targetId === null || result.has(row.targetId)) continue;
		// names only, the timelines are left compressed
		const names = Scoreboards.recognizablePlayerNames(
			StoredMatches.fromStored({ data: row.data, timelines: null }),
		);
		if (names) result.set(row.targetId, names);
	}

	return result;
}

async function isLinkedToGame(
	trx: Transaction<DB>,
	{ ingestedMatchId, game }: { ingestedMatchId: number; game: IngestableGame },
) {
	const existing = await trx
		.selectFrom("IngestedMatchLink")
		.select("IngestedMatchLink.id")
		.where("IngestedMatchLink.ingestedMatchId", "=", ingestedMatchId)
		.where((eb) => {
			const { target } = game;
			switch (target.type) {
				case "tournament":
					return eb(
						"IngestedMatchLink.tournamentMatchGameResultId",
						"=",
						target.matchGameResultId,
					);
				case "sendouq":
					return eb(
						"IngestedMatchLink.groupMatchMapId",
						"=",
						target.groupMatchMapId,
					);
				case "lobby":
					return eb("IngestedMatchLink.lobbyGameId", "=", target.lobbyGameId);
				default:
					assertUnreachable(target);
			}
		})
		.executeTakeFirst();

	return existing !== undefined;
}

/** Whether another of the POV user's stored matches already links to the game: each sender's scans of a game count once. */
async function isGameLinkedByAnotherMatch(
	trx: Transaction<DB>,
	{ ingestedMatchId, game }: { ingestedMatchId: number; game: IngestableGame },
	povUserId: number | null,
) {
	if (povUserId === null) return false;

	const existing = await trx
		.selectFrom("IngestedMatchLink")
		.innerJoin(
			"IngestedMatch",
			"IngestedMatch.id",
			"IngestedMatchLink.ingestedMatchId",
		)
		.select("IngestedMatchLink.id")
		.where((eb) => {
			const { target } = game;
			switch (target.type) {
				case "tournament":
					return eb(
						"IngestedMatchLink.tournamentMatchGameResultId",
						"=",
						target.matchGameResultId,
					);
				case "sendouq":
					return eb(
						"IngestedMatchLink.groupMatchMapId",
						"=",
						target.groupMatchMapId,
					);
				case "lobby":
					return eb("IngestedMatchLink.lobbyGameId", "=", target.lobbyGameId);
				default:
					assertUnreachable(target);
			}
		})
		.where("IngestedMatch.povUserId", "=", povUserId)
		.where("IngestedMatchLink.ingestedMatchId", "!=", ingestedMatchId)
		.executeTakeFirst();

	return existing !== undefined;
}

async function reportPovWeapon(
	trx: Transaction<DB>,
	{
		ingestedMatchId,
		match,
		game,
	}: { ingestedMatchId: number; match: ScannerMatch; game: IngestableGame },
	povUserId: number | null,
) {
	if (povUserId === null) return;
	const weaponSplId = Scoreboards.povWeaponId({ match, game, povUserId });
	if (weaponSplId === null) return;

	await trx
		.insertInto("ReportedWeapon")
		.values({
			tournamentMatchId:
				game.target.type === "tournament"
					? game.target.tournamentMatchId
					: null,
			groupMatchId:
				game.target.type === "sendouq" ? game.target.groupMatchId : null,
			lobbySetId: game.target.type === "lobby" ? game.target.lobbySetId : null,
			mapIndex: game.mapIndex,
			userId: povUserId,
			weaponSplId,
			ingestedMatchId,
			// season stats bucket by it, and a scan can arrive long after the game
			createdAt: game.playedAt,
		})
		.onConflict((oc) =>
			oc
				.columns([targetMatchColumn(game.target), "mapIndex", "userId"])
				.doNothing(),
		)
		.execute();
}

function targetMatchColumn(target: Scoreboards.IngestableGameTarget) {
	switch (target.type) {
		case "tournament":
			return "tournamentMatchId" as const;
		case "sendouq":
			return "groupMatchId" as const;
		case "lobby":
			return "lobbySetId" as const;
		default:
			assertUnreachable(target);
	}
}

async function lobbyGames({
	lobbySetId,
	userId,
	since,
}: {
	lobbySetId?: number;
	userId?: number;
	since?: number;
}): Promise<IngestableGameWithContext[]> {
	const rows = await db
		.selectFrom("LobbyGame")
		.innerJoin("LobbySet", "LobbySet.id", "LobbyGame.setId")
		.select((eb) => [
			"LobbyGame.id as lobbyGameId",
			"LobbyGame.setId as lobbySetId",
			"LobbySet.lobbyId",
			"LobbyGame.index as mapIndex",
			"LobbyGame.mode",
			"LobbyGame.stageId",
			"LobbyGame.winnerSide",
			eb.fn
				.coalesce("LobbyGame.reportedAt", "LobbySet.createdAt")
				.as("playedAt"),
		])
		.where("LobbyGame.winnerSide", "is not", null)
		.$if(lobbySetId !== undefined, (qb) =>
			qb.where("LobbyGame.setId", "=", lobbySetId!),
		)
		.$if(userId !== undefined, (qb) =>
			qb.innerJoin("LobbySetParticipant", (join) =>
				join
					.onRef("LobbySetParticipant.setId", "=", "LobbySet.id")
					.on("LobbySetParticipant.userId", "=", userId!)
					.on("LobbySetParticipant.side", "is not", null),
			),
		)
		.$if(since !== undefined, (qb) =>
			qb.where("LobbySet.createdAt", ">=", since!),
		)
		.orderBy("LobbySet.createdAt", "asc")
		.orderBy("LobbyGame.index", "asc")
		.execute();

	const rostersBySetId = await lobbySetRosters(
		rows.map((row) => row.lobbySetId),
	);
	const linkedNames = await linkedPlayerNamesByTarget(
		"lobbyGameId",
		rows.map((row) => row.lobbyGameId),
	);

	return rows.map((row) => {
		const rosters = rostersBySetId.get(row.lobbySetId);
		const winnerSide = row.winnerSide!;
		const loserSide = winnerSide === "ALPHA" ? "BRAVO" : "ALPHA";

		return {
			target: {
				type: "lobby",
				lobbyGameId: row.lobbyGameId,
				lobbySetId: row.lobbySetId,
				lobbyId: row.lobbyId,
			},
			context: { type: "lobby", lobbySetId: row.lobbySetId },
			mapIndex: row.mapIndex,
			mode: row.mode,
			stageId: row.stageId,
			winnerUserIds: rosters?.[winnerSide].userIds ?? [],
			loserUserIds: rosters?.[loserSide].userIds ?? [],
			inGameNameByUserId: new Map([
				...(rosters?.ALPHA.inGameNameByUserId ?? []),
				...(rosters?.BRAVO.inGameNameByUserId ?? []),
			]),
			playedAt: row.playedAt,
			linkedPlayerNames: linkedNames.get(row.lobbyGameId) ?? null,
		};
	});
}

async function lobbySetRosters(setIds: number[]) {
	const uniqueSetIds = [...new Set(setIds)];
	const result = new Map<number, { ALPHA: Roster; BRAVO: Roster }>();
	if (uniqueSetIds.length === 0) return result;

	const members = await db
		.selectFrom("LobbySetParticipant")
		.innerJoin("User", "User.id", "LobbySetParticipant.userId")
		.select([
			"LobbySetParticipant.setId",
			"LobbySetParticipant.userId",
			"LobbySetParticipant.side",
			"User.inGameName",
		])
		.where("LobbySetParticipant.setId", "in", uniqueSetIds)
		.where("LobbySetParticipant.side", "is not", null)
		.execute();

	for (const member of members) {
		if (!member.side) continue;

		const rosters = result.get(member.setId) ?? {
			ALPHA: emptyRoster(),
			BRAVO: emptyRoster(),
		};
		rosters[member.side].userIds.push(member.userId);
		if (member.inGameName) {
			rosters[member.side].inGameNameByUserId.set(
				member.userId,
				member.inGameName,
			);
		}
		result.set(member.setId, rosters);
	}

	return result;
}

function storedColumns(match: ScannerMatch) {
	const { data, timelines } = StoredMatches.toStored(match);

	return { data: JSON.stringify(data), timelines };
}
