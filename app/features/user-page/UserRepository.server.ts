import type { ExpressionBuilder, NotNull, Transaction } from "kysely";
import { sql } from "kysely";
import * as R from "remeda";
import { precompileSelect } from "~/db/precompiled-select";
import { db } from "~/db/sql";
import type { DB, Tables, TablesInsertable } from "~/db/tables";
import type { CustomTheme, UserPreferences } from "~/db/tables-json";
import { actorId } from "~/features/auth/core/user.server";
import * as ImageRepository from "~/features/img-upload/ImageRepository.server";
import type { PresenceChoice } from "~/features/presence/presence-types";
import { PATRON_CHIP_THEME_VARS } from "~/features/theme/theme-constants";
import {
	BEST_TIER_NUMBER,
	type TournamentTierNumber,
	WORST_TIER_NUMBER,
} from "~/features/tournament/core/tiering";
import * as TournamentTeamRepository from "~/features/tournament/TournamentTeamRepository.server";
import type {
	BuildSort,
	ResultSource,
} from "~/features/user-page/user-page-constants";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { userRoles } from "~/modules/permissions/mapper.server";
import { isSupporter } from "~/modules/permissions/utils";
import {
	databaseTimestampNow,
	dateToDatabaseTimestamp,
	dateToYYYYMMDD,
} from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import {
	avoidsScreen,
	commonUserSelect,
	concatUserSubmittedImagePrefix,
	containsIgnoringCase,
	equalsIgnoringCase,
	isStartingDivisionTier,
	jsonArrayFrom,
	jsonObjectFrom,
	RESULT_TIER,
	startsWithIgnoringCase,
	supporterCustomTheme,
	tournamentLogoOrNull,
	userByIdentifierQuery,
} from "~/utils/kysely.server";
import { logger } from "~/utils/logger";
import { seededRandom } from "~/utils/random";
import { bskyUrl, twitchUrl, youtubeUrl } from "~/utils/urls";
import {
	DEFAULT_WIDGETS,
	findWidgetById,
	trophySettingsWithReplacedIds,
	widgetsAvailableTo,
	withTrophyWidget,
} from "./core/widgets/portfolio";
import { WIDGET_LOADERS } from "./core/widgets/portfolio-loaders.server";
import type { LoadedWidget } from "./core/widgets/types";
import { SPL2_JOIN_ORDER_CUTOFF } from "./user-page-constants";

export function findIdByIdentifier(identifier: string) {
	return userByIdentifierQuery(identifier).executeTakeFirst();
}

/** Identity of the user a `/u/:identifier` page is about, incl. what their canonical page URL needs. */
export function findPageUserByIdentifier(identifier: string) {
	return userByIdentifierQuery(identifier)
		.select(["User.customUrl", "User.isPlaceholder"])
		.executeTakeFirst();
}

/** Country codes of the given users keyed by user id, users without a country set absent. */
export async function findCountriesByUserIds(userIds: number[]) {
	if (userIds.length === 0) return new Map<number, string>();

	const rows = await db
		.selectFrom("User")
		.select(["User.id", "User.country"])
		.where("User.id", "in", userIds)
		.where("User.country", "is not", null)
		.$narrowType<{ country: NotNull }>()
		.execute();

	return new Map(rows.map((row) => [row.id, row.country]));
}

/** A placeholder player (`User.isPlaceholder`), `undefined` for real users. */
export function findPlaceholderById(id: number) {
	return db
		.selectFrom("User")
		.select(["User.id", "User.username", "User.inGameName"])
		.where("User.id", "=", id)
		.where("User.isPlaceholder", "=", 1)
		.executeTakeFirst();
}

/** The given user ids minus placeholder players, who can't receive anything as they can't log in. */
export async function filterOutPlaceholders(userIds: number[]) {
	if (userIds.length === 0) return [];

	const placeholderIds = new Set(
		(
			await db
				.selectFrom("User")
				.select("User.id")
				.where("User.id", "in", userIds)
				.where("User.isPlaceholder", "=", 1)
				.execute()
		).map((row) => row.id),
	);

	return userIds.filter((userId) => !placeholderIds.has(userId));
}

/** Discord ids of the given users keyed by user id, placeholder players left out. Not for public responses. */
export async function findDiscordIdsByUserIds(userIds: number[]) {
	if (userIds.length === 0) return new Map<number, string>();

	const rows = await db
		.selectFrom("User")
		.select(["User.id", "User.discordId"])
		.where("User.id", "in", userIds)
		.where("User.discordId", "is not", null)
		.$narrowType<{ discordId: NotNull }>()
		.execute();

	return new Map(rows.map((row) => [row.id, row.discordId]));
}

/** Plus tiers of the given users keyed by user id, users without a tier absent. */
export async function findPlusTiersByUserIds(userIds: number[]) {
	if (userIds.length === 0) return new Map<number, number>();

	const rows = await db
		.selectFrom("PlusTier")
		.select(["PlusTier.userId", "PlusTier.tier"])
		.where("PlusTier.userId", "in", userIds)
		.execute();

	return new Map(rows.map((row) => [row.userId, row.tier]));
}

/** Weapon ids of each user's profile weapon pool widget keyed by user id, users without the widget absent. */
export async function findProfileWeaponIdsByUserIds(userIds: number[]) {
	if (userIds.length === 0) return new Map<number, MainWeaponId[]>();

	const rows = await db
		.selectFrom("UserWidget")
		.select([
			"UserWidget.userId",
			sql<Array<{
				id: MainWeaponId;
			}> | null>`json_extract("UserWidget"."widget", '$.settings.weaponPool')`.as(
				"weaponPool",
			),
		])
		.where("UserWidget.userId", "in", userIds)
		.where(sql`json_extract("UserWidget"."widget", '$.id')`, "=", "weapon-pool")
		.execute();

	return new Map(
		rows.map((row) => [
			row.userId,
			(row.weaponPool ?? []).map((weapon) => weapon.id),
		]),
	);
}

export async function findBuildFieldsByUserId(userId: number) {
	const row = await db
		.selectFrom("User")
		.where("User.id", "=", userId)
		.select(({ eb }) => [
			"User.buildSorting",
			jsonArrayFrom(
				eb
					.selectFrom("UserWeaponPool")
					.select("UserWeaponPool.weaponSplId")
					.whereRef("UserWeaponPool.userId", "=", "User.id")
					.orderBy("UserWeaponPool.sortOrder", "asc"),
			).as("weapons"),
		])
		.executeTakeFirst();

	if (!row) {
		return null;
	}

	return {
		...row,
		weapons: row.weapons.map((weapon) => weapon.weaponSplId),
	};
}

