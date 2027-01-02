import {
	type AliasedRawBuilder,
	type ColumnType,
	type Expression,
	type ExpressionBuilder,
	type RawBuilder,
	type SqlBool,
	sql,
} from "kysely";
import type {
	jsonArrayFrom as sqliteJsonArrayFrom,
	jsonBuildObject as sqliteJsonBuildObject,
	jsonObjectFrom as sqliteJsonObjectFrom,
} from "kysely/helpers/sqlite";
import { Config } from "~/config";
import {
	jsonValuedNode,
	jsonValuedSelection,
	selectionOutputName,
} from "~/db/json-selections";
import { db } from "~/db/sql";
import type { DB, DBBoolean, Tables } from "~/db/tables";
import type { CustomTheme } from "~/db/tables-json";
import {
	NOT_TIMESTAMP_MARKER,
	TIMESTAMP_MARKER,
} from "~/db/timestamp-selections";
import * as AvatarAccessory from "~/features/avatar-accessory/core/AvatarAccessory";
import * as Seasons from "~/features/mmr/core/Seasons";
import type { TournamentStatus } from "~/features/tournament/tournament-urls";
import { SUPPORTER_MIN_PATRON_TIER } from "~/modules/permissions/utils";
import { utcOffsetPeriods } from "./dates";
import { safeNumberParse } from "./number";
import { errorIsSqliteForeignKeyConstraintFailure } from "./sql";
import { USER_SUBMITTED_IMAGE_ROOT } from "./urls";

// LIKE folds ASCII case only, but it's much cheaper than calling `unicode_lower` for every row
const NON_ASCII_CASED_LETTER_REGEX = /(?=\P{ASCII})\p{Cased}/u;
const NON_ASCII_REGEX = /\P{ASCII}/u;

/** The `yyyy-MM-dd` date a database timestamp falls on in `timeZone`, exact for timestamps `during` the given range. */
export function dateInTimeZoneSql(
	timestamp: Expression<Temporal.Instant | number | null>,
	{
		timeZone,
		during,
	}: {
		timeZone: string;
		during: { starts: Temporal.Instant; ends: Temporal.Instant };
	},
) {
	const periods = utcOffsetPeriods(timeZone, during);
	const lastPeriod = periods[periods.length - 1];
	const offsetSeconds =
		periods.length === 1
			? sql<number>`${lastPeriod.offsetSeconds}`
			: sql<number>`case ${sql.join(
					periods
						.slice(1)
						.map(
							(period, idx) =>
								sql`when ${timestamp} < ${period.startsAt} then ${periods[idx].offsetSeconds}`,
						),
					sql` `,
				)} else ${lastPeriod.offsetSeconds} end`;

	return notTimestamp(
		sql<string>`date(${timestamp} + ${offsetSeconds}, 'unixepoch')`,
	);
}

/** The values of a list given as one JSON parameter, for an `in` whose SQL doesn't change with the length of the list (see `precompileSelect`). An empty list matches nothing. */
export function jsonListValues<T extends string | number = number>(
	listJson: string,
) {
	return sql<T>`(select "value" from json_each(${listJson}))`;
}

/** Base query selecting the user by URL identifier (user id, Discord id or custom URL). */
export function userByIdentifierQuery(identifier: string) {
	return db
		.selectFrom("User")
		.select("User.id")
		.where((eb) => {
			// we don't want to parse discord id's as numbers (length = 18)
			const parsedId =
				identifier.length < 10 ? safeNumberParse(identifier) : null;
			if (parsedId) {
				return eb("User.id", "=", parsedId);
			}

			if (/^\d+$/.test(identifier)) {
				return eb("User.discordId", "=", identifier);
			}

			// custom URLs are saved lowercase
			return eb("User.customUrl", "=", identifier.toLowerCase());
		});
}

/**
 * SQLite expression extracting a Splatoon player's overall peak XP from the denormalized `peakXp`
 * JSON column. `"SplatoonPlayer"` must be in scope at the call site.
 */
export function peakXpOverallSql<T extends number | null = number | null>() {
	return sql<T>`"SplatoonPlayer"."peakXp" ->> '$.overall'`;
}

/**
 * Filter keeping only the `GroupMember` rows that can belong to season `nth`'s matches.
 * `"GroupMember"` must be in scope at the call site.
 */
export function groupMemberOfSeasonSql(nth: number) {
	const { starts, ends } = Seasons.nthToGroupMembershipDateRange(nth);

	return sql<SqlBool>`"GroupMember"."createdAt" between ${starts} and ${ends}`;
}

type CommonUserSelectOptions = {
	alias?: string;
	prefix?: string;
	idAs?: string;
	/** For tournament scoped queries: `username` resolves to {@link tournamentUsername}. */
	inTournament?: boolean;
};

