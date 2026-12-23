import type { NotNull, Transaction } from "kysely";
import { db } from "~/db/sql";
import type { DB, TablesInsertable } from "~/db/tables";
import { actorId } from "~/features/auth/core/user.server";
import * as Seasons from "~/features/mmr/core/Seasons";
import type {
	MainWeaponId,
	ModeShort,
	StageId,
} from "~/modules/in-game-lists/types";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { groupMemberOfSeasonSql, isMemberOfMatch } from "~/utils/kysely.server";

export async function upsertOwn({
	groupMatchId,
	mapIndex,
	weaponSplId,
}: Omit<TablesInsertable["ReportedWeapon"], "userId"> & {
	groupMatchId: number;
	mapIndex: number;
}) {
	await deleteOwn({
		matchColumn: "groupMatchId",
		matchId: groupMatchId,
		mapIndex,
	});

	await db
		.insertInto("ReportedWeapon")
		.values({ groupMatchId, mapIndex, userId: actorId(), weaponSplId })
		.execute();
}

export async function deleteByMatchId(matchId: number, trx?: Transaction<DB>) {
	await (trx ?? db)
		.deleteFrom("ReportedWeapon")
		.where("groupMatchId", "=", matchId)
		.execute();
}

export async function deleteOwnByMapIndex({
	matchId,
	mapIndex,
}: {
	matchId: number;
	mapIndex: number;
}) {
	await deleteOwn({ matchColumn: "groupMatchId", matchId, mapIndex });
}

export async function deleteByMapIndex(
	{
		matchId,
		mapIndex,
	}: {
		matchId: number;
		mapIndex: number;
	},
	trx?: Transaction<DB>,
) {
	await (trx ?? db)
		.deleteFrom("ReportedWeapon")
		.where("groupMatchId", "=", matchId)
		.where("mapIndex", "=", mapIndex)
		.execute();
}

export async function findByMatchId(matchId: number) {
	const rows = await db
		.selectFrom("ReportedWeapon")
		.select([
			"ReportedWeapon.groupMatchId",
			"ReportedWeapon.mapIndex",
			"ReportedWeapon.weaponSplId",
			"ReportedWeapon.userId",
		])
		.where("ReportedWeapon.groupMatchId", "=", matchId)
		.orderBy("ReportedWeapon.mapIndex", "asc")
		.orderBy("ReportedWeapon.userId", "asc")
		.$narrowType<{ groupMatchId: NotNull }>()
		.execute();

	return rows.length > 0 ? rows : null;
}

/** Reports the actor's weapon for a map of a lobby set, replacing an earlier report. */
export async function upsertOwnLobby({
	lobbySetId,
	mapIndex,
	weaponSplId,
}: {
	lobbySetId: number;
	mapIndex: number;
	weaponSplId: MainWeaponId;
}) {
	await db.transaction().execute(async (trx) => {
		await deleteOwn(
			{ matchColumn: "lobbySetId", matchId: lobbySetId, mapIndex },
			trx,
		);

		await trx
			.insertInto("ReportedWeapon")
			.values({ lobbySetId, mapIndex, userId: actorId(), weaponSplId })
			.execute();
	});
}

export async function deleteOwnByLobbySetMapIndex({
	lobbySetId,
	mapIndex,
}: {
	lobbySetId: number;
	mapIndex: number;
}) {
	await deleteOwn({ matchColumn: "lobbySetId", matchId: lobbySetId, mapIndex });
}

/** Deletes everyone's weapons of the map, e.g. when its report is undone. */
export async function deleteByLobbySetMapIndex(
	{ lobbySetId, mapIndex }: { lobbySetId: number; mapIndex: number },
	trx?: Transaction<DB>,
) {
	await (trx ?? db)
		.deleteFrom("ReportedWeapon")
		.where("lobbySetId", "=", lobbySetId)
		.where("mapIndex", "=", mapIndex)
		.execute();
}

/** Weapons reported (by hand or by the scanner) for the maps of the lobby's sets. */
export function findAllByLobbyId(lobbyId: number) {
	return db
		.selectFrom("ReportedWeapon")
		.innerJoin("LobbySet", "LobbySet.id", "ReportedWeapon.lobbySetId")
		.select([
			"ReportedWeapon.lobbySetId",
			"ReportedWeapon.mapIndex",
			"ReportedWeapon.weaponSplId",
			"ReportedWeapon.userId",
		])
		.where("LobbySet.lobbyId", "=", lobbyId)
		.$narrowType<{ lobbySetId: NotNull }>()
		.execute();
}