export function findLayoutDataById(userId: number, loggedInUserId?: number) {
	return db
		.selectFrom("User")
		.where("User.id", "=", userId)
		.leftJoin("PlusTier", "PlusTier.userId", "User.id")
		.select((eb) => [
			...commonUserSelect(eb),
			"User.pronouns",
			"User.country",
			"User.inGameName",
			"User.isPlaceholder",
			"User.isFakePlayer",
			"PlusTier.tier as plusTier",
			"User.commissionText",
			"User.commissionsOpen",
			supporterCustomTheme.as("customTheme"),
			eb
				.selectFrom("TournamentResult")
				.whereRef("TournamentResult.userId", "=", "User.id")
				.select(({ fn }) => fn.countAll<number>().as("count"))
				.as("tournamentResultsCount"),
			eb
				.selectFrom("CalendarEventResultPlayer")
				.whereRef("CalendarEventResultPlayer.userId", "=", "User.id")
				.select(({ fn }) => fn.countAll<number>().as("count"))
				.as("calendarEventResultsCount"),
			eb
				.selectFrom("Build")
				.select(({ fn }) => fn.countAll<number>().as("count"))
				.whereRef("Build.ownerId", "=", "User.id")
				.where((buildEb) =>
					buildEb.or(
						[
							buildEb("Build.isPrivate", "=", 0),
							loggedInUserId
								? buildEb("Build.ownerId", "=", loggedInUserId)
								: null,
						].filter((filter) => filter !== null),
					),
				)
				.as("buildsCount"),
			eb
				.selectFrom("VideoMatchPlayer")
				.innerJoin(
					"VideoMatch",
					"VideoMatch.id",
					"VideoMatchPlayer.videoMatchId",
				)
				.select(({ fn }) =>
					fn.count<number>("VideoMatch.videoId").distinct().as("count"),
				)
				.whereRef("VideoMatchPlayer.playerUserId", "=", "User.id")
				.as("vodsCount"),
			// indexed union: an OR spanning Art and ArtUserMetadata would scan the whole Art table
			eb
				.selectFrom("Art")
				.innerJoin("UserSubmittedImage", "UserSubmittedImage.id", "Art.imgId")
				.select(({ fn }) => fn.countAll<number>().as("count"))
				.where("Art.id", "in", (innerEb) =>
					innerEb
						.selectFrom("Art")
						.select("Art.id")
						.whereRef("Art.authorId", "=", "User.id")
						.union(
							innerEb
								.selectFrom("ArtUserMetadata")
								.select("ArtUserMetadata.artId as id")
								.whereRef("ArtUserMetadata.userId", "=", "User.id"),
						),
				)
				.as("artCount"),
		])
		.$narrowType<{
			calendarEventResultsCount: NotNull;
			tournamentResultsCount: NotNull;
			buildsCount: NotNull;
			vodsCount: NotNull;
			artCount: NotNull;
		}>()
		.executeTakeFirst();
}

/** The fields the edit-profile form prefills. */
export function findEditableProfileById(userId: number) {
	return db
		.selectFrom("User")
		.where("User.id", "=", userId)
		.select(({ eb }) => [
			"User.country",
			"User.inGameName",
			"User.customName",
			"User.pronouns",
			"User.customAvatarImgId",
			concatUserSubmittedImagePrefix(
				eb
					.selectFrom("UserSubmittedImage")
					.select("UserSubmittedImage.url")
					.whereRef("UserSubmittedImage.id", "=", "User.customAvatarImgId")
					.$asScalar(),
			).as("customAvatarUrl"),
		])
		.executeTakeFirst();
}

export async function upsertWidgets(
	userId: number,
	widgets: Array<Tables["UserWidget"]["widget"]>,
) {
	return db
		.transaction()
		.execute((trx) => replaceWidgets(trx, userId, widgets));
}

/**
 * Adds the trophy widget to the saved layouts of the given users where it fits (see {@link withTrophyWidget}).
 * Users on the default layout have nothing saved and are left alone, the default already has it.
 */
export async function addTrophyWidgetIfRoom(
	userIds: number[],
	trx: Transaction<DB>,
) {
	if (userIds.length === 0) return;

	const rows = await trx
		.selectFrom("UserWidget")
		.innerJoin("User", "User.id", "UserWidget.userId")
		.select(["UserWidget.userId", "UserWidget.widget", "User.patronTier"])
		.where("UserWidget.userId", "in", userIds)
		.orderBy("UserWidget.userId", "asc")
		.orderBy("UserWidget.index", "asc")
		.execute();

	for (const userRows of Object.values(R.groupBy(rows, (row) => row.userId))) {
		const { userId, patronTier } = userRows[0];
		const widgets = withTrophyWidget(
			userRows.map((row) => row.widget),
			isSupporter({ patronTier }),
		);
		if (!widgets) continue;

		await replaceWidgets(trx, userId, widgets);
	}
}

/**
 * Swaps trophy ids in the favorite and hidden trophies of the given users' trophy widgets
 * (see {@link trophySettingsWithReplacedIds}), e.g. when an X Power trophy moves to another milestone.
 */
export async function replaceTrophyWidgetTrophyIds(
	replacementsByUserId: ReadonlyMap<number, ReadonlyMap<number, number>>,
	trx: Transaction<DB>,
) {
	if (replacementsByUserId.size === 0) return;

	const rows = await trx
		.selectFrom("UserWidget")
		.select(["UserWidget.userId", "UserWidget.index", "UserWidget.widget"])
		.where("UserWidget.userId", "in", [...replacementsByUserId.keys()])
		.where(sql<string>`"UserWidget"."widget" ->> '$.id'`, "=", "trophies-owned")
		.execute();

	for (const { userId, index, widget } of rows) {
		if (widget.id !== "trophies-owned") continue;

		const settings = trophySettingsWithReplacedIds(
			widget.settings,
			replacementsByUserId.get(userId)!,
		);
		if (!settings) continue;

		await trx
			.updateTable("UserWidget")
			.set({ widget: JSON.stringify({ ...widget, settings }) })
			.where("userId", "=", userId)
			.where("index", "=", index)
			.execute();
	}
}

export async function findStoredWidgetsByUserId(
	userId: number,
): Promise<Array<Tables["UserWidget"]["widget"]>> {
	const rows = await db
		.selectFrom("UserWidget")
		.innerJoin("User", "User.id", "UserWidget.userId")
		.select(["UserWidget.widget", "User.patronTier"])
		.where("UserWidget.userId", "=", userId)
		.orderBy("UserWidget.index", "asc")
		.execute();

	if (rows.length === 0) return DEFAULT_WIDGETS;

	return widgetsAvailableTo(
		rows.map((row) => row.widget),
		isSupporter({ patronTier: rows[0]!.patronTier }),
	);
}

