import type {
	Expression,
	ExpressionBuilder,
	NotNull,
	SqlBool,
	Transaction,
} from "kysely";
import { sql } from "kysely";
import * as R from "remeda";
import { precompileSelect } from "~/db/precompiled-select";
import { db } from "~/db/sql";
import type { DB, DBBoolean, Tables, TablesInsertable } from "~/db/tables";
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
import { userRoles } from "~/modules/permissions/mapper.server";
import { isSupporter } from "~/modules/permissions/utils";
import { isoString } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import {
	asTimestamp,
	avoidsScreen,
	commonUserSelect,
	containsIgnoringCase,
	equalsIgnoringCase,
	isStartingDivisionTier,
	jsonArrayFrom,
	jsonObjectFrom,
	RESULT_TIER,
	startsWithIgnoringCase,
	submittedImageUrl,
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
	hasSettings,
	trophySettingsWithReplacedIds,
	widgetsAvailableTo,
	withTrophyWidget,
} from "./core/widgets/portfolio";
import { WIDGET_LOADERS } from "./core/widgets/portfolio-loaders.server";
import type {
	LoadedWidget,
	StoredWidget,
	WidgetJson,
} from "./core/widgets/types";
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
	return userByIdQuery(id)
		.select(["User.id", "User.username", "User.inGameName"])
		.where("User.isPlaceholder", "=", 1)
		.executeTakeFirst();
}

/** The given user ids minus placeholder players, who can't receive anything as they can't log in. */
export async function filterOutPlaceholders(userIds: number[]) {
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

/** The common fields of the users, in no particular order. */
export async function findAllByIds(userIds: number[]) {
	if (userIds.length === 0) return [];

	return db
		.selectFrom("User")
		.select((eb) => commonUserSelect(eb))
		.where("User.id", "in", userIds)
		.execute();
}

/** Discord ids of the given users keyed by user id, placeholder players left out. Not for public responses. */
export async function findDiscordIdsByUserIds(userIds: number[]) {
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
	const rows = await db
		.selectFrom("PlusTier")
		.select(["PlusTier.userId", "PlusTier.tier"])
		.where("PlusTier.userId", "in", userIds)
		.execute();

	return new Map(rows.map((row) => [row.userId, row.tier]));
}

export async function findBuildFieldsByUserId(userId: number) {
	const row = await userByIdQuery(userId)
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
	return layoutDataByIdQuery.executeTakeFirst({
		userId,
		maxBuildIsPrivate: userId === loggedInUserId ? 1 : 0,
	});
}

const layoutDataByIdQuery = precompileSelect(
	({
		userId,
		maxBuildIsPrivate,
	}: {
		userId: number;
		/** 0 counts only the public builds, 1 the private ones too. */
		maxBuildIsPrivate: DBBoolean;
	}) =>
		userByIdQuery(userId)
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
					.where("Build.isPrivate", "<=", maxBuildIsPrivate)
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
			}>(),
);

export function findEditableProfileById(userId: number) {
	return userByIdQuery(userId)
		.select((eb) => [
			"User.country",
			"User.inGameName",
			"User.customName",
			"User.customUrl",
			"User.pronouns",
			"User.commissionsOpen",
			"User.commissionText",
			"User.customAvatarImgId",
			submittedImageUrl(eb.ref("User.customAvatarImgId")).as("customAvatarUrl"),
		])
		.executeTakeFirst();
}

export async function upsertWidgets(userId: number, widgets: StoredWidget[]) {
	return db
		.transaction()
		.execute((trx) => replaceWidgets(trx, userId, widgets));
}

/** Replaces the widget with the same id in the user's layout. No-op when the layout has no such widget. */
export async function updateWidget(
	userId: number,
	updatedWidget: StoredWidget,
) {
	return db.transaction().execute(async (trx) => {
		const rows = await trx
			.selectFrom("UserWidget")
			.select("UserWidget.widget")
			.where("UserWidget.userId", "=", userId)
			.orderBy("UserWidget.index", "asc")
			.execute();
		const widgets =
			rows.length > 0
				? rows.map((row) => widgetFromJson(row.widget))
				: DEFAULT_WIDGETS;
		if (!widgets.some((widget) => widget.id === updatedWidget.id)) return;

		await replaceWidgets(
			trx,
			userId,
			widgets.map((widget) =>
				widget.id === updatedWidget.id ? updatedWidget : widget,
			),
		);
	});
}