type UserTableAlias<O> = O extends { alias: infer A extends string }
	? A
	: "User";

type PrefixedUserColumn<O, C extends string> = O extends {
	prefix: infer P extends string;
}
	? `${P}${Capitalize<C>}`
	: C;

type UserIdColumn<O> = O extends { idAs: infer I extends string }
	? I
	: PrefixedUserColumn<O, "id">;

type CommonUserSelectResult<O> = readonly [
	`${UserTableAlias<O>}.id as ${UserIdColumn<O>}`,
	`${UserTableAlias<O>}.username as ${PrefixedUserColumn<O, "username">}`,
	`${UserTableAlias<O>}.customUrl as ${PrefixedUserColumn<O, "customUrl">}`,
	AliasedRawBuilder<string | null, PrefixedUserColumn<O, "avatar">>,
];

/**
 * Select list for the fields shared by every user representation, incl. `avatar` (see
 * {@link userAvatar}). Reads from `"User"` unless `alias` is given; `prefix` prefixes
 * every output column (`sender` → `senderId`, ...), `idAs` renames only the id column and
 * `inTournament` resolves `username` via {@link tournamentUsername}.
 */
export function commonUserSelect<const O extends CommonUserSelectOptions>(
	eb: ExpressionBuilder<DB, any>,
	options?: O,
): CommonUserSelectResult<O> {
	const alias = options?.alias ?? "User";
	const prefix = options?.prefix;

	const outputName = (column: string) =>
		prefix ? `${prefix}${column[0].toUpperCase()}${column.slice(1)}` : column;
	const idName = options?.idAs ?? outputName("id");

	return [
		`${alias}.id as ${idName}`,
		options?.inTournament
			? tournamentUsername(alias).as(outputName("username"))
			: `${alias}.username as ${outputName("username")}`,
		`${alias}.customUrl as ${outputName("customUrl")}`,
		userAvatar(eb, alias).as(outputName("avatar")),
	] as unknown as CommonUserSelectResult<O>;
}

/**
 * File name of the user's avatar (custom one over the one synced from their log in account) or
 * `null`, the client builds the URL with `avatarUrl()`. During an avatar accessory season the
 * avatar with the accessory the user put on is preferred until it expires, unless `withAccessory` is
 * `false`. Outside the seasons the accessory lookup is left out of the SQL altogether.
 */
export function userAvatar(
	eb: ExpressionBuilder<DB, any>,
	alias = "User",
	{ withAccessory = true }: { withAccessory?: boolean } = {},
) {
	const imageUrlOf = (column: "customAvatarImgId" | "syncedAvatarImgId") =>
		eb
			.selectFrom("UserSubmittedImage")
			.select("UserSubmittedImage.url")
			.whereRef("UserSubmittedImage.id", "=", sql.ref(`${alias}.${column}`))
			.$asScalar();

	const plainAvatar = [
		imageUrlOf("customAvatarImgId"),
		imageUrlOf("syncedAvatarImgId"),
	] as const;

	if (!withAccessory || !isAvatarAccessorySeason()) {
		return eb.fn.coalesce(...plainAvatar).$castTo<string | null>();
	}

	const accessoryAvatar = eb
		.selectFrom("UserAvatarAccessory")
		.innerJoin(
			"UserSubmittedImage",
			"UserSubmittedImage.id",
			"UserAvatarAccessory.imgId",
		)
		.select("UserSubmittedImage.url")
		.whereRef("UserAvatarAccessory.userId", "=", sql.ref(`${alias}.id`))
		.where(
			"UserAvatarAccessory.expiresAt",
			">",
			sql<Temporal.Instant>`unixepoch()`,
		)
		.where((inner) =>
			inner("UserAvatarAccessory.baseImgId", "=", userAvatarImgId(eb, alias)),
		)
		.$asScalar();

	return eb.fn
		.coalesce(accessoryAvatar, ...plainAvatar)
		.$castTo<string | null>();
}

let avatarAccessorySeasonWhileBuilding: boolean | undefined;

/** Whether avatar accessories can be shown right now, which decides the SQL {@link userAvatar} builds. */
export function isAvatarAccessorySeason() {
	return (
		avatarAccessorySeasonWhileBuilding ??
		AvatarAccessory.availableAt(Temporal.Now.instant()).length > 0
	);
}

/** Runs `build` with {@link isAvatarAccessorySeason} fixed to `inSeason`, for queries compiled once per season state. */
export function buildForAvatarAccessorySeason<T>(
	inSeason: boolean,
	build: () => T,
): T {
	const previous = avatarAccessorySeasonWhileBuilding;
	avatarAccessorySeasonWhileBuilding = inSeason;
	try {
		return build();
	} finally {
		avatarAccessorySeasonWhileBuilding = previous;
	}
}