export async function findWidgetsByUserId(
	userId: number,
): Promise<LoadedWidget[]> {
	const widgets = await findStoredWidgetsByUserId(userId);

	const loadedWidgets = await Promise.all(
		widgets.map(async (widget) => {
			const definition = findWidgetById(widget.id);

			if (!definition) {
				logger.warn(`Unknown widget id found for user ${userId}: ${widget.id}`);
				return null;
			}

			const loader = WIDGET_LOADERS[widget.id as keyof typeof WIDGET_LOADERS];
			const data = loader
				? await loader(userId, widget.settings as any)
				: widget.settings;

			return {
				id: widget.id,
				data,
				settings: widget.settings,
				slot: definition.slot,
			} as LoadedWidget;
		}),
	);

	return loadedWidgets.filter((w) => w !== null);
}

export function findByCustomUrl(customUrl: string) {
	return db
		.selectFrom("User")
		.select(["User.id", "User.customUrl", "User.patronTier"])
		.where("customUrl", "=", customUrl)
		.executeTakeFirst();
}

export function findByFriendCode(friendCode: string) {
	return db
		.selectFrom("UserFriendCode")
		.innerJoin("User", "User.id", "UserFriendCode.userId")
		.select((eb) => commonUserSelect(eb))
		.where("UserFriendCode.friendCode", "=", friendCode)
		.execute();
}

export async function findUsernameById(id: number) {
	const user = await db
		.selectFrom("User")
		.select("User.username")
		.where("User.id", "=", id)
		.executeTakeFirst();

	return user?.username ?? null;
}

const findLeanByIdQuery = precompileSelect(({ id }: { id: number }) =>
	db
		.selectFrom("User")
		.leftJoin("PlusTier", "PlusTier.userId", "User.id")
		.where("User.id", "=", id)
		.where("User.isPlaceholder", "=", 0)
		.select(({ eb }) => [
			...commonUserSelect(eb),
			"User.discordId",
			"User.createdAt",
			"User.customTheme",
			"User.isArtist",
			"User.isVideoAdder",
			"User.isTournamentOrganizer",
			"User.isApiAccesser",
			"User.isPublicMapNoteAdder",
			"User.patronTier",
			"User.languages",
			"User.inGameName",
			"User.preferences",
			"User.presenceChoice",
			"PlusTier.tier as plusTier",
			eb
				.selectFrom("UserFriendCode")
				.select("UserFriendCode.friendCode")
				.where("UserFriendCode.userId", "=", id)
				.orderBy("UserFriendCode.createdAt", "desc")
				.limit(1)
				.as("friendCode"),
			eb
				.or([
					eb.exists(
						eb
							.selectFrom("TournamentResult")
							.select("TournamentResult.userId")
							.where("TournamentResult.userId", "=", id),
					),
					eb.exists(
						eb
							.selectFrom("CalendarEventResultPlayer")
							.select("CalendarEventResultPlayer.userId")
							.where("CalendarEventResultPlayer.userId", "=", id),
					),
				])
				.as("hasResults"),
			jsonObjectFrom(
				eb
					.selectFrom("TeamMember")
					.innerJoin("Team", "Team.id", "TeamMember.teamId")
					.leftJoin(
						"UserSubmittedImage",
						"UserSubmittedImage.id",
						"Team.avatarImgId",
					)
					.select(({ ref }) => [
						"Team.name",
						"Team.customUrl",
						concatUserSubmittedImagePrefix(ref("UserSubmittedImage.url")).as(
							"avatarUrl",
						),
					])
					.where("TeamMember.userId", "=", id),
			).as("team"),
		])
		.$narrowType<{ discordId: NotNull }>(),
);

/** Placeholder players are left out: they can't log in or be added anywhere outside their own tournament. */
export async function findLeanById(id: number) {
	const user = await findLeanByIdQuery.executeTakeFirst({ id });
	if (!user) return;

	return {
		...R.omit(user, [
			"isArtist",
			"isVideoAdder",
			"isTournamentOrganizer",
			"isApiAccesser",
			"isPublicMapNoteAdder",
		]),
		hasResults: Boolean(user.hasResults),
		roles: userRoles(user),
	};
}

export function findModInfoById(id: number) {
	return db
		.selectFrom("User")
		.select((eb) => [
			"User.discordId",
			"User.discordUniqueName",
			"User.isVideoAdder",
			"User.isArtist",
			"User.isTournamentOrganizer",
			"User.plusSkippedForSeasonNth",
			"User.createdAt",
			jsonArrayFrom(
				eb
					.selectFrom("ModNote")
					.innerJoin("User", "User.id", "ModNote.authorId")
					.select((modNoteEb) => [
						"ModNote.id as noteId",
						"ModNote.text",
						"ModNote.createdAt",
						...commonUserSelect(modNoteEb),
					])
					.where("ModNote.isDeleted", "=", 0)
					.where("ModNote.userId", "=", id)
					.orderBy("ModNote.createdAt", "desc"),
			).as("modNotes"),
			jsonArrayFrom(
				eb
					.selectFrom("BanLog")
					.innerJoin("User", "User.id", "BanLog.bannedByUserId")
					.select((banLogEb) => [
						"BanLog.banned",
						"BanLog.bannedReason",
						"BanLog.createdAt",
						...commonUserSelect(banLogEb),
					])
					.where("BanLog.userId", "=", id)
					.orderBy("BanLog.createdAt", "desc")
					.orderBy("BanLog.id", "desc"),
			).as("banLogs"),
		])
		.where("User.id", "=", id)
		.executeTakeFirst();
}

export function findAllPatrons() {
	return db
		.selectFrom("User")
		.select([
			"User.id",
			"User.discordId",
			"User.username",
			"User.patronTier",
			supporterCustomTheme.as("customTheme"),
		])
		.where("User.patronTier", "is not", null)
		.orderBy("User.patronTier", "desc")
		.orderBy("User.patronStartedAt", "asc")
		.execute();
}

/** Patrons for the footer marquee, reshuffled each UTC day and slimmed to the fields the chip renders. */
export async function findAllPatronsForFooter() {
	const rows = await db
		.selectFrom("User")
		.select([
			"User.id",
			"User.username",
			supporterCustomTheme.as("customTheme"),
		])
		.where("User.patronTier", "is not", null)
		.orderBy("User.id", "asc")
		.execute();

	const patrons = rows.map((row) => ({
		...row,
		customTheme: row.customTheme
			? R.pick(row.customTheme, PATRON_CHIP_THEME_VARS)
			: null,
	}));

	const { seededShuffle } = seededRandom(dateToYYYYMMDD(new Date()));

	return seededShuffle(patrons);
}

export function findAllPlusServerMembers() {
	return db
		.selectFrom("User")
		.innerJoin("PlusTier", "PlusTier.userId", "User.id")
		.select([
			"User.id as userId",
			"User.discordId",
			"PlusTier.tier as plusTier",
		])
		.execute();
}

