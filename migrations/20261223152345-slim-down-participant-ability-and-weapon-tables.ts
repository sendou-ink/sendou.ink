import { type Kysely, sql } from "kysely";

const REBUILT_TABLES = [
	"TournamentMatchGameResultParticipant",
	"BuildWeaponAbility",
	"GroupMember",
	"ReportedWeapon",
];

/**
 * Takes ~200MB of repeated keys out of the database. The participant, build ability and group member
 * tables are stored by their unique key (`without rowid`) instead of next to indexes repeating it. A
 * reported weapon is of one kind of match, so its uniqueness per kind moves to partial indexes that
 * leave out the rows of the other kinds.
 */
export async function up(db: Kysely<any>): Promise<void> {
	// a no-op inside a transaction, and needed off so copying doesn't look up the parents of every row
	await sql`pragma foreign_keys = off`.execute(db);

	try {
		await db.transaction().execute(async (trx) => {
			await rebuildParticipants(trx);
			await rebuildBuildAbilities(trx);
			await rebuildGroupMembers(trx);
			await rebuildReportedWeapons(trx);

			for (const table of REBUILT_TABLES) {
				const violations =
					await sql`pragma foreign_key_check(${sql.table(table)})`.execute(trx);
				if (violations.rows.length > 0) {
					throw new Error(
						`foreign key check failed: ${JSON.stringify(violations.rows.slice(0, 5))}`,
					);
				}

				// the stats went with the old table, and deleting a build needs them for its skip-scan
				await sql`analyze ${sql.table(table)}`.execute(trx);
			}
		});
	} finally {
		await sql`pragma foreign_keys = on`.execute(db);
	}
}

async function rebuildParticipants(trx: Kysely<any>) {
	await sql`
		create table "TournamentMatchGameResultParticipant_new" (
			"matchGameResultId" integer not null,
			"userId" integer not null,
			"tournamentTeamId" integer,
			primary key ("matchGameResultId", "userId") on conflict rollback,
			foreign key ("matchGameResultId") references "TournamentMatchGameResult" ("id") on delete cascade,
			foreign key ("userId") references "User" ("id") on delete cascade,
			foreign key ("tournamentTeamId") references "TournamentTeam" ("id") on delete cascade
		) strict, without rowid
	`.execute(trx);
	await sql`
		insert into "TournamentMatchGameResultParticipant_new" ("matchGameResultId", "userId", "tournamentTeamId")
		select "matchGameResultId", "userId", "tournamentTeamId" from "TournamentMatchGameResultParticipant"
		order by "matchGameResultId", "userId"
	`.execute(trx);
	await replaceWithNew(trx, "TournamentMatchGameResultParticipant");

	await trx.schema
		.createIndex("tournament_match_game_result_participant_user_id")
		.on("TournamentMatchGameResultParticipant")
		.column("userId")
		.execute();
	await trx.schema
		.createIndex("tournament_match_game_result_participant_team_id_user_id")
		.on("TournamentMatchGameResultParticipant")
		.columns(["tournamentTeamId", "userId"])
		.execute();
}

async function rebuildBuildAbilities(trx: Kysely<any>) {
	await sql`
		create table "BuildWeaponAbility_new" (
			"canonicalWeaponSplId" integer not null,
			"buildId" integer not null,
			"ability" text not null,
			"abilityPoints" integer not null,
			primary key ("canonicalWeaponSplId", "buildId", "ability") on conflict rollback,
			foreign key ("buildId") references "Build" ("id") on delete cascade
		) strict, without rowid
	`.execute(trx);
	await sql`
		insert into "BuildWeaponAbility_new" ("canonicalWeaponSplId", "buildId", "ability", "abilityPoints")
		select "canonicalWeaponSplId", "buildId", "ability", "abilityPoints" from "BuildWeaponAbility"
		order by "canonicalWeaponSplId", "buildId", "ability"
	`.execute(trx);
	await replaceWithNew(trx, "BuildWeaponAbility");

	await trx.schema
		.createIndex("build_weapon_ability_weapon_ability_ap")
		.on("BuildWeaponAbility")
		.columns(["canonicalWeaponSplId", "ability", "abilityPoints"])
		.execute();
}