/** `UserSubmittedImage` id of the plain avatar {@link userAvatar} shows, or `null` when the user has none. */
export function userAvatarImgId(
	eb: ExpressionBuilder<DB, any>,
	alias = "User",
) {
	const imageIdOf = (column: "customAvatarImgId" | "syncedAvatarImgId") =>
		eb
			.selectFrom("UserSubmittedImage")
			.select("UserSubmittedImage.id")
			.whereRef("UserSubmittedImage.id", "=", sql.ref(`${alias}.${column}`))
			.$asScalar();

	return eb.fn
		.coalesce(imageIdOf("customAvatarImgId"), imageIdOf("syncedAvatarImgId"))
		.$castTo<number | null>();
}

export type CommonUser = Pick<
	Tables["User"],
	"id" | "username" | "customUrl"
> & {
	avatar: string | null;
};

export type UserWithPlusTier = Tables["User"] & {
	plusTier: Tables["PlusTier"]["tier"] | null;
};

export const userIsSupporter = sql<SqlBool>`COALESCE("User"."patronTier", 0) >= ${sql.lit(SUPPORTER_MIN_PATRON_TIER)}`;

/** The user's custom theme, null unless they are a supporter (lapsed supporters lose theirs). */
export const supporterCustomTheme = asJson(
	sql<CustomTheme | null>`IIF(${userIsSupporter}, "User"."customTheme", null)`,
);

export const userChatNameHue = sql<
	string | null
>`IIF(${userIsSupporter}, "User"."customTheme" ->> '--_chat-h', null)`.as(
	"chatNameHue",
);

/**
 * The {@link CommonUser} fields as a plain record of Kysely expressions, for spreading into a
 * hand-built `jsonBuildObject` alongside extra fields. Prefer {@link commonUserJsonObject} when the
 * common fields are the whole object.
 */
export function commonUserObjectFields(eb: ExpressionBuilder<Tables, "User">) {
	return {
		id: eb.ref("User.id"),
		username: eb.ref("User.username"),
		customUrl: eb.ref("User.customUrl"),
		avatar: userAvatar(eb),
	};
}

export function commonUserJsonObject(eb: ExpressionBuilder<Tables, "User">) {
	return jsonBuildObject(commonUserObjectFields(eb));
}

type ExtractedExpressionTypes<E extends Record<string, Expression<unknown>>> = {
	[K in keyof E]: E[K] extends Expression<infer T> ? T : never;
};

/**
 * `json_group_array` aggregate building one object per member row from the {@link CommonUser}
 * fields plus `extras`. `"User"` must be in scope at the call site. Alias it (`.as("members")`)
 * when selecting.
 */
export function commonUserMembersAgg<
	E extends Record<string, Expression<unknown>>,
>(eb: ExpressionBuilder<DB, any>, extras: E) {
	return eb.fn
		.agg("json_group_array", [
			jsonBuildObject({
				...commonUserObjectFields(
					eb as unknown as ExpressionBuilder<Tables, "User">,
				),
				...extras,
			}),
		])
		.$castTo<Array<CommonUser & ExtractedExpressionTypes<E>>>();
}

/** Full URL of the tournament's custom logo (via `avatarImgId`), or null when it has none. */
export function tournamentLogoOrNull(
	eb: ExpressionBuilder<Tables, "CalendarEvent">,
) {
	return submittedImageUrl(eb.ref("CalendarEvent.avatarImgId"), {
		includeUnvalidated: true,
	});
}

/** Full URL of the tournament's custom logo (via `avatarImgId`), falling back to the default logo. */
export function tournamentLogoWithDefault(
	eb: ExpressionBuilder<Tables, "CalendarEvent">,
) {
	return concatUserSubmittedImagePrefix(
		eb.fn.coalesce(
			submittedImageFileName(eb.ref("CalendarEvent.avatarImgId"), {
				includeUnvalidated: true,
			}),
			sql.lit(Config.tournamentDefaultLogo),
		),
	);
}

/**
 * Subquery for the status of the event's tournament, as `Tournament#status` has it (`null` for an event that isn't
 * one), for linking to its landing page. Correlates on `"CalendarEvent"."tournamentId"`.
 */
export function tournamentStatus(
	eb: ExpressionBuilder<Tables, "CalendarEvent">,
) {
	return eb
		.selectFrom("Tournament as StatusTournament")
		.select((tournamentEb) =>
			tournamentEb
				.case()
				.when("StatusTournament.isFinalized", "=", 1)
				.then(sql.lit<TournamentStatus>("FINISHED"))
				.when(
					tournamentEb.exists(
						tournamentEb
							.selectFrom("TournamentStage")
							.select("TournamentStage.id")
							.whereRef(
								"TournamentStage.tournamentId",
								"=",
								"StatusTournament.id",
							),
					),
				)
				.then(sql.lit<TournamentStatus>("ONGOING"))
				.else(sql.lit<TournamentStatus>("UPCOMING"))
				.end()
				.as("status"),
		)
		.whereRef("StatusTournament.id", "=", "CalendarEvent.tournamentId");
}