/**
 * Adds the trophy widget to the saved layouts of the given users where it fits (see {@link withTrophyWidget}).
 * Users on the default layout have nothing saved and are left alone, the default already has it.
 */
export async function addTrophyWidgetIfRoom(
	userIds: number[],
	trx: Transaction<DB>,
) {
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
			userRows.map((row) => widgetFromJson(row.widget)),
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
			.set({ widget: { ...widget, settings } })
			.where("userId", "=", userId)
			.where("index", "=", index)
			.execute();
	}
}

export async function findStoredWidgetsByUserId(
	userId: number,
): Promise<StoredWidget[]> {
	const rows = await db
		.selectFrom("UserWidget")
		.innerJoin("User", "User.id", "UserWidget.userId")
		.select(["UserWidget.widget", "User.patronTier"])
		.where("UserWidget.userId", "=", userId)
		.orderBy("UserWidget.index", "asc")
		.execute();

	if (rows.length === 0) return DEFAULT_WIDGETS;

	return widgetsAvailableTo(
		rows.map((row) => widgetFromJson(row.widget)),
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
				hasSettings: hasSettings(definition),
				slot: definition.slot,
			} as LoadedWidget;
		}),
	);

	return loadedWidgets.filter((w) => w !== null);
}

export function findByCustomUrl(customUrl: string) {
	return (
		db
			.selectFrom("User")
			.select(["User.id", "User.customUrl", "User.patronTier"])
			// custom URLs are saved lowercase
			.where("customUrl", "=", customUrl.toLowerCase())
			.executeTakeFirst()
	);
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
	const user = await userByIdQuery(id)
		.select("User.username")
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
					.select((teamEb) => [
						"Team.name",
						"Team.customUrl",
						submittedImageUrl(teamEb.ref("Team.avatarImgId")).as("avatarUrl"),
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
	return userByIdQuery(id)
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
						"BanLog.isBannedPermanently",
						"BanLog.bannedUntil",
						"BanLog.bannedReason",
						"BanLog.createdAt",
						...commonUserSelect(banLogEb),
					])
					.where("BanLog.userId", "=", id)
					.orderBy("BanLog.createdAt", "desc")
					.orderBy("BanLog.id", "desc"),
			).as("banLogs"),
		])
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

	const { seededShuffle } = seededRandom(
		Temporal.Now.plainDateISO("UTC").toString(),
	);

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

const maxEventStartTimeExpr = asTimestamp(
	sql<Temporal.Instant>`(select max(${sql.ref("CalendarEventDate.startsAt")}) from ${sql.table("CalendarEventDate")} where ${sql.ref("CalendarEventDate.eventId")} = ${sql.ref("CalendarEvent.id")})`,
);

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
	Temporal.Instant.from(`${year}-01-01T00:00Z`);

const yearEndsAt = (year: number) =>
	yearStartsAt(year + 1).subtract({ seconds: 1 });

/** Conditions of the filters that work the same for both kinds of results. */
const sharedResultConditions = (
	eb: ExpressionBuilder<DB, "CalendarEvent">,
	filters: ResultsFilters,
	columns: {
		teamName: Expression<string>;
		placement: Expression<number>;
		participantCount: Expression<number | null>;
	},
) => {
	const conditions: Expression<SqlBool>[] = [];

	if (filters.tournamentName) {
		conditions.push(
			containsIgnoringCase(
				eb.ref("CalendarEvent.name"),
				filters.tournamentName,
			),
		);
	}
	if (filters.teamName) {
		conditions.push(containsIgnoringCase(columns.teamName, filters.teamName));
	}
	if (filters.maxPlacement) {
		conditions.push(eb(columns.placement, "<=", filters.maxPlacement));
	}
	if (filters.minParticipantCount) {
		conditions.push(
			eb(columns.participantCount, ">=", filters.minParticipantCount),
		);
	}
	if (filters.fromYear) {
		conditions.push(
			eb(maxEventStartTimeExpr, ">=", yearStartsAt(filters.fromYear)),
		);
	}
	if (filters.toYear) {
		conditions.push(
			eb(maxEventStartTimeExpr, "<=", yearEndsAt(filters.toYear)),
		);
	}

	return conditions;
};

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

	return query.where((eb) =>
		eb.and(
			sharedResultConditions(eb, filters, {
				teamName: eb.ref("CalendarEventResultTeam.name"),
				placement: eb.ref("CalendarEventResultTeam.placement"),
				participantCount: eb.ref("CalendarEvent.participantCount"),
			}),
		),
	);
};