export async function existingUserIds(userIds: Array<number>) {
	if (userIds.length === 0) return [];

	const rows = await db
		.selectFrom("User")
		.select("User.id")
		.where("User.id", "in", userIds)
		.execute();

	return rows.map((row) => row.id);
}

export interface ResultsFilters {
	showHighlightsOnly?: boolean;
	tournamentName?: string;
	teamName?: string;
	mateUserId?: number;
	minTier?: TournamentTierNumber;
	maxTier?: TournamentTierNumber;
	maxPlacement?: number;
	fromYear?: number;
	toYear?: number;
	source?: ResultSource;
	minParticipantCount?: number;
}

const withMaxEventStartTime = (eb: ExpressionBuilder<DB, "CalendarEvent">) =>
	eb
		.selectFrom("CalendarEventDate")
		.select(({ fn }) => [fn.max("CalendarEventDate.startsAt").as("startsAt")])
		.whereRef("CalendarEventDate.eventId", "=", "CalendarEvent.id")
		.as("startsAt");

const maxEventStartTimeExpr = sql<number>`(select max(${sql.ref("CalendarEventDate.startsAt")}) from ${sql.table("CalendarEventDate")} where ${sql.ref("CalendarEventDate.eventId")} = ${sql.ref("CalendarEvent.id")})`;

const maxEventStartTimeAtLeastExpr = (year: number) =>
	sql<boolean>`${maxEventStartTimeExpr} >= ${yearStartsAt(year)}`;

const maxEventStartTimeAtMostExpr = (year: number) =>
	sql<boolean>`${maxEventStartTimeExpr} <= ${yearEndsAt(year)}`;

const NEVER_MATCHES = sql<boolean>`0`;

const isTierFiltered = ({
	minTier = BEST_TIER_NUMBER,
	maxTier = WORST_TIER_NUMBER,
}: ResultsFilters) =>
	minTier !== BEST_TIER_NUMBER || maxTier !== WORST_TIER_NUMBER;

/** Results reported on a calendar event have no tier, so filtering by tier excludes them. */
const includesCalendarEventResults = (filters: ResultsFilters) =>
	filters.source !== "SENDOU" && !isTierFiltered(filters);

const includesTournamentResults = (filters: ResultsFilters) =>
	filters.source !== "EXTERNAL";

const yearStartsAt = (year: number) =>
	dateToDatabaseTimestamp(new Date(Date.UTC(year, 0, 1)));

const yearEndsAt = (year: number) =>
	dateToDatabaseTimestamp(new Date(Date.UTC(year + 1, 0, 1))) - 1;

const baseCalendarEventResultsQuery = (
	userId: number,
	filters: ResultsFilters,
) => {
	let query = db
		.selectFrom("CalendarEventResultPlayer")
		.innerJoin(
			"CalendarEventResultTeam",
			"CalendarEventResultTeam.id",
			"CalendarEventResultPlayer.teamId",
		)
		.innerJoin(
			"CalendarEvent",
			"CalendarEvent.id",
			"CalendarEventResultTeam.eventId",
		)
		.leftJoin("UserResultHighlight", (join) =>
			join
				.onRef("UserResultHighlight.teamId", "=", "CalendarEventResultTeam.id")
				.on("UserResultHighlight.userId", "=", userId),
		)
		.where("CalendarEventResultPlayer.userId", "=", userId);

	if (!includesCalendarEventResults(filters)) {
		return query.where(NEVER_MATCHES);
	}

	if (filters.showHighlightsOnly) {
		query = query.where("UserResultHighlight.userId", "is not", null);
	}

	if (filters.tournamentName) {
		const tournamentName = filters.tournamentName;
		query = query.where((eb) =>
			containsIgnoringCase(eb.ref("CalendarEvent.name"), tournamentName),
		);
	}

	if (filters.teamName) {
		const teamName = filters.teamName;
		query = query.where((eb) =>
			containsIgnoringCase(eb.ref("CalendarEventResultTeam.name"), teamName),
		);
	}

	if (filters.mateUserId) {
		const mateUserId = filters.mateUserId;
		query = query.where((eb) =>
			eb.exists(
				eb
					.selectFrom("CalendarEventResultPlayer as MatePlayer")
					.select("MatePlayer.userId")
					.whereRef("MatePlayer.teamId", "=", "CalendarEventResultTeam.id")
					.where("MatePlayer.userId", "=", mateUserId),
			),
		);
	}

	if (filters.maxPlacement) {
		query = query.where(
			"CalendarEventResultTeam.placement",
			"<=",
			filters.maxPlacement,
		);
	}

	if (filters.minParticipantCount) {
		query = query.where(
			"CalendarEvent.participantCount",
			">=",
			filters.minParticipantCount,
		);
	}

	if (filters.fromYear) {
		query = query.where(maxEventStartTimeAtLeastExpr(filters.fromYear));
	}

	if (filters.toYear) {
		query = query.where(maxEventStartTimeAtMostExpr(filters.toYear));
	}

	return query;
};

/** Tier of the division the result was placed in, falling back to the tournament's own tier. */
const baseTournamentResultsQuery = (
	userId: number,
	filters: ResultsFilters,
) => {
	let query = db
		.selectFrom("TournamentResult")
		.innerJoin(
			"TournamentTeam",
			"TournamentTeam.id",
			"TournamentResult.tournamentTeamId",
		)
		.innerJoin(
			"CalendarEvent",
			"CalendarEvent.tournamentId",
			"TournamentResult.tournamentId",
		)
		.innerJoin("Tournament", "Tournament.id", "TournamentResult.tournamentId")
		.leftJoin("TournamentDivisionTier", (join) =>
			join
				.onRef(
					"TournamentDivisionTier.tournamentId",
					"=",
					"TournamentResult.tournamentId",
				)
				.on(isStartingDivisionTier("TournamentTeam.startingBracketIdx")),
		)
		.where("TournamentResult.userId", "=", userId);

	if (!includesTournamentResults(filters)) {
		return query.where(NEVER_MATCHES);
	}

	if (filters.showHighlightsOnly) {
		query = query.where("TournamentResult.isHighlight", "=", 1);
	}

	if (filters.tournamentName) {
		const tournamentName = filters.tournamentName;
		query = query.where((eb) =>
			containsIgnoringCase(eb.ref("CalendarEvent.name"), tournamentName),
		);
	}

	if (filters.teamName) {
		const teamName = filters.teamName;
		query = query.where((eb) =>
			containsIgnoringCase(eb.ref("TournamentTeam.name"), teamName),
		);
	}

	if (filters.mateUserId) {
		const mateUserId = filters.mateUserId;
		query = query.where((eb) =>
			eb.exists(
				eb
					.selectFrom("TournamentResult as MateResult")
					.select("MateResult.userId")
					.whereRef(
						"MateResult.tournamentTeamId",
						"=",
						"TournamentResult.tournamentTeamId",
					)
					.where("MateResult.userId", "=", mateUserId),
			),
		);
	}

	if (isTierFiltered(filters)) {
		query = query
			.where(RESULT_TIER, ">=", filters.minTier ?? BEST_TIER_NUMBER)
			.where(RESULT_TIER, "<=", filters.maxTier ?? WORST_TIER_NUMBER);
	}

	if (filters.maxPlacement) {
		query = query.where(
			"TournamentResult.placement",
			"<=",
			filters.maxPlacement,
		);
	}

	if (filters.minParticipantCount) {
		query = query.where(
			"TournamentResult.participantCount",
			">=",
			filters.minParticipantCount,
		);
	}

	if (filters.fromYear) {
		query = query.where(maxEventStartTimeAtLeastExpr(filters.fromYear));
	}

	if (filters.toYear) {
		query = query.where(maxEventStartTimeAtMostExpr(filters.toYear));
	}

	return query;
};

