import { type Kysely, sql } from "kysely";

type LegacyCast = { platform: string; account: string; matchId: number };

type LegacyCastedMatchesInfo = {
	lockedMatches?: LegacyCast[];
	castedMatches?: LegacyCast[];
	castedMatchHistory?: Array<LegacyCast & { timestamp: number }>;
};

/**
 * Each cast channel gets an ordered stream queue. The casted match of a channel becomes its on-stream entry and the
 * matches locked for it held entries, `castedMatchesInfo` keeping only the cast history. A LAN station can be linked to
 * a cast channel, its queue then being the channel's stream queue.
 */
export async function up(db: Kysely<any>): Promise<void> {
	await db.transaction().execute(async (trx) => {
		await trx.schema
			.createTable("TournamentStreamQueueEntry")
			.addColumn("id", "integer", (col) => col.primaryKey().autoIncrement())
			.addColumn("tournamentId", "integer", (col) =>
				col.notNull().references("Tournament.id").onDelete("cascade"),
			)
			.addColumn("platform", "text", (col) => col.notNull())
			.addColumn("account", "text", (col) => col.notNull())
			.addColumn("position", "integer", (col) => col.notNull())
			.addColumn("matchId", "integer", (col) =>
				col.references("TournamentMatch.id").onDelete("set null"),
			)
			.addColumn("bracketIdx", "integer")
			.addColumn("roundNumber", "integer")
			.addColumn("teamOneId", "integer", (col) =>
				col.references("TournamentTeam.id").onDelete("set null"),
			)
			.addColumn("teamTwoId", "integer", (col) =>
				col.references("TournamentTeam.id").onDelete("set null"),
			)
			.addColumn("isHeld", "integer", (col) => col.notNull().defaultTo(0))
			.addColumn("isOnStream", "integer", (col) => col.notNull().defaultTo(0))
			.addColumn("createdAt", "integer", (col) =>
				col.notNull().defaultTo(sql`(strftime('%s', 'now'))`),
			)
			.modifyEnd(sql`strict`)
			.execute();

		await trx.schema
			.createIndex("tournament_stream_queue_entry_tournament_id")
			.on("TournamentStreamQueueEntry")
			.column("tournamentId")
			.execute();
		// a match is in at most one queue
		await trx.schema
			.createIndex("tournament_stream_queue_entry_match_id")
			.on("TournamentStreamQueueEntry")
			.column("matchId")
			.unique()
			.where("matchId", "is not", null)
			.execute();
		await trx.schema
			.createIndex("tournament_stream_queue_entry_team_one_id")
			.on("TournamentStreamQueueEntry")
			.column("teamOneId")
			.where("teamOneId", "is not", null)
			.execute();
		await trx.schema
			.createIndex("tournament_stream_queue_entry_team_two_id")
			.on("TournamentStreamQueueEntry")
			.column("teamTwoId")
			.where("teamTwoId", "is not", null)
			.execute();
		// a channel has at most one on-stream match
		await sql`
			create unique index "tournament_stream_queue_entry_on_stream"
			on "TournamentStreamQueueEntry" ("tournamentId", "platform", "account")
			where "isOnStream" = 1
		`.execute(trx);

		await trx.schema
			.alterTable("TournamentStation")
			.addColumn("castAccount", "text")
			.execute();

		const tournaments = await trx
			.selectFrom("Tournament")
			.select(["id", "castAccounts", "castedMatchesInfo", "isFinalized"])
			.where("castedMatchesInfo", "is not", null)
			.execute();

		const referencedMatchIds = tournaments.flatMap((tournament) => {
			const info = parsed<LegacyCastedMatchesInfo>(
				tournament.castedMatchesInfo,
			);
			return [
				...(info?.castedMatches ?? []),
				...(info?.lockedMatches ?? []),
			].map((cast) => cast.matchId);
		});
		const startedAtByMatchId = new Map<number, number | null>();
		for (const chunk of chunked(referencedMatchIds, 500)) {
			const rows = await trx
				.selectFrom("TournamentMatch")
				.select(["id", "startedAt"])
				.where("id", "in", chunk)
				.execute();
			for (const row of rows) startedAtByMatchId.set(row.id, row.startedAt);
		}

		const now = Math.floor(Date.now() / 1000);

		for (const tournament of tournaments) {
			const info =
				parsed<LegacyCastedMatchesInfo>(tournament.castedMatchesInfo) ?? {};
			const castedMatches = info.castedMatches ?? [];
			const lockedMatches = info.lockedMatches ?? [];

			const history = [...(info.castedMatchHistory ?? [])];
			for (const casted of castedMatches) {
				if (history.some((entry) => entry.matchId === casted.matchId)) {
					continue;
				}
				if (!startedAtByMatchId.has(casted.matchId)) continue;

				history.push({
					...casted,
					timestamp: startedAtByMatchId.get(casted.matchId) ?? now,
				});
			}

			if (!tournament.isFinalized) {
				const channels =
					parsed<Array<{ platform: string; account: string }>>(
						tournament.castAccounts,
					) ?? [];
				const queuedMatchIds = new Set<number>();
				const entries: Array<Record<string, unknown>> = [];

				for (const channel of channels) {
					const isOfChannel = (cast: LegacyCast) =>
						cast.platform === channel.platform &&
						cast.account === channel.account &&
						startedAtByMatchId.has(cast.matchId) &&
						!queuedMatchIds.has(cast.matchId);

					const onStream = castedMatches.find(isOfChannel);
					const casts = [
						...(onStream ? [{ cast: onStream, isOnStream: 1 }] : []),
						...lockedMatches
							.filter(
								(cast) =>
									isOfChannel(cast) && cast.matchId !== onStream?.matchId,
							)
							.map((cast) => ({ cast, isOnStream: 0 })),
					];

					for (const [position, { cast, isOnStream }] of casts.entries()) {
						queuedMatchIds.add(cast.matchId);
						entries.push({
							tournamentId: tournament.id,
							platform: channel.platform,
							account: channel.account,
							position,
							matchId: cast.matchId,
							isHeld: isOnStream ? 0 : 1,
							isOnStream,
						});
					}
				}

				if (entries.length > 0) {
					await trx
						.insertInto("TournamentStreamQueueEntry")
						.values(entries)
						.execute();
				}
			}

			await trx
				.updateTable("Tournament")
				.set({
					castedMatchesInfo:
						history.length > 0
							? JSON.stringify({ castedMatchHistory: history })
							: null,
				})
				.where("id", "=", tournament.id)
				.execute();
		}
	});
}

function parsed<T>(value: unknown): T | null {
	if (value === null || value === undefined) return null;
	return (typeof value === "string" ? JSON.parse(value) : value) as T;
}

function chunked<T>(values: T[], size: number) {
	const result: T[][] = [];
	for (let i = 0; i < values.length; i += size) {
		result.push(values.slice(i, i + size));
	}
	return result;
}
