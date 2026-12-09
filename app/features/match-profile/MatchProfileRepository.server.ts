import * as R from "remeda";
import { db } from "~/db/sql";
import type { Tables } from "~/db/tables";
import type { UserMapModePreferences } from "~/db/tables-json";
import { actorId } from "~/features/auth/core/user.server";
import type { WeaponPoolItem } from "~/form/fields/WeaponPoolFormField";
import type { UnifiedLanguageCode } from "~/modules/i18n/config";
import { modesShort } from "~/modules/in-game-lists/modes";
import { avoidsScreen, matchProfileWeapons } from "~/utils/kysely.server";
import { toDBBoolean } from "~/utils/sql";
import { preferencesFromRaw } from "./banned-maps";

export function findSettingsByUserId(userId: number) {
	return db
		.selectFrom("User")
		.select(({ eb }) => [
			"User.mapModePreferences",
			"User.vc",
			"User.languages",
			"User.noScreen",
			"User.noScreenNew",
			matchProfileWeapons(eb).as("weaponPool"),
		])
		.where("id", "=", userId)
		.executeTakeFirstOrThrow();
}

export function findMapModePreferencesByUserId(userId: number) {
	return db
		.selectFrom("User")
		.select("User.mapModePreferences")
		.where("User.id", "=", userId)
		.executeTakeFirstOrThrow()
		.then((row) => row.mapModePreferences);
}

/** Map/mode preferences of the users, for the users that exist. */
export async function findAllMapModePreferencesByUserIds(userIds: number[]) {
	if (userIds.length === 0) return [];

	return db
		.selectFrom("User")
		.select(["User.id as userId", "User.mapModePreferences"])
		.where("User.id", "in", userIds)
		.execute();
}

/** Match profile weapon pool of one user, with ten-star status. */
export function findWeaponPoolByUserId(userId: number) {
	return db
		.selectFrom("User")
		.select(({ eb }) => matchProfileWeapons(eb).as("weaponPool"))
		.where("User.id", "=", userId)
		.executeTakeFirstOrThrow()
		.then((row) => row.weaponPool);
}

/** Whether the user avoids Splattercolor Screen, by the setting or the old one it replaces. */
export async function hasNoScreenByUserId(userId: number) {
	const row = await db
		.selectFrom("User")
		.select(avoidsScreen().as("noScreen"))
		.where("User.id", "=", userId)
		.executeTakeFirst();

	return Boolean(row?.noScreen);
}

/** Users who avoid Splattercolor Screen only by the old setting, not yet by the one replacing it. */
export async function findAllOldNoScreenUserIds() {
	const rows = await db
		.selectFrom("User")
		.select("User.id")
		.where("User.noScreen", "=", 1)
		.where("User.noScreenNew", "=", 0)
		.execute();

	return rows.map((row) => row.id);
}

/** Map/mode preferences and weapon pools of the users, for the users that exist. */
export async function findAllByUserIds(userIds: number[]) {
	if (userIds.length === 0) return [];

	const rows = await db
		.selectFrom("User")
		.select(({ eb }) => [
			"User.id as userId",
			"User.mapModePreferences",
			matchProfileWeapons(eb).as("weaponPool"),
		])
		.where("User.id", "in", userIds)
		.execute();

	return rows.map((row) => ({
		...row,
		weaponPool: row.weaponPool.map((weapon) => weapon.weaponSplId),
	}));
}

export async function updateOwnMatchProfile({
	mapModePreferences,
	vc,
	languages,
	weaponPool,
}: {
	mapModePreferences: UserMapModePreferences;
	vc: Tables["User"]["vc"];
	languages: UnifiedLanguageCode[];
	weaponPool: WeaponPoolItem[];
}) {
	const userId = actorId();
	const current = await db
		.selectFrom("User")
		.select("User.mapModePreferences")
		.where("User.id", "=", userId)
		.executeTakeFirstOrThrow();

	const mergedPool = mergeExcludedModePreferences(
		mapModePreferences.pool,
		current.mapModePreferences?.pool,
	);

	const newMapModePreferences: UserMapModePreferences = {
		...mapModePreferences,
		pool: mergedPool,
	};

	const mapModePreferencesChanged = !R.isDeepEqual(
		preferencesFromRaw(newMapModePreferences),
		preferencesFromRaw(current.mapModePreferences),
	);

	await db.transaction().execute(async (trx) => {
		await trx
			.deleteFrom("UserWeaponPool")
			.where("userId", "=", userId)
			.execute();

		await trx
			.insertInto("UserWeaponPool")
			.values(
				weaponPool.map((wpn, i) => ({
					userId,
					sortOrder: i,
					weaponSplId: wpn.id,
					isFavorite: toDBBoolean(wpn.isFavorite),
				})),
			)
			.execute();

		await trx
			.updateTable("User")
			.set({
				mapModePreferences: JSON.stringify(newMapModePreferences),
				vc,
				languages: languages.length > 0 ? JSON.stringify(languages) : null,
			})
			.where("id", "=", userId)
			.execute();
	});

	return { mapModePreferencesChanged };
}

/** Enables avoiding Splattercolor Screen for the acting user, which they can't undo themselves. */
export async function enableOwnNoScreen() {
	await db
		.updateTable("User")
		.set({ noScreenNew: 1 })
		.where("User.id", "=", actorId())
		.execute();
}

/** Turns avoiding Splattercolor Screen off for the user, the setting and the old one alike, for staff. Resolves to whether it was on. */
export async function disableNoScreenByUserId(userId: number) {
	const result = await db
		.updateTable("User")
		.set({ noScreen: 0, noScreenNew: 0 })
		.where("User.id", "=", userId)
		.where(avoidsScreen(), "=", 1)
		.executeTakeFirst();

	return result.numUpdatedRows > 0n;
}

/** Keeps preferences of modes left out of the submission, so their maps are remembered when the mode is played again. */
export function mergeExcludedModePreferences(
	newPool: UserMapModePreferences["pool"],
	currentPool: UserMapModePreferences["pool"] | undefined,
) {
	const modesExcluded = modesShort.filter(
		(mode) => !newPool.some((mp) => mp.mode === mode),
	);

	const preservedPreferences = modesExcluded.flatMap(
		(mode) => currentPool?.filter((mp) => mp.mode === mode) ?? [],
	);

	return [...newPool, ...preservedPreferences];
}
