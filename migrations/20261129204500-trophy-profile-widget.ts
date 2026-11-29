import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<any>): Promise<void> {
	await sql`
		with "eligible" as (
			select "User"."id"
			from "User"
			where (
					"User"."favoriteTrophyIds" is not null
					or "User"."hiddenTrophyIds" is not null
				)
				and not exists (
					select 1 from "UserWidget" where "UserWidget"."userId" = "User"."id"
				)
		),
		"presetWidget" as (
			select 0 as "index", json_object('id', 'weapon-pool', 'settings', json_object('weaponPool', json('[]'))) as "widget"
			union all
			select 1, json_object('id', 'x-rank-peaks', 'settings', json_object('division', 'both'))
			union all
			select 2, json_object('id', 'trophies-owned')
			union all
			select 3, json_object('id', 'bio', 'settings', json_object('bio', null))
			union all
			select 4, json_object('id', 'teams')
			union all
			select 5, json_object(
				'id', 'sens',
				'settings', json_object('controller', 's1-pro-con', 'motionSens', null, 'stickSens', null)
			)
			union all
			select 6, json_object('id', 'join-date')
		)
		insert into "UserWidget" ("userId", "index", "widget")
		select "eligible"."id", "presetWidget"."index", "presetWidget"."widget"
		from "eligible", "presetWidget"
	`.execute(db);

	await sql`
		update "UserWidget"
		set "widget" = json_object(
			'id', 'trophies-owned',
			'settings', json_object(
				'favoriteTrophyIds',
				json(coalesce(
					(select "User"."favoriteTrophyIds" from "User" where "User"."id" = "UserWidget"."userId"),
					'[]'
				)),
				'hiddenTrophyIds',
				json(coalesce(
					(select "User"."hiddenTrophyIds" from "User" where "User"."id" = "UserWidget"."userId"),
					'[]'
				))
			)
		)
		where json_extract("widget", '$.id') = 'trophies-owned'
	`.execute(db);

	for (const column of ["favoriteTrophyIds", "hiddenTrophyIds"]) {
		await db.schema.alterTable("User").dropColumn(column).execute();
	}
}