async function rebuildGroupMembers(trx: Kysely<any>) {
	await sql`
		create table "GroupMember_new" (
			"groupId" integer not null,
			"userId" integer not null,
			"createdAt" integer default (strftime('%s', 'now')) not null,
			"note" text,
			"missedReadyCheckAt" integer,
			"tierName" text,
			"tierIsPlus" integer default 0 not null,
			"addedByUserId" integer,
			primary key ("groupId", "userId") on conflict rollback,
			foreign key ("groupId") references "Group" ("id") on delete cascade,
			foreign key ("userId") references "User" ("id") on delete restrict,
			foreign key ("addedByUserId") references "User" ("id") on delete set null
		) strict, without rowid
	`.execute(trx);
	await sql`
		insert into "GroupMember_new" ("groupId", "userId", "createdAt", "note", "missedReadyCheckAt", "tierName", "tierIsPlus", "addedByUserId")
		select "groupId", "userId", "createdAt", "note", "missedReadyCheckAt", "tierName", "tierIsPlus", "addedByUserId" from "GroupMember"
		order by "groupId", "userId"
	`.execute(trx);
	await replaceWithNew(trx, "GroupMember");

	await trx.schema
		.createIndex("group_member_user_id_created_at")
		.on("GroupMember")
		.columns(["userId", "createdAt"])
		.execute();
}

async function rebuildReportedWeapons(trx: Kysely<any>) {
	await sql`
		create table "ReportedWeapon_new" (
			"groupMatchId" integer,
			"tournamentMatchId" integer,
			"lobbySetId" integer,
			"mapIndex" integer not null,
			"weaponSplId" integer not null,
			"userId" integer not null,
			"createdAt" integer default (strftime('%s', 'now')) not null,
			"ingestedMatchId" integer,
			foreign key ("groupMatchId") references "GroupMatch" ("id") on delete cascade,
			foreign key ("tournamentMatchId") references "TournamentMatch" ("id") on delete cascade,
			foreign key ("lobbySetId") references "LobbySet" ("id") on delete cascade,
			foreign key ("userId") references "User" ("id") on delete restrict,
			foreign key ("ingestedMatchId") references "IngestedMatch" ("id") on delete cascade,
			check (
				("groupMatchId" is not null) + ("tournamentMatchId" is not null) + ("lobbySetId" is not null) = 1
			)
		) strict
	`.execute(trx);
	await sql`
		insert into "ReportedWeapon_new" ("groupMatchId", "tournamentMatchId", "lobbySetId", "mapIndex", "weaponSplId", "userId", "createdAt", "ingestedMatchId")
		select "groupMatchId", "tournamentMatchId", "lobbySetId", "mapIndex", "weaponSplId", "userId", "createdAt", "ingestedMatchId" from "ReportedWeapon"
		order by "rowid"
	`.execute(trx);
	await replaceWithNew(trx, "ReportedWeapon");

	for (const [name, matchColumn] of [
		["reported_weapon_group_match_map_user", "groupMatchId"],
		["reported_weapon_tournament_match_map_user", "tournamentMatchId"],
		["reported_weapon_lobby_set_map_user", "lobbySetId"],
	]) {
		await trx.schema
			.createIndex(name)
			.on("ReportedWeapon")
			.columns([matchColumn, "mapIndex", "userId"])
			.unique()
			.where(sql.ref(matchColumn), "is not", null)
			.execute();
	}

	await trx.schema
		.createIndex("reported_weapon_user_created_at_weapon")
		.on("ReportedWeapon")
		.columns(["userId", "createdAt", "weaponSplId"])
		.execute();
	await trx.schema
		.createIndex("reported_weapon_group_match_user_weapon")
		.on("ReportedWeapon")
		.columns(["groupMatchId", "userId", "weaponSplId"])
		.execute();
	await trx.schema
		.createIndex("reported_weapon_tournament_created_at")
		.on("ReportedWeapon")
		.columns(["createdAt", "userId", "weaponSplId", "tournamentMatchId"])
		.where(sql.ref("tournamentMatchId"), "is not", null)
		.execute();
	await trx.schema
		.createIndex("reported_weapon_ingested_match_id")
		.on("ReportedWeapon")
		.column("ingestedMatchId")
		.where(sql.ref("ingestedMatchId"), "is not", null)
		.execute();
}

async function replaceWithNew(trx: Kysely<any>, table: string) {
	await trx.schema.dropTable(table).execute();
	await trx.schema.alterTable(`${table}_new`).renameTo(table).execute();
}