/**
 * Subquery for the event's earliest `CalendarEventDate` start time (`null` without dates).
 * Correlates on `"CalendarEvent"."id"`; alias when selecting, usable in `orderBy` as is.
 */
export function calendarEventStartTime(
	eb: ExpressionBuilder<Tables, "CalendarEvent">,
) {
	return eb
		.selectFrom("CalendarEventDate")
		.select((eb2) => eb2.fn.min("startsAt").as("startsAt"))
		.whereRef("CalendarEventDate.eventId", "=", "CalendarEvent.id");
}

/**
 * Join condition of the `TournamentDivisionTier` row of the division a team started in (its starting bracket, the first
 * one when `null`).
 */
export function isStartingDivisionTier(
	eb: ExpressionBuilder<DB, "TournamentDivisionTier" | "TournamentTeam">,
) {
	return eb.and([
		eb(
			"TournamentDivisionTier.tournamentId",
			"=",
			eb.ref("TournamentTeam.tournamentId"),
		),
		eb(
			"TournamentDivisionTier.bracketIdx",
			"=",
			eb.fn.coalesce("TournamentTeam.startingBracketIdx", eb.lit(0)),
		),
	]);
}

export function isGroupOfMatch(
	eb: ExpressionBuilder<DB, "GroupMatch" | "Group">,
) {
	return isSideOfMatch(eb, eb.ref("Group.id"));
}

export function isMemberOfMatch(
	eb: ExpressionBuilder<DB, "GroupMatch" | "GroupMember">,
) {
	return isSideOfMatch(eb, eb.ref("GroupMember.groupId"));
}

/** Team ids of the `TournamentMatch`'s opponents, written the way its expression indexes are. */
export const opponentOneId = sql<number>`"TournamentMatch"."opponentOne" ->> '$.id'`;
export const opponentTwoId = sql<number>`"TournamentMatch"."opponentTwo" ->> '$.id'`;

export function isOpponentOfMatch(
	eb: ExpressionBuilder<DB, "TournamentMatch">,
	tournamentTeamId: number | Expression<number>,
) {
	return eb.or([
		eb(opponentOneId, "=", tournamentTeamId),
		eb(opponentTwoId, "=", tournamentTeamId),
	]);
}

function isSideOfMatch(
	eb: ExpressionBuilder<DB, "GroupMatch">,
	groupId: Expression<number>,
) {
	return eb.or([
		eb("GroupMatch.alphaGroupId", "=", groupId),
		eb("GroupMatch.bravoGroupId", "=", groupId),
	]);
}

/** Tier of a result: its division's (see {@link isStartingDivisionTier}), else the tournament's. */
export const RESULT_TIER = sql<
	Tables["Tournament"]["tier"]
>`coalesce("TournamentDivisionTier"."tier", "Tournament"."tier")`;

/**
 * SQL counterpart of `Series.matchesEventName`: the event's name contains one of the `include` substrings and none of
 * the `exclude` ones (see `Series.eventNameFilter`), ignoring case.
 */
export function calendarEventNameMatchesSeries({
	include,
	exclude,
}: {
	include: string[];
	exclude: string[];
}) {
	return (eb: ExpressionBuilder<Tables, "CalendarEvent">) =>
		eb.and([
			eb.or(
				include.map((match) =>
					containsIgnoringCase(eb.ref("CalendarEvent.name"), match),
				),
			),
			...exclude.map((match) =>
				eb.not(containsIgnoringCase(eb.ref("CalendarEvent.name"), match)),
			),
		]);
}

/**
 * Whether the text contains the substring, ignoring case the way JS `toLowerCase` does (so "É" matches "é").
 * `%` and `_` are matched literally.
 */
export function containsIgnoringCase(
	text: Expression<string | null>,
	substring: string,
) {
	if (NON_ASCII_CASED_LETTER_REGEX.test(substring)) {
		return sql<SqlBool>`instr(${unicodeLower(text, substring)}, ${substring.toLowerCase()}) > 0`;
	}

	return sql<SqlBool>`${text} like ${`%${escapeLikeWildcards(substring)}%`} escape '\\'`;
}

/**
 * Whether the text equals the value, ignoring case the way JS `toLowerCase` does (so "É" matches "é").
 * Unless the value has non-ASCII cased letters, a `collate nocase` index on the column serves it.
 */
export function equalsIgnoringCase(
	text: Expression<string | null>,
	value: string,
) {
	if (NON_ASCII_CASED_LETTER_REGEX.test(value)) {
		return sql<SqlBool>`${unicodeLower(text, value)} = ${value.toLowerCase()}`;
	}

	return sql<SqlBool>`${text} = ${value} collate nocase`;
}