/** Tier of the division the result was placed in, falling back to the tournament's own tier. */
const baseTournamentResultsQuery = (
	userId: number,
	filters: ResultsFilters,
) => {
	// the team and tournament always exist, left joined as SQLite skips a left join nothing is read from
	let query = db
		.selectFrom("TournamentResult")
		.innerJoin(
			"CalendarEvent",
			"CalendarEvent.tournamentId",
			"TournamentResult.tournamentId",
		)
		.leftJoin(
			"TournamentTeam",
			"TournamentTeam.id",
			"TournamentResult.tournamentTeamId",
		)
		.leftJoin("Tournament", "Tournament.id", "TournamentResult.tournamentId")
		.leftJoin("TournamentDivisionTier", (join) =>
			join.on(isStartingDivisionTier),
		)
		.where("TournamentResult.userId", "=", userId);

	if (!includesTournamentResults(filters)) {
		return query.where(NEVER_MATCHES);
	}

	if (filters.showHighlightsOnly) {
		query = query.where("TournamentResult.isHighlight", "=", 1);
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

	return query.where((eb) =>
		eb.and(
			sharedResultConditions(eb, filters, {
				teamName: eb.ref("TournamentTeam.name").$notNull(),
				placement: eb.ref("TournamentResult.placement"),
				participantCount: eb.ref("TournamentResult.participantCount"),
			}),
		),
	);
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
			page!.calendarEventTeamIds.length > 0
				? qb.where(
						"CalendarEventResultTeam.id",
						"in",
						page!.calendarEventTeamIds,
					)
				: qb.where(NEVER_MATCHES),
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
			maxEventStartTimeExpr.as("startsAt"),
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
			page!.tournamentTeamIds.length > 0
				? qb.where(
						"TournamentResult.tournamentTeamId",
						"in",
						page!.tournamentTeamIds,
					)
				: qb.where(NEVER_MATCHES),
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
			"TournamentResult.tournamentTeamId as teamId",
			eb.ref("TournamentTeam.name").$notNull().as("teamName"),
			"TournamentResult.isHighlight",
			RESULT_TIER.as("tier"),
			maxEventStartTimeExpr.as("startsAt"),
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
		.select([
			sql<number | null>`"CalendarEventResultTeam"."id"`.as(
				"calendarEventTeamId",
			),
			sql<number | null>`null`.as("tournamentTeamId"),
			maxEventStartTimeExpr.as("startsAt"),
		])
		.unionAll(
			baseTournamentResultsQuery(userId, filters).select([
				sql<number | null>`null`.as("calendarEventTeamId"),
				sql<number | null>`"TournamentResult"."tournamentTeamId"`.as(
					"tournamentTeamId",
				),
				maxEventStartTimeExpr.as("startsAt"),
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
	const calendarEventResults = await baseCalendarEventResultsQuery(
		userId,
		filters,
	)
		.select(({ fn }) => fn.countAll<number>().as("count"))
		.executeTakeFirstOrThrow();

	const tournamentResults = await baseTournamentResultsQuery(userId, filters)
		.select(({ fn }) => fn.countAll<number>().as("count"))
		.executeTakeFirstOrThrow();

	return calendarEventResults.count + tournamentResults.count;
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

	return [...tournamentResults, ...calendarEventResults];
}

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

	let dbQuery = searchedUsersQuery().orderBy(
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
	let query = searchedUsersQuery();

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
		query = query.where("User.customUrl", "=", args.customUrl.toLowerCase());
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

	const currentFriendCodes = R.uniqueBy(allFriendCodes, (row) => row.userId);
	cachedFriendCodes = new Set(currentFriendCodes.map((row) => row.friendCode));

	return cachedFriendCodes;
}

export async function findInGameNameByUserId(userId: number) {
	const user = await userByIdQuery(userId)
		.select("User.inGameName")
		.executeTakeFirst();

	return user?.inGameName;
}

export async function findPatronStartedAtByUserId(userId: number) {
	const user = await userByIdQuery(userId)
		.select("User.patronStartedAt")
		.executeTakeFirst();

	return user?.patronStartedAt;
}

/** Division and season of the last LUTI the user placed in, `null` when they never have. */
export async function findDivByUserId(userId: number) {
	const row = await userByIdQuery(userId)
		.select(["User.div", "User.divSeason"])
		.executeTakeFirst();

	if (!row?.div) return null;

	return { div: row.div, divSeason: row.divSeason };
}

export async function findJoinOrderByUserId(userId: number) {
	const row = await userByIdQuery(userId)
		.select("User.joinOrder")
		.executeTakeFirst();

	if (!row?.joinOrder) return null;

	return {
		joinOrder: row.joinOrder,
		isSpl2: row.joinOrder <= SPL2_JOIN_ORDER_CUTOFF,
	};
}

export async function findCommissionsByUserId(userId: number) {
	return userByIdQuery(userId)
		.select([
			"User.commissionsOpen",
			"User.commissionsOpenedAt",
			"User.commissionText",
		])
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
			createdAt: Temporal.Now.instant(),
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
		.onConflict((oc) =>
			oc.column("discordId").doUpdateSet(R.omit(args, ["discordId"])),
		)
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
						validatedAt: Temporal.Now.instant(),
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
			.select(["User.customAvatarImgId", "User.commissionsOpenedAt"])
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
				...args,
				commissionsOpenedAt:
					args.commissionsOpen === 1
						? (current?.commissionsOpenedAt ?? Temporal.Now.instant())
						: null,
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
			customTheme: css,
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
		const { preferences } = await trx
			.selectFrom("User")
			.select("User.preferences")
			.where("id", "=", userId)
			.executeTakeFirstOrThrow();

		await trx
			.updateTable("User")
			.set({
				preferences: { ...preferences, ...newPreferences },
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
			.values(args.resultTeamIds.map((teamId) => ({ userId, teamId })))
			.execute();

		await trx
			.updateTable("TournamentResult")
			.set({ isHighlight: 0 })
			.where("TournamentResult.userId", "=", userId)
			.execute();

		await trx
			.updateTable("TournamentResult")
			.set({ isHighlight: 1 })
			.where("TournamentResult.userId", "=", userId)
			.where(
				"TournamentResult.tournamentTeamId",
				"in",
				args.resultTournamentTeamIds,
			)
			.execute();
	});
}

export function updateOwnBuildSorting(buildSorting: BuildSort[] | null) {
	return db
		.updateTable("User")
		.set({ buildSorting })
		.where("id", "=", actorId())
		.execute();
}

export type UpdatePatronDataArgs = Array<
	Pick<Tables["User"], "discordId" | "patronTier" | "patronStartedAt">
>;
export function updatePatronData(users: UpdatePatronDataArgs) {
	return db.transaction().execute(async (trx) => {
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
					eb("patronExpiresAt", "<", Temporal.Now.instant()),
					eb("patronExpiresAt", "is", null),
				]),
			)
			.where(
				"discordId",
				"not in",
				users.map((user) => user.discordId),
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
	const result = await db
		.selectFrom("User")
		.select("User.id")
		.where("User.id", "in", userIds)
		.where(avoidsScreen(), "=", 1)
		.executeTakeFirst();

	return Boolean(result);
}

export async function findSocialLinksByUserId(userId: number) {
	const user = await userByIdQuery(userId)
		.select([
			"User.twitch",
			"User.youtubeId",
			"User.youtubeName",
			"User.bsky",
			"User.discordUniqueName",
		])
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

function searchedUsersQuery() {
	return db
		.selectFrom("User")
		.leftJoin("PlusTier", "PlusTier.userId", "User.id")
		.select((eb) => [
			...commonUserSelect(eb),
			"User.inGameName",
			"User.tournamentName",
			"PlusTier.tier as plusTier",
			"User.discordUniqueName",
		])
		.where("User.isPlaceholder", "=", 0);
}

function userByIdQuery(id: number) {
	return db.selectFrom("User").where("User.id", "=", id);
}

async function replaceWidgets(
	trx: Transaction<DB>,
	userId: number,
	widgets: StoredWidget[],
) {
	await trx.deleteFrom("UserWidget").where("userId", "=", userId).execute();

	await trx
		.insertInto("UserWidget")
		.values(
			widgets.map((widget, index) => ({
				userId,
				index,
				widget: widgetToJson(widget),
			})),
		)
		.execute();
}

function widgetFromJson(widget: WidgetJson): StoredWidget {
	if (widget.id !== "countdown") return widget;

	return {
		...widget,
		settings: {
			...widget.settings,
			date: Temporal.Instant.from(widget.settings.date),
		},
	};
}

function widgetToJson(widget: StoredWidget): WidgetJson {
	if (widget.id !== "countdown") return widget;

	return {
		...widget,
		settings: {
			...widget.settings,
			date: isoString(widget.settings.date),
		},
	};
}