export async function upsertOwnTournament({
	tournamentMatchId,
	mapIndex,
	weaponSplId,
	createdAt,
}: Omit<TablesInsertable["ReportedWeapon"], "userId"> & {
	tournamentMatchId: number;
	mapIndex: number;
	createdAt: number;
}) {
	await deleteOwn({
		matchColumn: "tournamentMatchId",
		matchId: tournamentMatchId,
		mapIndex,
	});

	await db
		.insertInto("ReportedWeapon")
		.values({
			tournamentMatchId,
			mapIndex,
			userId: actorId(),
			weaponSplId,
			createdAt,
		})
		.execute();
}

export async function deleteOwnByMapIndexTournament({
	tournamentMatchId,
	mapIndex,
}: {
	tournamentMatchId: number;
	mapIndex: number;
}) {
	await deleteOwn({
		matchColumn: "tournamentMatchId",
		matchId: tournamentMatchId,
		mapIndex,
	});
}

/** Deletes weapons reported "in advance" for map indexes beyond the games played; called when a set ends to trim what score undos intentionally left dangling. */
export async function deleteExtraByTournamentMatchId(
	{
		tournamentMatchId,
		gameCount,
	}: {
		tournamentMatchId: number;
		gameCount: number;
	},
	trx?: Transaction<DB>,
) {
	await (trx ?? db)
		.deleteFrom("ReportedWeapon")
		.where("tournamentMatchId", "=", tournamentMatchId)
		.where("mapIndex", ">=", gameCount)
		.execute();
}

export async function findByTournamentMatchId(matchId: number) {
	const rows = await findByTournamentMatchIds([matchId]);

	return rows.length > 0 ? rows : null;
}

/** Reported weapons of several tournament matches in one query, ordered by match, map index and user. */
export async function findByTournamentMatchIds(matchIds: number[]) {
	return db
		.selectFrom("ReportedWeapon")
		.select([
			"ReportedWeapon.tournamentMatchId",
			"ReportedWeapon.mapIndex",
			"ReportedWeapon.weaponSplId",
			"ReportedWeapon.userId",
		])
		.where("ReportedWeapon.tournamentMatchId", "in", matchIds)
		.orderBy("ReportedWeapon.tournamentMatchId", "asc")
		.orderBy("ReportedWeapon.mapIndex", "asc")
		.orderBy("ReportedWeapon.userId", "asc")
		.$narrowType<{ tournamentMatchId: NotNull; mapIndex: NotNull }>()
		.execute();
}

/** A user's reported weapons across SendouQ matches and finalized tournaments within the season's date range. */
export async function findSeasonReportedWeaponsByUserId({
	userId,
	season,
}: {
	userId: number;
	season: number;
}): Promise<Array<{ weaponSplId: MainWeaponId; count: number }>> {
	const { starts, ends } = Seasons.nthToReportingDateRange(season);

	const weaponCounts = db
		.selectFrom("ReportedWeapon")
		.select(({ fn }) => [
			"ReportedWeapon.weaponSplId",
			fn.countAll<number>().as("count"),
		])
		.where("ReportedWeapon.userId", "=", userId)
		.where("ReportedWeapon.createdAt", ">=", dateToDatabaseTimestamp(starts))
		.where("ReportedWeapon.createdAt", "<=", dateToDatabaseTimestamp(ends))
		.groupBy("ReportedWeapon.weaponSplId");

	const sendouqWeapons = weaponCounts.where(
		"ReportedWeapon.groupMatchId",
		"is not",
		null,
	);

	const tournamentWeapons = weaponCounts
		.innerJoin(
			"TournamentMatch",
			"TournamentMatch.id",
			"ReportedWeapon.tournamentMatchId",
		)
		.innerJoin(
			"TournamentStage",
			"TournamentStage.id",
			"TournamentMatch.stageId",
		)
		.innerJoin("Tournament", "Tournament.id", "TournamentStage.tournamentId")
		.where("Tournament.isFinalized", "=", 1);

	return db
		.selectFrom(sendouqWeapons.unionAll(tournamentWeapons).as("merged"))
		.select(({ fn }) => [
			"merged.weaponSplId",
			fn.sum<number>("merged.count").as("count"),
		])
		.groupBy("merged.weaponSplId")
		.orderBy("count", "desc")
		.execute();
}