/**
 * Whether the text starts with the prefix, ignoring case the way JS `toLowerCase` does (so "É" matches "é").
 * `%` and `_` are matched literally. Unless the prefix has non-ASCII cased letters, a `collate nocase`
 * index on the column serves it.
 */
export function startsWithIgnoringCase(
	text: Expression<string | null>,
	prefix: string,
) {
	if (NON_ASCII_CASED_LETTER_REGEX.test(prefix)) {
		return sql<SqlBool>`instr(${unicodeLower(text, prefix)}, ${prefix.toLowerCase()}) = 1`;
	}

	return sql<SqlBool>`${text} like ${`${escapeLikeWildcards(prefix)}%`} escape '\\'`;
}

/** Subquery counting all of a tournament's non-placeholder teams, checked in or not (see {@link tournamentActiveTeamCount}). Correlates on `"Tournament"."id"`. */
export function tournamentRegisteredTeamCount(
	eb: ExpressionBuilder<Tables, "Tournament">,
) {
	return eb
		.selectFrom("TournamentTeam")
		.select((eb2) => eb2.fn.countAll<number>().as("count"))
		.whereRef("TournamentTeam.tournamentId", "=", "Tournament.id")
		.where("TournamentTeam.isPlaceholder", "=", 0);
}

/** Expression resolving to whether any of a tournament's brackets has been started. */
export function tournamentHasStarted(eb: ExpressionBuilder<DB, "Tournament">) {
	return eb.exists(
		eb
			.selectFrom("TournamentStage")
			.select("TournamentStage.id")
			.whereRef("TournamentStage.tournamentId", "=", "Tournament.id"),
	);
}

/**
 * Non-placeholder teams still relevant to a tournament: all registered teams until a bracket has
 * started, only checked in ones after. Mirrors the tournament page's own team resolution, keep in
 * sync. Correlates on `"Tournament"."id"`. Has no select; a team can have several check in rows,
 * so aggregate with `.distinct()`.
 */
function tournamentCheckedInTeams(eb: ExpressionBuilder<DB, "Tournament">) {
	return eb
		.selectFrom("TournamentTeam")
		.leftJoin(
			"TournamentTeamCheckIn",
			"TournamentTeamCheckIn.tournamentTeamId",
			"TournamentTeam.id",
		)
		.whereRef("TournamentTeam.tournamentId", "=", "Tournament.id")
		.where("TournamentTeam.isPlaceholder", "=", 0)
		.where((eb2) =>
			eb2.or([
				eb2("TournamentTeamCheckIn.checkedInAt", "is not", null),
				eb2.not(tournamentHasStarted(eb)),
			]),
		);
}

/** Subquery counting the teams of {@link tournamentCheckedInTeams}. Correlates on `"Tournament"."id"`. */
export function tournamentActiveTeamCount(
	eb: ExpressionBuilder<DB, "Tournament">,
) {
	return tournamentCheckedInTeams(eb).select(({ fn }) => [
		fn.count<number>("TournamentTeam.id").distinct().as("count"),
	]);
}

/**
 * Tournament participant count: rostered players of {@link tournamentCheckedInTeams} while ongoing,
 * players with a result once finalized. Correlates on `"Tournament"."id"`.
 */
export function tournamentMembersCount(
	eb: ExpressionBuilder<DB, "Tournament">,
) {
	return eb
		.case()
		.when("Tournament.isFinalized", "=", 1)
		.then(
			eb
				.selectFrom("TournamentResult")
				.whereRef("TournamentResult.tournamentId", "=", "Tournament.id")
				.select(({ fn }) => [
					fn.count<number>("TournamentResult.userId").distinct().as("count"),
				]),
		)
		.else(
			tournamentCheckedInTeams(eb)
				.innerJoin(
					"TournamentTeamMember",
					"TournamentTeamMember.tournamentTeamId",
					"TournamentTeam.id",
				)
				.select(({ fn }) => [
					fn
						.count<number>("TournamentTeamMember.userId")
						.distinct()
						.as("count"),
				]),
		)
		.end();
}

/**
 * Grouped subquery picking each user's (`by: "userId"`) or team's (`by: "identifier"`) latest
 * Skill row of a season: `latestId`, `ordinal`, `matchesCount` and the `by` column.
 * Use as `.selectFrom(latestSkillPerSeason(...).as("Latest"))`; extra `.where`s compose before aliasing.
 */