export async function findResultsByUserId(
	userId: number,
	{
		limit,
		offset,
		...filters
	}: ResultsFilters & {
		limit?: number;
		offset?: number;
	} = {},
) {
	const page =
		limit !== undefined
			? await findResultPageKeys(userId, filters, { limit, offset })
			: null;

	const calendarEventResultsQuery = baseCalendarEventResultsQuery(
		userId,
		filters,
	)
		.$if(page !== null, (qb) =>
			qb.where("CalendarEventResultTeam.id", "in", page!.calendarEventTeamIds),
		)
		.select(({ eb, fn }) => [
			"CalendarEvent.id as eventId",
			sql<number>`null`.as("tournamentId"),
			"CalendarEventResultTeam.placement",
			"CalendarEvent.participantCount",
			sql<Tables["TournamentResult"]["setResults"]>`null`.as("setResults"),
			sql<string | null>`null`.as("div"),
			sql<string | null>`null`.as("logoUrl"),
			"CalendarEvent.name as eventName",
			"CalendarEventResultTeam.id as teamId",
			"CalendarEventResultTeam.name as teamName",
			fn<number | null>("iif", [
				"UserResultHighlight.userId",
				sql`1`,
				sql`0`,
			]).as("isHighlight"),
			sql<number | null>`null`.as("tier"),
			withMaxEventStartTime(eb),
			jsonArrayFrom(
				eb
					.selectFrom("CalendarEventResultPlayer")
					.leftJoin("User", "User.id", "CalendarEventResultPlayer.userId")
					.select((mateEb) => [
						...commonUserSelect(mateEb),
						"CalendarEventResultPlayer.name",
					])
					.whereRef(
						"CalendarEventResultPlayer.teamId",
						"=",
						"CalendarEventResultTeam.id",
					)
					.where((mateEb) =>
						mateEb.or([
							mateEb("CalendarEventResultPlayer.userId", "is", null),
							mateEb("CalendarEventResultPlayer.userId", "!=", userId),
						]),
					),
			).as("mates"),
		]);

	const tournamentResultsQuery = baseTournamentResultsQuery(userId, filters)
		.$if(page !== null, (qb) =>
			qb.where(
				"TournamentResult.tournamentTeamId",
				"in",
				page!.tournamentTeamIds,
			),
		)
		.select(({ eb }) => [
			sql<number>`null`.as("eventId"),
			"TournamentResult.tournamentId",
			"TournamentResult.placement",
			"TournamentResult.participantCount",
			"TournamentResult.setResults",
			"TournamentResult.div",
			tournamentLogoOrNull(eb).as("logoUrl"),
			"CalendarEvent.name as eventName",
			"TournamentTeam.id as teamId",
			"TournamentTeam.name as teamName",
			"TournamentResult.isHighlight",
			RESULT_TIER.as("tier"),
			withMaxEventStartTime(eb),
			jsonArrayFrom(
				eb
					.selectFrom("TournamentResult as TournamentResult2")
					.innerJoin("User", "User.id", "TournamentResult2.userId")
					.select((mateEb) => [
						...commonUserSelect(mateEb),
						sql<string | null>`null`.as("name"),
					])
					.whereRef(
						"TournamentResult2.tournamentTeamId",
						"=",
						"TournamentResult.tournamentTeamId",
					)
					.where("TournamentResult2.userId", "!=", userId),
			).as("mates"),
		]);

	return calendarEventResultsQuery
		.unionAll(tournamentResultsQuery)
		.orderBy("startsAt", "desc")
		.$narrowType<{ startsAt: NotNull }>()
		.execute();
}

/**
 * Identities of the results on one page, newest first. Resolved on their own because the
 * per-row columns of {@link findResultsByUserId} (mates, logos) would otherwise be computed
 * for the user's every result before the sort and limit.
 */
async function findResultPageKeys(
	userId: number,
	filters: ResultsFilters,
	{ limit, offset }: { limit: number; offset?: number },
) {
	const rows = await baseCalendarEventResultsQuery(userId, filters)
		.select((eb) => [
			sql<number | null>`"CalendarEventResultTeam"."id"`.as(
				"calendarEventTeamId",
			),
			sql<number | null>`null`.as("tournamentTeamId"),
			withMaxEventStartTime(eb),
		])
		.unionAll(
			baseTournamentResultsQuery(userId, filters).select((eb) => [
				sql<number | null>`null`.as("calendarEventTeamId"),
				sql<number | null>`"TournamentResult"."tournamentTeamId"`.as(
					"tournamentTeamId",
				),
				withMaxEventStartTime(eb),
			]),
		)
		.orderBy("startsAt", "desc")
		.limit(limit)
		.$if(offset !== undefined, (qb) => qb.offset(offset!))
		.execute();

	return {
		calendarEventTeamIds: rows.flatMap((row) =>
			row.calendarEventTeamId !== null ? [row.calendarEventTeamId] : [],
		),
		tournamentTeamIds: rows.flatMap((row) =>
			row.tournamentTeamId !== null ? [row.tournamentTeamId] : [],
		),
	};
}

export async function countResultsByUserId(
	userId: number,
	filters: ResultsFilters = {},
) {
	const calendarEventResultsQuery = baseCalendarEventResultsQuery(
		userId,
		filters,
	).select(({ fn }) => [fn.countAll<number>().as("count")]);

	const tournamentResultsQuery = baseTournamentResultsQuery(
		userId,
		filters,
	).select(({ fn }) => [fn.countAll<number>().as("count")]);

	const calendarEventResults =
		await calendarEventResultsQuery.executeTakeFirst();
	const tournamentResults = await tournamentResultsQuery.executeTakeFirst();

	return (calendarEventResults?.count ?? 0) + (tournamentResults?.count ?? 0);
}