export interface WeaponUsageStat {
	type: "SELF" | "MATE" | "ENEMY";
	weaponSplId: MainWeaponId;
	count: number;
	wins: number;
	losses: number;
}

/** How often a user and their mates/enemies used each weapon on a stage and mode during a season, with win/loss counts. */
export async function findAllWeaponUsageStats({
	userId,
	mode,
	stageId,
	season,
}: {
	userId: number;
	mode: ModeShort;
	stageId: StageId;
	season: number;
}): Promise<WeaponUsageStat[]> {
	const { starts, ends } = Seasons.nthToReportingDateRange(season);

	const rows = await db
		.selectFrom("GroupMember")
		// cross join pins the join order so SQLite starts from the user's own
		// groups instead of scanning every GroupMatch in the season's date range
		.crossJoin("GroupMatch")
		.leftJoin("GroupMatchMap", "GroupMatchMap.matchId", "GroupMatch.id")
		.innerJoin("ReportedWeapon", (join) =>
			join
				.onRef("ReportedWeapon.groupMatchId", "=", "GroupMatch.id")
				.onRef("ReportedWeapon.mapIndex", "=", "GroupMatchMap.index"),
		)
		.select((eb) => [
			"ReportedWeapon.weaponSplId",
			"ReportedWeapon.userId as weaponUserId",
			"GroupMatchMap.winnerGroupId",
			"GroupMember.groupId as ownerGroupId",
			eb
				.selectFrom("GroupMember as weaponGroupMember")
				.select("weaponGroupMember.groupId")
				.whereRef("weaponGroupMember.userId", "=", "ReportedWeapon.userId")
				.where((weaponEb) =>
					weaponEb("weaponGroupMember.groupId", "in", [
						weaponEb.ref("GroupMatch.alphaGroupId"),
						weaponEb.ref("GroupMatch.bravoGroupId"),
					]),
				)
				.as("weaponUserGroupId"),
		])
		.where("GroupMember.userId", "=", userId)
		.where(groupMemberOfSeasonSql(season))
		.where(isMemberOfMatch)
		.where("GroupMatch.createdAt", ">=", dateToDatabaseTimestamp(starts))
		.where("GroupMatch.createdAt", "<=", dateToDatabaseTimestamp(ends))
		.where("GroupMatchMap.mode", "=", mode)
		.where("GroupMatchMap.stageId", "=", stageId)
		.where("GroupMatchMap.winnerGroupId", "is not", null)
		.execute();

	const result: WeaponUsageStat[] = [];

	const addDelta = (
		stat: Omit<WeaponUsageStat, "count" | "wins" | "losses"> & { won: boolean },
	) => {
		const existing = result.find(
			(s) => s.weaponSplId === stat.weaponSplId && s.type === stat.type,
		);

		if (existing) {
			existing.count += 1;
			if (stat.won) {
				existing.wins += 1;
			} else {
				existing.losses += 1;
			}
		} else {
			result.push({
				...stat,
				count: 1,
				wins: stat.won ? 1 : 0,
				losses: stat.won ? 0 : 1,
			});
		}
	};

	for (const row of rows) {
		const type =
			row.weaponUserId === userId
				? "SELF"
				: row.weaponUserGroupId === row.ownerGroupId
					? "MATE"
					: "ENEMY";

		const targetWon = row.winnerGroupId === row.ownerGroupId;

		addDelta({
			type,
			weaponSplId: row.weaponSplId,
			won: type === "ENEMY" ? !targetWon : targetWon,
		});
	}

	return result.sort((a, b) => b.count - a.count);
}

/** Deletes the actor's weapon for a map of a SendouQ match, lobby set or tournament match. */
function deleteOwn(
	{
		matchColumn,
		matchId,
		mapIndex,
	}: {
		matchColumn: "groupMatchId" | "lobbySetId" | "tournamentMatchId";
		matchId: number;
		mapIndex: number;
	},
	trx?: Transaction<DB>,
) {
	return (trx ?? db)
		.deleteFrom("ReportedWeapon")
		.where(matchColumn, "=", matchId)
		.where("mapIndex", "=", mapIndex)
		.where("userId", "=", actorId())
		.execute();
}