export function latestSkillPerSeason<By extends "userId" | "identifier">({
	season,
	by,
}: {
	season: number;
	by: By;
}) {
	// Relies on SQLite's bare column rule: with `max()` the other columns come from the max row.
	// A self-join against a `max(id)` subquery took ~12s when the planner misjudged a fresh
	// season's row count; this form is plan-stable: one grouped scan of the
	// `skill_season_{user_id,identifier}_leaderboard` covering index.
	return db
		.selectFrom("Skill")
		.select(({ fn }) => [
			fn.max("Skill.id").as("latestId"),
			"Skill.ordinal" as const,
			"Skill.matchesCount" as const,
			`Skill.${by}` as `Skill.${By}`,
		])
		.where("Skill.season", "=", season)
		.where(`Skill.${by}`, "is not", null)
		.groupBy(`Skill.${by}`);
}

/** User ids of the roster a `Skill.identifier` stands for, for the right side of an `in`. Can include deleted users. */
export function rosterUserIds(identifier: Expression<string | null>) {
	return sql<number>`(select "value" from json_each('[' || replace(${identifier}, '-', ',') || ']'))`;
}

/** Whether the user is in the roster a `Skill.identifier` stands for. No index serves this, so narrow the rows down by other means where possible. */
export function isInRoster(
	identifier: Expression<string | null>,
	userId: number,
) {
	// the driver binds numbers as floats, without the cast the id would read "1.0"
	return sql<SqlBool>`instr('-' || ${identifier} || '-', '-' || cast(${userId} as integer) || '-') > 0`;
}

/**
 * Predicate for the user's `Skill` rows representing a played set: a SendouQ match or a ranked
 * tournament they have a result in (excludes teams they dropped from before results).
 */
export function skillCountsAsSeasonSet(
	eb: ExpressionBuilder<DB, "Skill">,
	userId: number,
) {
	return eb.or([
		eb("Skill.groupMatchId", "is not", null),
		eb.exists(
			eb
				.selectFrom("TournamentResult")
				.select("TournamentResult.userId")
				.whereRef("TournamentResult.tournamentId", "=", "Skill.tournamentId")
				.where("TournamentResult.userId", "=", userId),
		),
	]);
}

/** Prefixes the file name (called `url` in the DB schema) with the root URL. */
export function concatUserSubmittedImagePrefix<T extends string | null>(
	expr: Expression<T>,
) {
	// null-propagating || so a correlated subquery expr is evaluated only once per row
	return sql<T extends null ? string | null : string>`(${sql.lit(
		`${USER_SUBMITTED_IMAGE_ROOT}/`,
	)} || ${expr})`;
}

/**
 * Full URL of the uploaded image with the id, `null` without one or while it waits for a moderator's
 * approval (unless `includeUnvalidated`).
 */
export function submittedImageUrl(
	imgId: Expression<number | null>,
	{ includeUnvalidated = false } = {},
) {
	return concatUserSubmittedImagePrefix(
		submittedImageFileName(imgId, { includeUnvalidated }),
	).$castTo<string | null>();
}

function submittedImageFileName(
	imgId: Expression<number | null>,
	{ includeUnvalidated }: { includeUnvalidated: boolean },
) {
	return db
		.selectFrom("UnvalidatedUserSubmittedImage as SubmittedImage")
		.select("SubmittedImage.url")
		.where("SubmittedImage.id", "=", imgId)
		.$if(!includeUnvalidated, (qb) =>
			qb.where("SubmittedImage.validatedAt", "is not", null),
		)
		.$asScalar();
}

/**
 * Handler for a query's `.catch()`: a foreign key failure (a row the query points to is gone) is rethrown as the given
 * error, others as is.
 */
export function rethrowForeignKeyFailureAs(
	ErrorClass: new (message: string, options?: ErrorOptions) => Error,
) {
	return (error: unknown): never => {
		if (errorIsSqliteForeignKeyConstraintFailure(error)) {
			throw new ErrorClass(error.message, { cause: error });
		}
		throw error;
	};
}

/** Content whose visibility is stored as `ContentVisibility` rows. */
export type VisibilityEntity = "ScrimPost" | "Lobby";

const VISIBILITY_ENTITY_COLUMN = {
	ScrimPost: "scrimPostId",
	Lobby: "lobbyId",
} as const satisfies Record<VisibilityEntity, string>;

/**
 * Whether the entity's visibility schedule lets the viewer see it at `now`: a `ContentVisibility` row that
 * has come into effect matches them as public, an association they are a member of, their plus tier or a
 * friendship with the creator. Logged out viewers (`viewerId` null) only see public content. Callers OR this
 * with their own bypasses (participants always see their own content). `"<entity>"."id"` must be in scope.
 */