export async function hasHighlightedResultsByUserId(userId: number) {
	const highlightedTournamentResult = await db
		.selectFrom("TournamentResult")
		.where("userId", "=", userId)
		.where("isHighlight", "=", 1)
		.select("userId")
		.limit(1)
		.executeTakeFirst();

	if (highlightedTournamentResult) {
		return true;
	}

	const highlightedCalendarEventResult = await db
		.selectFrom("UserResultHighlight")
		.where("userId", "=", userId)
		.select(["userId"])
		.limit(1)
		.executeTakeFirst();

	return !!highlightedCalendarEventResult;
}

export async function findResultPlacementsByUserId(userId: number) {
	const tournamentResults = await db
		.selectFrom("TournamentResult")
		.select(["TournamentResult.placement"])
		.where("userId", "=", userId)
		.execute();

	const calendarEventResults = await db
		.selectFrom("CalendarEventResultPlayer")
		.innerJoin(
			"CalendarEventResultTeam",
			"CalendarEventResultTeam.id",
			"CalendarEventResultPlayer.teamId",
		)
		.select(["CalendarEventResultTeam.placement"])
		.where("CalendarEventResultPlayer.userId", "=", userId)
		.execute();

	return [
		...tournamentResults.map((r) => ({ placement: r.placement })),
		...calendarEventResults.map((r) => ({ placement: r.placement })),
	];
}

const searchSelectedFields = (eb: ExpressionBuilder<DB, "User">) =>
	[
		...commonUserSelect(eb),
		"User.inGameName",
		"User.tournamentName",
		"PlusTier.tier as plusTier",
		"User.discordUniqueName",
	] as const;

const SEARCHED_NAME_COLUMNS = [
	"User.username",
	"User.inGameName",
	"User.discordUniqueName",
] as const;

/**
 * Users whose name, in-game name or Discord name matches the query, exact matches (custom URL too)
 * first. From 3 characters on the names may contain the query anywhere, 2 characters match the start
 * of a name and 1 character only whole names, so every query length is served by an index.
 */
export async function search({
	query,
	limit,
}: {
	query: string;
	limit: number;
}) {
	// one pass over User with exact matches ranked first instead of an exact pass + a fuzzy pass
	const exactConditions = (eb: ExpressionBuilder<DB, "User">) => [
		...SEARCHED_NAME_COLUMNS.map((column) =>
			equalsIgnoringCase(eb.ref(column), query),
		),
		// custom URLs are saved lowercase, so their unique index serves this
		eb("User.customUrl", "=", query.toLowerCase()),
	];

	const characterCount = [...query].length;

	let dbQuery = db
		.selectFrom("User")
		.leftJoin("PlusTier", "PlusTier.userId", "User.id")
		.select(searchSelectedFields)
		.where("User.isPlaceholder", "=", 0)
		.orderBy(
			(eb) =>
				eb
					.case()
					.when(eb.or(exactConditions(eb)))
					.then(0)
					.else(1)
					.end(),
			"asc",
		);

	// the trigram index needs 3+ characters
	if (characterCount >= 3) {
		// the trigram index prefilters a superset; the LIKE conditions stay the source of truth
		const ftsPhrase = `"${query.replaceAll('"', '""')}"`;
		dbQuery = dbQuery
			.where((eb) =>
				eb.or([
					...SEARCHED_NAME_COLUMNS.map((column) =>
						containsIgnoringCase(eb.ref(column), query),
					),
					eb("User.customUrl", "=", query.toLowerCase()),
				]),
			)
			.innerJoin("UserSearch", "UserSearch.rowid", "User.id")
			.where(sql<boolean>`"UserSearch" match ${ftsPhrase}`);
	} else {
		// a union searches each column's `collate nocase` index, an OR over the columns would scan User
		const nameMatches =
			characterCount === 1 ? equalsIgnoringCase : startsWithIgnoringCase;
		dbQuery = dbQuery.where("User.id", "in", (eb) =>
			SEARCHED_NAME_COLUMNS.reduce(
				(union, column) =>
					union.union(
						eb
							.selectFrom("User")
							.select("User.id")
							.where((innerEb) => nameMatches(innerEb.ref(column), query)),
					),
				eb
					.selectFrom("User")
					.select("User.id")
					.where("User.customUrl", "=", query.toLowerCase()),
			),
		);
	}

	return (
		dbQuery
			.orderBy(
				(eb) =>
					eb
						.case()
						.when("PlusTier.tier", "is", null)
						.then(4)
						.else(eb.ref("PlusTier.tier"))
						.end(),
				"asc",
			)
			// deterministic order for ties so both query paths return the same rows
			.orderBy("User.id", "asc")
			.limit(limit)
			.execute()
	);
}

export function searchExact(args: {
	id?: number;
	discordId?: string;
	customUrl?: string;
}) {
	let query = db
		.selectFrom("User")
		.leftJoin("PlusTier", "PlusTier.userId", "User.id")
		.select(searchSelectedFields)
		.where("User.isPlaceholder", "=", 0);

	let filtered = false;

	if (typeof args.id === "number") {
		filtered = true;
		query = query.where("User.id", "=", args.id);
	}

	if (typeof args.discordId === "string") {
		filtered = true;
		query = query.where("User.discordId", "=", args.discordId);
	}

	if (typeof args.customUrl === "string") {
		filtered = true;
		query = query.where("User.customUrl", "=", args.customUrl);
	}

	invariant(filtered, "No search criteria provided");

	return query.execute();
}

export async function findCurrentFriendCodeByUserId(userId: number) {
	return db
		.selectFrom("UserFriendCode")
		.select([
			"UserFriendCode.friendCode",
			"UserFriendCode.createdAt",
			"UserFriendCode.submitterUserId",
		])
		.where("userId", "=", userId)
		.orderBy("UserFriendCode.createdAt", "desc")
		.limit(1)
		.executeTakeFirst();
}

/** All friend codes a user has ever submitted. */
export async function findFriendCodesByUserId(userId: number) {
	return db
		.selectFrom("UserFriendCode")
		.leftJoin("User", "User.id", "UserFriendCode.submitterUserId")
		.select([
			"UserFriendCode.friendCode",
			"UserFriendCode.createdAt",
			"User.username as submitterUsername",
		])
		.where("UserFriendCode.userId", "=", userId)
		.orderBy("UserFriendCode.createdAt", "desc")
		.execute();
}

let cachedFriendCodes: Set<string> | null = null;

/** Drops the cached friend codes, for when the table was written to behind this module's back. */
export function clearFriendCodesCache() {
	cachedFriendCodes = null;
}

