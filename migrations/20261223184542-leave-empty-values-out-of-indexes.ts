import { type Kysely, sql } from "kysely";

const REBUILT_TABLES = ["PlusVote", "Skill"];
const REINDEXED_TABLES = ["GroupMatchMap", "Group", "TournamentMatch"];

/**
 * Takes ~125MB of index entries nothing looks up out of the database. Indexes of mostly empty columns
 * become partial, two that no query uses are dropped and Plus Server votes are stored by their unique
 * key (`without rowid`) instead of next to indexes repeating it. `Skill` is rebuilt as its uniqueness
 * per tournament was a table constraint, which can't be partial.
 */
export async function up(db: Kysely<any>): Promise<void> {
	// a no-op inside a transaction, and needed off so copying doesn't look up the parents of every row
	await sql`pragma foreign_keys = off`.execute(db);

	try {
		await db.transaction().execute(async (trx) => {
			await rebuildPlusVotes(trx);
			await rebuildSkills(trx);

			for (const [name, table, column] of [
				["group_match_map_winner_group_id", "GroupMatchMap", "winnerGroupId"],
				["group_team_id", "Group", "teamId"],
				["tournament_match_scheduled_at", "TournamentMatch", "scheduledAt"],
			]) {
				await trx.schema.dropIndex(name).execute();
				await createPartialIndex(trx, {
					name,
					table,
					columns: [column],
					notNullColumn: column,
				});
			}

			await trx.schema.dropIndex("group_match_map_reported_at").execute();
			await trx.schema
				.dropIndex("tournament_match_game_result_created_at")
				.execute();

			for (const table of REBUILT_TABLES) {
				const violations =
					await sql`pragma foreign_key_check(${sql.table(table)})`.execute(trx);
				if (violations.rows.length > 0) {
					throw new Error(
						`foreign key check failed: ${JSON.stringify(violations.rows.slice(0, 5))}`,
					);
				}
			}

			// the stats went with the old tables and indexes
			for (const table of [...REBUILT_TABLES, ...REINDEXED_TABLES]) {
				await sql`analyze ${sql.table(table)}`.execute(trx);
			}
		});
	} finally {
		await sql`pragma foreign_keys = on`.execute(db);
	}
}

async function rebuildPlusVotes(trx: Kysely<any>) {
	// the rename below fails while a view refers to the dropped table
	await trx.schema.dropView("PlusVotingResult").execute();

	await sql`
		create table "PlusVote_new" (
			"month" integer not null,
			"year" integer not null,
			"tier" integer not null,
			"authorId" integer not null,
			"votedId" integer not null,
			"score" integer not null,
			"becomesValidAt" integer not null,
			primary key ("year", "month", "authorId", "votedId") on conflict rollback,
			foreign key ("authorId") references "User" ("id") on delete cascade,
			foreign key ("votedId") references "User" ("id") on delete cascade
		) strict, without rowid
	`.execute(trx);
	await sql`
		insert into "PlusVote_new" ("month", "year", "tier", "authorId", "votedId", "score", "becomesValidAt")
		select "month", "year", "tier", "authorId", "votedId", "score", "becomesValidAt" from "PlusVote"
		order by "year", "month", "authorId", "votedId"
	`.execute(trx);
	await replaceWithNew(trx, "PlusVote");

	await trx.schema
		.createIndex("plus_vote_year_month")
		.on("PlusVote")
		.columns(["year", "month", "votedId", "tier", "score"])
		.execute();

	await sql`
		create view "PlusVotingResult" as
		select
			"votedId",
			"tier",
			avg("score") as "score",
			"month",
			"year",
			exists (
				select
					1
				from
					"PlusSuggestion"
				where
					"PlusSuggestion"."month" = "PlusVote"."month"
					and "PlusSuggestion"."year" = "PlusVote"."year"
					and "PlusSuggestion"."suggestedId" = "PlusVote"."votedId"
					and "PlusSuggestion"."tier" = "PlusVote"."tier"
			) as "wasSuggested"
		from
			"PlusVote"
		group by
			"votedId",
			"tier",
			"month",
			"year"
	`.execute(trx);
}

async function rebuildSkills(trx: Kysely<any>) {
	await sql`
		create table "Skill_new" (
			"id" integer primary key autoincrement,
			"mu" real not null,
			"sigma" real not null,
			"ordinal" real not null,
			"userId" integer,
			"identifier" text,
			"matchesCount" integer not null,
			"tournamentId" integer,
			"groupMatchId" integer,
			"season" integer not null,
			"createdAt" integer,
			foreign key ("userId") references "User" ("id") on delete cascade,
			foreign key ("tournamentId") references "Tournament" ("id") on delete restrict,
			foreign key ("groupMatchId") references "GroupMatch" ("id") on delete restrict
		) strict
	`.execute(trx);
	await sql`
		insert into "Skill_new" ("id", "mu", "sigma", "ordinal", "userId", "identifier", "matchesCount", "tournamentId", "groupMatchId", "season", "createdAt")
		select "id", "mu", "sigma", "ordinal", "userId", "identifier", "matchesCount", "tournamentId", "groupMatchId", "season", "createdAt" from "Skill"
		order by "id"
	`.execute(trx);
	// so the id of a deleted newest row is still never reused
	await sql`
		update "sqlite_sequence"
		set "seq" = (select "seq" from "sqlite_sequence" where "name" = 'Skill')
		where "name" = 'Skill_new'
	`.execute(trx);
	await replaceWithNew(trx, "Skill");

	await createPartialIndex(trx, {
		name: "skill_user_id_tournament_id",
		table: "Skill",
		columns: ["userId", "tournamentId"],
		notNullColumn: "tournamentId",
		isUnique: true,
	});
	await createPartialIndex(trx, {
		name: "skill_tournament_id",
		table: "Skill",
		columns: ["tournamentId"],
		notNullColumn: "tournamentId",
	});
	await createPartialIndex(trx, {
		name: "skill_group_match_id",
		table: "Skill",
		columns: ["groupMatchId"],
		notNullColumn: "groupMatchId",
	});
	await createPartialIndex(trx, {
		name: "skill_identifier",
		table: "Skill",
		columns: ["identifier"],
		notNullColumn: "identifier",
	});
	await createPartialIndex(trx, {
		name: "skill_season_identifier_leaderboard",
		table: "Skill",
		columns: ["season", "identifier", "ordinal", "matchesCount"],
		notNullColumn: "identifier",
	});
	await createPartialIndex(trx, {
		name: "skill_user_id_season",
		table: "Skill",
		columns: ["userId", "season"],
		notNullColumn: "userId",
	});
	await createPartialIndex(trx, {
		name: "skill_season_user_id_leaderboard",
		table: "Skill",
		columns: ["season", "userId", "groupMatchId", "ordinal", "matchesCount"],
		notNullColumn: "userId",
	});
}

async function createPartialIndex(
	trx: Kysely<any>,
	{
		name,
		table,
		columns,
		notNullColumn,
		isUnique = false,
	}: {
		name: string;
		table: string;
		columns: string[];
		notNullColumn: string;
		isUnique?: boolean;
	},
) {
	await trx.schema
		.createIndex(name)
		.on(table)
		.columns(columns)
		.$call((index) => (isUnique ? index.unique() : index))
		.where(sql.ref(notNullColumn), "is not", null)
		.execute();
}

async function replaceWithNew(trx: Kysely<any>, table: string) {
	await trx.schema.dropTable(table).execute();
	await trx.schema.alterTable(`${table}_new`).renameTo(table).execute();
}
