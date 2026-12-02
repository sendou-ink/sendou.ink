import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<any>): Promise<void> {
	await creditXpTrophiesToTheirCreator(db);

	await keepBadgeWidgetForDefaultLayoutBadgeOwners(db);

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

	await addTrophyWidgetToTrophyWinners(db);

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

const MAIN_SLOT_WIDGET_IDS = [
	"bio",
	"bio-md",
	"weapon-pool",
	"lfg-posts",
	"map-mode-preferences",
	"trophies-owned",
	"badges-owned",
	"badges-authored",
	"badges-managed",
	"x-rank-peaks",
	"videos",
	"builds",
	"art",
	"game-badges",
];

// the default layout had badges where it now has trophies. Badge owners on it get the old one
// written out, non-supporters who also own a trophy with trophies in place of their (always empty) bio.
// Supporters who own a trophy get it above badges from addTrophyWidgetToTrophyWinners
async function keepBadgeWidgetForDefaultLayoutBadgeOwners(db: Kysely<any>) {
	await sql`
		with "eligible" as (
			select
				"User"."id",
				case
					when coalesce("User"."patronTier", 0) < 2
						and (
							exists (
								select 1 from "TrophyOwner" where "TrophyOwner"."userId" = "User"."id"
							)
							or exists (
								select 1 from "SpecialTrophyOwner"
								where "SpecialTrophyOwner"."userId" = "User"."id"
							)
						)
					then 'trophies'
					else 'bio'
				end as "variant"
			from "User"
			where exists (
					select 1 from "BadgeOwner" where "BadgeOwner"."userId" = "User"."id"
				)
				and not exists (
					select 1 from "UserWidget" where "UserWidget"."userId" = "User"."id"
				)
		),
		"presetWidget" as (
			select 'both' as "variant", 0 as "index", json_object('id', 'weapon-pool', 'settings', json_object('weaponPool', json('[]'))) as "widget"
			union all
			select 'both', 1, json_object('id', 'x-rank-peaks', 'settings', json_object('division', 'both'))
			union all
			select 'bio', 2, json_object('id', 'badges-owned', 'settings', json_object('favoriteBadgeIds', json('[]')))
			union all
			select 'bio', 3, json_object('id', 'bio', 'settings', json_object('bio', null))
			union all
			select 'trophies', 2, json_object('id', 'trophies-owned')
			union all
			select 'trophies', 3, json_object('id', 'badges-owned', 'settings', json_object('favoriteBadgeIds', json('[]')))
			union all
			select 'both', 4, json_object('id', 'teams')
			union all
			select 'both', 5, json_object(
				'id', 'sens',
				'settings', json_object('controller', 's1-pro-con', 'motionSens', null, 'stickSens', null)
			)
			union all
			select 'both', 6, json_object('id', 'join-date')
		)
		insert into "UserWidget" ("userId", "index", "widget")
		select "eligible"."id", "presetWidget"."index", "presetWidget"."widget"
		from "eligible"
		inner join "presetWidget"
			on "presetWidget"."variant" in ('both', "eligible"."variant")
	`.execute(db);
}

async function addTrophyWidgetToTrophyWinners(db: Kysely<any>) {
	const mainSlotWidgetIds = sql.join(MAIN_SLOT_WIDGET_IDS);

	await sql`
		create temp table "TrophyWidgetPlacement" as
		with "mainWidget" as (
			select
				"UserWidget"."userId",
				"UserWidget"."index",
				json_extract("UserWidget"."widget", '$.id') as "widgetId"
			from "UserWidget"
			where json_extract("UserWidget"."widget", '$.id') in (${mainSlotWidgetIds})
		)
		select
			"User"."id" as "userId",
			coalesce(
				(
					select min("mainWidget"."index") from "mainWidget"
					where "mainWidget"."userId" = "User"."id"
						and "mainWidget"."widgetId" = 'badges-owned'
				),
				(
					select max("mainWidget"."index") + 1 from "mainWidget"
					where "mainWidget"."userId" = "User"."id"
				),
				0
			) as "index"
		from "User"
		where exists (
				select 1 from "UserWidget" where "UserWidget"."userId" = "User"."id"
			)
			and (
				exists (
					select 1 from "TrophyOwner" where "TrophyOwner"."userId" = "User"."id"
				)
				or exists (
					select 1 from "SpecialTrophyOwner"
					where "SpecialTrophyOwner"."userId" = "User"."id"
				)
			)
			and not exists (
				select 1 from "mainWidget"
				where "mainWidget"."userId" = "User"."id"
					and "mainWidget"."widgetId" = 'trophies-owned'
			)
			and (
				select count(*) from "mainWidget"
				where "mainWidget"."userId" = "User"."id"
			) < case when coalesce("User"."patronTier", 0) >= 2 then 6 else 4 end
	`.execute(db);

	// via negative indexes so the shift never collides with a ("userId", "index") key
	await sql`
		update "UserWidget"
		set "index" = -("index" + 1)
		where exists (
			select 1 from "TrophyWidgetPlacement"
			where "TrophyWidgetPlacement"."userId" = "UserWidget"."userId"
				and "UserWidget"."index" >= "TrophyWidgetPlacement"."index"
		)
	`.execute(db);

	await sql`
		update "UserWidget" set "index" = -"index" where "index" < 0
	`.execute(db);

	await sql`
		insert into "UserWidget" ("userId", "index", "widget")
		select "userId", "index", json_object('id', 'trophies-owned')
		from "TrophyWidgetPlacement"
	`.execute(db);

	await sql`drop table "TrophyWidgetPlacement"`.execute(db);
}

async function creditXpTrophiesToTheirCreator(db: Kysely<any>) {
	await sql`
		update "Trophy"
		set "creatorId" = (select "id" from "User" where "customUrl" = 'brushmommy')
		where "code" like 'xp-%'
			and "creatorId" is null
	`.execute(db);
}