export function visibleTo({
	entity,
	viewerId,
	now,
}: {
	entity: VisibilityEntity;
	viewerId: number | null;
	now: Temporal.Instant;
}) {
	const visibilityRows = visibilityRowsOf(entity, now);

	if (viewerId === null) {
		return sql<SqlBool>`exists (select 1 from ${visibilityRows} and "ContentVisibility"."isPublic" = 1)`;
	}

	// friendships are stored with the smaller user id first, so min/max hits the unique index
	return sql<SqlBool>`exists (
		select 1 from ${visibilityRows}
		and (
			"ContentVisibility"."isPublic" = 1
			or "ContentVisibility"."associationId" in (
				select "AssociationMember"."associationId" from "AssociationMember"
				where "AssociationMember"."userId" = ${viewerId}
			)
			or "ContentVisibility"."plusTier" >= (
				select "PlusTier"."tier" from "PlusTier" where "PlusTier"."userId" = ${viewerId}
			)
			or "ContentVisibility"."friendsOfUserId" = ${viewerId}
			or exists (
				select 1 from "Friendship"
				where "Friendship"."userOneId" = min("ContentVisibility"."friendsOfUserId", ${viewerId})
					and "Friendship"."userTwoId" = max("ContentVisibility"."friendsOfUserId", ${viewerId})
			)
		)
	)`;
}

/** Whether the entity is visible to everyone at `now`. Select it negated as `isPrivate` for cards. */
export function isPublicNow({
	entity,
	now,
}: {
	entity: VisibilityEntity;
	now: Temporal.Instant;
}) {
	return visibleTo({ entity, viewerId: null, now });
}

/** Whether the association is an audience at any step of the entity's visibility schedule, not only right now. */
export function mentionsAssociation({
	entity,
	associationId,
}: {
	entity: VisibilityEntity;
	associationId: number;
}) {
	return sql<SqlBool>`exists (
		select 1 from "ContentVisibility"
		where "ContentVisibility".${sql.ref(VISIBILITY_ENTITY_COLUMN[entity])} = ${sql.ref(`${entity}.id`)}
			and "ContentVisibility"."associationId" = ${associationId}
	)`;
}

/** `"ContentVisibility" where ...` of the entity's rows in effect at `now`, to be continued with `and`. */
function visibilityRowsOf(entity: VisibilityEntity, now: Temporal.Instant) {
	return sql`"ContentVisibility"
		where "ContentVisibility".${sql.ref(VISIBILITY_ENTITY_COLUMN[entity])} = ${sql.ref(`${entity}.id`)}
			and "ContentVisibility"."visibleFrom" <= ${now}`;
}

/** A JSON column: written as the value itself, never as `JSON.stringify` of it, the dialect does that. */
export type JSONColumnType<T extends object> = ColumnType<T, T, T>;

export type JSONColumnTypeNullable<T extends object> = ColumnType<
	T | null,
	T | null,
	T | null
>;

const TEN_STAR_CASE = sql<number>`case when "TenStarWeapon"."weaponSplId" is not null then 1 else 0 end`;

/** Match profile weapons (from UserWeaponPool) with TenStarWeapon join. Correlates on "User"."id". */
export function matchProfileWeapons(eb: ExpressionBuilder<DB, any>) {
	return jsonArrayFrom(
		eb
			.selectFrom("UserWeaponPool")
			.leftJoin("TenStarWeapon", (join) =>
				join
					.onRef("TenStarWeapon.userId", "=", "UserWeaponPool.userId")
					.onRef(
						"TenStarWeapon.weaponSplId",
						"=",
						"UserWeaponPool.weaponSplId",
					),
			)
			.select([
				"UserWeaponPool.weaponSplId",
				"UserWeaponPool.isFavorite",
				TEN_STAR_CASE.as("isTenStar"),
			])
			.whereRef("UserWeaponPool.userId", "=", "User.id")
			.orderBy("UserWeaponPool.sortOrder", "asc"),
	);
}

/**
 * Name shown inside tournaments: `User.tournamentName` falling back to `username`.
 * Prefer `commonUserSelect(eb, { inTournament: true })` when selecting the common user fields.
 */
export function tournamentUsername(alias = "User") {
	return sql<string>`coalesce(${sql.ref(`${alias}.tournamentName`)}, ${sql.ref(
		`${alias}.username`,
	)})`;
}

/** Whether the user avoids Splattercolor Screen: by the setting (`noScreenNew`) or, until it is dropped, the old one it replaces (`noScreen`). */
export function avoidsScreen(alias = "User") {
	return sql<DBBoolean>`(${sql.ref(`${alias}.noScreen`)} = 1 or ${sql.ref(
		`${alias}.noScreenNew`,
	)} = 1)`;
}

export function isLiveStreamOf(alias = "User") {
	return sql<boolean>`(("LiveStream"."platform" = 'TWITCH' and "LiveStream"."account" = ${sql.ref(
		`${alias}.twitch`,
	)}) or ("LiveStream"."platform" = 'YOUTUBE' and "LiveStream"."account" = ${sql.ref(
		`${alias}.youtubeId`,
	)}))`;
}