export async function findAllCurrentFriendCodes() {
	if (cachedFriendCodes) {
		return cachedFriendCodes;
	}

	const allFriendCodes = await db
		.selectFrom("UserFriendCode")
		.select(["UserFriendCode.friendCode", "UserFriendCode.userId"])
		.orderBy("UserFriendCode.createdAt", "desc")
		.execute();

	const seenUserIds = new Set<number>();
	const friendCodes = new Set<string>();

	for (const row of allFriendCodes) {
		if (seenUserIds.has(row.userId)) {
			continue;
		}

		seenUserIds.add(row.userId);
		friendCodes.add(row.friendCode);
	}

	cachedFriendCodes = friendCodes;

	return friendCodes;
}

export async function findInGameNameByUserId(userId: number) {
	return (
		await db
			.selectFrom("User")
			.select("User.inGameName")
			.where("id", "=", userId)
			.executeTakeFirst()
	)?.inGameName;
}

export async function findPatronStartedAtByUserId(userId: number) {
	return (
		await db
			.selectFrom("User")
			.select("User.patronStartedAt")
			.where("id", "=", userId)
			.executeTakeFirst()
	)?.patronStartedAt;
}

/** Division and season of the last LUTI the user placed in, `null` when they never have. */
export async function findDivByUserId(userId: number) {
	const row = await db
		.selectFrom("User")
		.select(["User.div", "User.divSeason"])
		.where("id", "=", userId)
		.executeTakeFirst();

	if (!row?.div) return null;

	return { div: row.div, divSeason: row.divSeason };
}

export async function findJoinOrderByUserId(userId: number) {
	const row = await db
		.selectFrom("User")
		.select("User.joinOrder")
		.where("id", "=", userId)
		.executeTakeFirst();

	if (!row?.joinOrder) return null;

	return {
		joinOrder: row.joinOrder,
		isSpl2: row.joinOrder <= SPL2_JOIN_ORDER_CUTOFF,
	};
}

export async function findCommissionsByUserId(userId: number) {
	return await db
		.selectFrom("User")
		.select([
			"User.commissionsOpen",
			"User.commissionsOpenedAt",
			"User.commissionText",
		])
		.where("id", "=", userId)
		.executeTakeFirst();
}

export function insertFriendCode(args: TablesInsertable["UserFriendCode"]) {
	cachedFriendCodes?.add(args.friendCode);

	return db.insertInto("UserFriendCode").values(args).execute();
}

/** Inserts or updates the user by Discord id. The avatar is stored separately via {@link replaceSyncedAvatar}. */
export function upsert(
	args: Pick<
		TablesInsertable["User"],
		| "defaultName"
		| "discordUniqueName"
		| "twitch"
		| "youtubeId"
		| "youtubeName"
		| "bsky"
	> & { discordId: string },
) {
	return db
		.insertInto("User")
		.values((eb) => ({
			...args,
			createdAt: databaseTimestampNow(),
			joinOrder: eb
				.selectFrom("User")
				.select(
					eb(
						eb.fn.coalesce(eb.fn.max("joinOrder"), eb.val(0)),
						"+",
						eb.val(1),
					).as("nextJoinOrder"),
				),
		}))
		.onConflict((oc) => {
			return oc.column("discordId").doUpdateSet({
				...R.omit(args, ["discordId"]),
			});
		})
		.returning(["id", "discordAvatar", "syncedAvatarImgId"])
		.executeTakeFirstOrThrow();
}

/**
 * Points the user's synced avatar at a newly stored image file (`null` = no avatar) and deletes the
 * previous image row. Returns the previous file name so its files can be deleted from storage.
 */
export function replaceSyncedAvatar({
	userId,
	discordAvatar,
	fileName,
}: {
	userId: number;
	/** Hash of the Discord avatar the file was copied from. */
	discordAvatar: string | null;
	fileName: string | null;
}) {
	return db.transaction().execute(async (trx) => {
		const previous = await trx
			.selectFrom("User")
			.leftJoin(
				"UnvalidatedUserSubmittedImage",
				"UnvalidatedUserSubmittedImage.id",
				"User.syncedAvatarImgId",
			)
			.select([
				"UnvalidatedUserSubmittedImage.id",
				"UnvalidatedUserSubmittedImage.url",
			])
			.where("User.id", "=", userId)
			.executeTakeFirstOrThrow();

		const image = fileName
			? await ImageRepository.insert(
					{
						submitterUserId: userId,
						url: fileName,
						validatedAt: databaseTimestampNow(),
					},
					trx,
				)
			: null;

		await trx
			.updateTable("User")
			.set({ discordAvatar, syncedAvatarImgId: image?.id ?? null })
			.where("id", "=", userId)
			.execute();

		if (previous.id) {
			await trx
				.deleteFrom("UnvalidatedUserSubmittedImage")
				.where("id", "=", previous.id)
				.execute();
		}

		return previous.url;
	});
}

type UpdateProfileArgs = Pick<
	TablesInsertable["User"],
	| "country"
	| "customUrl"
	| "customName"
	| "pronouns"
	| "inGameName"
	| "commissionText"
	| "commissionsOpen"
> & {
	customAvatarImgId?: number | null;
};
export function updateOwnProfile(args: UpdateProfileArgs) {
	const userId = actorId();
	return db.transaction().execute(async (trx) => {
		// a removed or replaced custom avatar's image row is cleaned up
		const current = await trx
			.selectFrom("User")
			.select("User.customAvatarImgId")
			.where("id", "=", userId)
			.executeTakeFirst();
		if (
			current?.customAvatarImgId &&
			current.customAvatarImgId !== args.customAvatarImgId
		) {
			await trx
				.deleteFrom("UnvalidatedUserSubmittedImage")
				.where("id", "=", current.customAvatarImgId)
				.where("UnvalidatedUserSubmittedImage.submitterUserId", "=", userId)
				.execute();
		}

		const user = await trx
			.updateTable("User")
			.set({
				country: args.country,
				customUrl: args.customUrl,
				customName: args.customName,
				pronouns: args.pronouns,
				inGameName: args.inGameName,
				commissionText: args.commissionText,
				commissionsOpen: args.commissionsOpen,
				commissionsOpenedAt:
					args.commissionsOpen === 1 ? databaseTimestampNow() : null,
				customAvatarImgId: args.customAvatarImgId ?? null,
			})
			.where("id", "=", userId)
			.returning(["User.id", "User.customUrl"])
			.executeTakeFirstOrThrow();

		const inGameNameUpdatedTournamentIds = args.inGameName
			? await TournamentTeamRepository.updateOwnMemberInGameNameForNonStarted(
					args.inGameName,
					trx,
				)
			: [];

		return { ...user, inGameNameUpdatedTournamentIds };
	});
}

/** Bulk-sets each user's latest LUTI division. Used by the `ComputeLutiDivs` routine. */
export function updateManyDivs(
	updates: Array<{ userId: number; div: string; divSeason: number | null }>,
) {
	if (updates.length === 0) return;

	return db.transaction().execute(async (trx) => {
		for (const { userId, div, divSeason } of updates) {
			await trx
				.updateTable("User")
				.set({ div, divSeason })
				.where("id", "=", userId)
				.execute();
		}
	});
}