export function isCastLiveStreamOf(castAccounts: Expression<unknown>) {
	return sql<boolean>`exists (
		select 1 from json_each(${castAccounts}) as "castAccount"
		where json_extract("castAccount"."value", '$.platform') = "LiveStream"."platform"
			and json_extract("castAccount"."value", '$.account') = "LiveStream"."account"
	)`;
}

type SelectQueryBuilderExpression<O> = Parameters<
	typeof sqliteJsonArrayFrom<O>
>[0];

/**
 * Drop-in replacement for kysely's sqlite `jsonArrayFrom` that wraps JSON-valued selections
 * (per {@link jsonValuedSelection}) in `json(...)`. SQLite's JSON subtype doesn't survive a
 * subquery boundary, so without it nested documents would arrive as strings; the dialect parses
 * each result column exactly once. Always use this over the kysely one.
 */
export function jsonArrayFrom<O>(
	expr: SelectQueryBuilderExpression<O>,
): ReturnType<typeof sqliteJsonArrayFrom<O>> {
	return sql`(select coalesce(json_group_array(json_object(${sql.join(
		jsonObjectArgs(expr, "agg"),
	)})), '[]') from ${expr} as agg)` as ReturnType<
		typeof sqliteJsonArrayFrom<O>
	>;
}

/** Drop-in replacement for kysely's sqlite `jsonObjectFrom`, see {@link jsonArrayFrom}. */
export function jsonObjectFrom<O>(
	expr: SelectQueryBuilderExpression<O>,
): ReturnType<typeof sqliteJsonObjectFrom<O>> {
	return sql`(select json_object(${sql.join(
		jsonObjectArgs(expr, "obj"),
	)}) from ${expr} as obj)` as ReturnType<typeof sqliteJsonObjectFrom<O>>;
}

/** Drop-in replacement for kysely's sqlite `jsonBuildObject`, see {@link jsonArrayFrom}. */
export function jsonBuildObject<O extends Record<string, Expression<unknown>>>(
	obj: O,
): ReturnType<typeof sqliteJsonBuildObject<O>> {
	return sql`json_object(${sql.join(
		Object.keys(obj).flatMap((key) => [
			sql.lit(key),
			jsonValuedNode(obj[key].toOperationNode())
				? sql`json(${obj[key]})`
				: obj[key],
		]),
	)})` as ReturnType<typeof sqliteJsonBuildObject<O>>;
}

/**
 * Re-tags an expression with `json()` so it stays nested inside {@link jsonBuildObject}/{@link jsonArrayFrom}.
 * Only needed when the helpers can't recognize it as JSON, e.g. a raw `IIF(...)` over a JSON column.
 */
function asJson<T>(expr: Expression<T>): RawBuilder<T> {
	return sql<T>`json(${expr})`;
}

/**
 * Marks an expression over a time as one itself, for SQL the dialect can't follow (it throws for those). Only
 * for a whole value: a field of a nested object is marked inside the object.
 *
 * @example
 * asTimestamp(sql<Temporal.Instant>`coalesce("A"."startsAt", "B"."startsAt")`).as("startsAt")
 */
export function asTimestamp<T extends Temporal.Instant | null>(
	expr: Expression<T>,
): RawBuilder<T> {
	return sql<T>`${expr}${sql.raw(TIMESTAMP_MARKER)}`;
}

/**
 * Marks an expression over a time as not being one itself, e.g. a length of time or a `date()`. See {@link asTimestamp}.
 */
export function notTimestamp<T>(expr: Expression<T>): RawBuilder<T> {
	return sql<T>`${expr}${sql.raw(NOT_TIMESTAMP_MARKER)}`;
}

function jsonObjectArgs(
	expr: SelectQueryBuilderExpression<unknown>,
	table: string,
) {
	const args: Expression<unknown>[] = [];

	for (const { selection } of expr.toOperationNode().selections ?? []) {
		const name = selectionOutputName(selection);
		if (!name) {
			throw new Error(
				"jsonArrayFrom and jsonObjectFrom can only handle explicit selections. selectAll() is not allowed in the subquery.",
			);
		}

		const ref = sql.ref(`${table}.${name}`);

		args.push(
			sql.lit(name),
			jsonValuedSelection(selection) ? sql`json(${ref})` : ref,
		);
	}

	return args;
}

/**
 * `unicode_lower(text)`, null for all-ASCII text when the lowered value has other characters: such text
 * can't match it, and the check is much cheaper than the JS function call.
 */
function unicodeLower(text: Expression<string | null>, value: string) {
	if (!NON_ASCII_REGEX.test(value.toLowerCase())) {
		return sql<string | null>`unicode_lower(${text})`;
	}

	return sql<
		string | null
	>`case when length(cast(${text} as blob)) > length(${text}) then unicode_lower(${text}) end`;
}

function escapeLikeWildcards(value: string) {
	return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}