export function updateOwnCustomTheme(css: CustomTheme | null) {
	return db
		.updateTable("User")
		.set({
			customTheme: css ? JSON.stringify(css) : null,
		})
		.where("id", "=", actorId())
		.execute();
}

export function updateOwnPresenceChoice(presenceChoice: PresenceChoice) {
	return db
		.updateTable("User")
		.set({ presenceChoice })
		.where("id", "=", actorId())
		.execute();
}

export function updateOwnPreferences(newPreferences: UserPreferences) {
	const userId = actorId();
	return db.transaction().execute(async (trx) => {
		const current =
			(
				await trx
					.selectFrom("User")
					.select("User.preferences")
					.where("id", "=", userId)
					.executeTakeFirstOrThrow()
			).preferences ?? {};

		const mergedPreferences = {
			...current,
			...newPreferences,
		};

		await trx
			.updateTable("User")
			.set({
				preferences: JSON.stringify(mergedPreferences),
			})
			.where("id", "=", userId)
			.execute();
	});
}

type UpdateResultHighlightsArgs = {
	resultTeamIds: Array<number>;
	resultTournamentTeamIds: Array<number>;
};
export function updateOwnResultHighlights(args: UpdateResultHighlightsArgs) {
	const userId = actorId();
	return db.transaction().execute(async (trx) => {
		await trx
			.deleteFrom("UserResultHighlight")
			.where("userId", "=", userId)
			.execute();

		await trx
			.insertInto("UserResultHighlight")
			.values(
				args.resultTeamIds.map((teamId) => ({
					userId,
					teamId,
				})),
			)
			.execute();

		await trx
			.updateTable("TournamentResult")
			.set({
				isHighlight: 0,
			})
			.where("TournamentResult.userId", "=", userId)
			.execute();

		if (args.resultTournamentTeamIds.length > 0) {
			await trx
				.updateTable("TournamentResult")
				.set({
					isHighlight: 1,
				})
				.where("TournamentResult.userId", "=", userId)
				.where(
					"TournamentResult.tournamentTeamId",
					"in",
					args.resultTournamentTeamIds,
				)
				.execute();
		}
	});
}

export function updateOwnBuildSorting(buildSorting: BuildSort[] | null) {
	return db
		.updateTable("User")
		.set({ buildSorting: buildSorting ? JSON.stringify(buildSorting) : null })
		.where("id", "=", actorId())
		.execute();
}

export type UpdatePatronDataArgs = Array<
	Pick<Tables["User"], "discordId" | "patronTier" | "patronStartedAt">
>;
export function updatePatronData(users: UpdatePatronDataArgs) {
	return db.transaction().execute(async (trx) => {
		const patronDiscordIds = users.map((user) => user.discordId);

		await trx
			.updateTable("User")
			.set({
				patronTier: null,
				patronStartedAt: null,
				patronExpiresAt: null,
			})
			// "> 0" instead of "is not null" so that the patronTier index gets used
			.where("patronTier", ">", 0)
			.where((eb) =>
				eb.or([
					eb("patronExpiresAt", "<", databaseTimestampNow()),
					eb("patronExpiresAt", "is", null),
				]),
			)
			.$if(patronDiscordIds.length > 0, (qb) =>
				qb.where("discordId", "not in", patronDiscordIds),
			)
			.execute();

		for (const user of users) {
			await trx
				.updateTable("User")
				.set({
					patronTier: user.patronTier,
					patronStartedAt: user.patronStartedAt,
					patronExpiresAt: null,
				})
				.where("User.discordId", "=", user.discordId)
				.where((eb) =>
					eb.or([
						eb("patronTier", "is not", user.patronTier),
						eb("patronStartedAt", "is not", user.patronStartedAt),
						eb("patronExpiresAt", "is not", null),
					]),
				)
				.execute();
		}
	});
}

export async function anyUserPrefersNoScreen(
	userIds: number[],
): Promise<boolean> {
	if (userIds.length === 0) return false;

	const result = await db
		.selectFrom("User")
		.select("User.id")
		.where("User.id", "in", userIds)
		.where(avoidsScreen(), "=", 1)
		.executeTakeFirst();

	return Boolean(result);
}

export async function findSocialLinksByUserId(userId: number) {
	const user = await db
		.selectFrom("User")
		.select([
			"User.twitch",
			"User.youtubeId",
			"User.youtubeName",
			"User.bsky",
			"User.discordUniqueName",
		])
		.where("User.id", "=", userId)
		.executeTakeFirst();

	if (!user) return [];

	const links: Array<
		| {
				type: "url";
				platform: "twitch" | "youtube" | "bsky";
				/** Account name on the platform, null if only an id is known */
				name: string | null;
				url: string;
		  }
		| { type: "text"; platform: "discord"; name: string }
	> = [];

	if (user.twitch) {
		links.push({
			type: "url",
			platform: "twitch",
			name: user.twitch,
			url: twitchUrl(user.twitch),
		});
	}
	if (user.youtubeId) {
		links.push({
			type: "url",
			platform: "youtube",
			name: user.youtubeName,
			url: youtubeUrl(user.youtubeId),
		});
	}
	if (user.bsky) {
		links.push({
			type: "url",
			platform: "bsky",
			name: user.bsky,
			url: bskyUrl(user.bsky),
		});
	}
	if (user.discordUniqueName) {
		links.push({
			type: "text",
			platform: "discord",
			name: user.discordUniqueName,
		});
	}

	return links;
}

/** Users whose connected Twitch login or YouTube channel id is among the given ones. */
export function findIdsByStreamAccounts({
	twitchNames,
	youtubeIds,
}: {
	twitchNames: string[];
	youtubeIds: string[];
}) {
	if (twitchNames.length === 0 && youtubeIds.length === 0) return [];

	return db
		.selectFrom("User")
		.select(["User.id", "User.twitch", "User.youtubeId"])
		.where((eb) =>
			eb.or([
				...(twitchNames.length > 0
					? [eb("User.twitch", "in", twitchNames)]
					: []),
				...(youtubeIds.length > 0
					? [eb("User.youtubeId", "in", youtubeIds)]
					: []),
			]),
		)
		.execute();
}

async function replaceWidgets(
	trx: Transaction<DB>,
	userId: number,
	widgets: Array<Tables["UserWidget"]["widget"]>,
) {
	await trx.deleteFrom("UserWidget").where("userId", "=", userId).execute();

	await trx
		.insertInto("UserWidget")
		.values(
			widgets.map((widget, index) => ({
				userId,
				index,
				widget: JSON.stringify(widget),
			})),
		)
		.execute();
}
