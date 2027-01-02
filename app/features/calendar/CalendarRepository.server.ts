/**
 * Events of the calendar (`CalendarEvent`): one row per event, a calendar event or the event of a tournament
 * (`tournamentId` set, the tournament's own tables written alongside it). Each has a start time per day
 * (`CalendarEventDate`), and optionally badge prizes (`CalendarEventBadge`), a map pool (`MapPoolMap`), a venue for
 * a LAN (`CalendarEventVenue`) and, for a calendar event, results its author reports
 * (`CalendarEventResultTeam` with its `CalendarEventResultPlayer`s). Draft and test tournaments are `hidden`,
 * left off every listing.
 */

import { sub } from "date-fns";
import type {
	Expression,
	ExpressionBuilder,
	Kysely,
	NotNull,
	Transaction,
} from "kysely";
import { sql } from "kysely";
import * as R from "remeda";
import { db } from "~/db/sql";
import type { DB, Tables } from "~/db/tables";
import type {
	TeamPickSettings,
	TournamentHelpdeskSettings,
	TournamentSettings,
} from "~/db/tables-json";
import {
	CALENDAR_EVENT,
	EXCLUDED_TAGS,
} from "~/features/calendar/calendar-constants";
import * as CalendarEvent from "~/features/calendar/core/CalendarEvent";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import * as TeamPick from "~/features/tournament/core/TeamPick";
import { tournamentLandingPage } from "~/features/tournament/tournament-urls";
import * as Progression from "~/features/tournament-bracket/core/Progression";
import * as Series from "~/features/tournament-organization/core/Series";
import { getTentativeTier } from "~/features/tournament-organization/core/tentativeTiers.server";
import * as TournamentOrganizationRepository from "~/features/tournament-organization/TournamentOrganizationRepository.server";
import { rankedModesShort } from "~/modules/in-game-lists/modes";
import {
	databaseTimestampNow,
	databaseTimestampToDate,
	databaseTimestampToJavascriptTimestamp,
	dateToDatabaseTimestamp,
} from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import {
	commonUserSelect,
	jsonArrayFrom,
	jsonObjectFrom,
	submittedImageUrl,
	tournamentActiveTeamCount,
	tournamentLogoWithDefault,
	tournamentMembersCount,
	tournamentStatus,
} from "~/utils/kysely.server";
import { toDBBoolean } from "~/utils/sql";
import { calendarEventPage } from "~/utils/urls";
import {
	modesIncluded,
	normalizedTeamCount,
	tournamentIsRanked,
} from "../tournament/tournament-utils";
import type {
	CalendarEventTag,
	CalendarEvent as CalendarEventType,
} from "./calendar-types";

const RECENT_TOURNAMENTS_SHOWN = 10;
/** How long a LAN stays on the LAN map after its last day (or a tournament's last bracket) started. */
const LAN_MAP_EVENT_SHOWN_FOR = { days: 1 };
/** Longer for a tournament, as its later days' brackets don't need a start time: until finalized, up to this. */
const LAN_MAP_TOURNAMENT_SHOWN_FOR = { days: 2 };

const VENUE_COLUMNS = [
	"CalendarEventVenue.name",
	"CalendarEventVenue.address",
	"CalendarEventVenue.city",
	"CalendarEventVenue.countryCode",
	"CalendarEventVenue.latitude",
	"CalendarEventVenue.longitude",
	"CalendarEventVenue.timezone",
] as const;

const withMapPool = (eb: ExpressionBuilder<DB, "CalendarEvent">) => {
	return jsonArrayFrom(
		eb
			.selectFrom("MapPoolMap")
			.select(["MapPoolMap.stageId", "MapPoolMap.mode"])
			.whereRef("MapPoolMap.calendarEventId", "=", "CalendarEvent.id"),
	).as("mapPool");
};

export const withBadgePrizes = (eb: ExpressionBuilder<DB, "CalendarEvent">) => {
	return jsonArrayFrom(
		eb
			.selectFrom("CalendarEventBadge")
			.innerJoin("Badge", "CalendarEventBadge.badgeId", "Badge.id")
			.select(["Badge.id", "Badge.code", "Badge.hue", "Badge.displayName"])
			.whereRef("CalendarEventBadge.eventId", "=", "CalendarEvent.id")
			.orderBy("Badge.id", "asc"),
	);
};

const withTrophy = (eb: ExpressionBuilder<DB, "CalendarEvent">) => {
	return jsonObjectFrom(
		eb
			.selectFrom("Trophy")
			.select(["Trophy.id", "Trophy.name", "Trophy.model"])
			.whereRef("Trophy.id", "=", "CalendarEvent.trophyId"),
	).as("trophy");
};

/** The event's venue as a JSON object, `null` for an online event. */
export const withVenue = (eb: ExpressionBuilder<DB, "CalendarEvent">) => {
	return jsonObjectFrom(
		eb
			.selectFrom("CalendarEventVenue")
			.select(VENUE_COLUMNS)
			.whereRef("CalendarEventVenue.eventId", "=", "CalendarEvent.id"),
	).as("venue");
};

function tournamentOrganization(organizationId: Expression<number | null>) {
	return jsonObjectFrom(
		db
			.selectFrom("TournamentOrganization")
			.select((eb) => [
				"TournamentOrganization.id",
				"TournamentOrganization.name",
				"TournamentOrganization.slug",
				"TournamentOrganization.isEstablished",
				submittedImageUrl(eb.ref("TournamentOrganization.avatarImgId")).as(
					"logoUrl",
				),
			])
			.whereRef("TournamentOrganization.id", "=", organizationId),
	);
}

interface FindAllBetweenTwoTimestampsArgs {
	startTime: Date;
	endTime: Date;
}

/**
 * The calendar's events with a day starting between the two times, grouped by start time (rounded to the closest
 * half hour) and biggest first within a time. A multi-day event is listed once per day in range. Tags include the
 * virtual ones (LEAGUE, a tournament's team size), `isRanked` is `null` for an event not hosted on sendou.ink.
 */
export async function findAllBetweenTwoTimestamps(
	args: FindAllBetweenTwoTimestampsArgs,
) {
	const rows = await findAllBetweenTwoTimestampsQuery(args);
	return findAllBetweenTwoTimestampsMapped(rows);
}

/** The name and slug of the event's organization as a JSON object, `null` without one. */
export const withOrganization = (eb: ExpressionBuilder<DB, "CalendarEvent">) =>
	jsonObjectFrom(
		eb
			.selectFrom("TournamentOrganization")
			.select(["TournamentOrganization.name", "TournamentOrganization.slug"])
			.whereRef(
				"TournamentOrganization.id",
				"=",
				"CalendarEvent.organizationId",
			),
	);

function findAllBetweenTwoTimestampsQuery({
	startTime,
	endTime,
}: FindAllBetweenTwoTimestampsArgs) {
	return db
		.selectFrom("CalendarEvent")
		.innerJoin(
			"CalendarEventDate",
			"CalendarEvent.id",
			"CalendarEventDate.eventId",
		)
		.leftJoin("Tournament", "CalendarEvent.tournamentId", "Tournament.id")
		.leftJoin(
			"CalendarEventVenue",
			"CalendarEventVenue.eventId",
			"CalendarEvent.id",
		)
		.select((eb) => [
			"CalendarEvent.id as eventId",
			"CalendarEvent.authorId",
			"CalendarEventVenue.city as venueCity",
			"CalendarEventVenue.countryCode as venueCountryCode",
			"CalendarEvent.organizationId",
			"Tournament.id as tournamentId",
			"Tournament.settings as tournamentSettings",
			"Tournament.mapPickingStyle",
			"Tournament.tier",
			"CalendarEvent.name",
			"CalendarEvent.tags",
			"CalendarEventDate.startsAt",
			// grouped to the closest :00 or :30 so a :59 start can't game its way to the top
			sql<number>`(("CalendarEventDate"."startsAt" + 900) / 1800) * 1800`.as(
				"normalizedStartsAt",
			),
			withOrganization(eb).as("organization"),
			tournamentActiveTeamCount(eb).as("teamsCount"),
			tournamentMembersCount(eb).as("membersCount"),
			tournamentLogoWithDefault(eb).as("logoUrl"),
			jsonArrayFrom(
				eb
					.selectFrom("MapPoolMap")
					.select(["MapPoolMap.mode"])
					.whereRef("MapPoolMap.calendarEventId", "=", "CalendarEvent.id"),
			).as("toSetMapPool"),
			withBadgePrizes(eb).as("badges"),
			"CalendarEvent.trophyId",
			tournamentStatus(eb).as("tournamentStatus"),
		])
		.where("CalendarEvent.hidden", "=", 0)
		.where(
			"CalendarEventDate.startsAt",
			">=",
			dateToDatabaseTimestamp(startTime),
		)
		.where("CalendarEventDate.startsAt", "<=", dateToDatabaseTimestamp(endTime))
		.$narrowType<{ teamsCount: NotNull; membersCount: NotNull }>()
		.execute();
}

// virtual tags: leagues and team sizes of tournaments are told apart by their settings, not by anything the organizer picks
function calendarEventTags({
	tags,
	tournamentSettings,
}: Pick<
	Awaited<ReturnType<typeof findAllBetweenTwoTimestampsQuery>>[number],
	"tags" | "tournamentSettings"
>): Array<CalendarEventTag> {
	const versusTag = tournamentSettings
		? CalendarEvent.versusTag(tournamentSettings.minMembersPerTeam ?? 4)
		: null;
	const withVersusTag = versusTag
		? [...(tags ?? []), versusTag].toSorted(
				(a, b) =>
					CALENDAR_EVENT.TAGS.indexOf(a) - CALENDAR_EVENT.TAGS.indexOf(b),
			)
		: (tags ?? []);

	return tournamentSettings?.isLeague
		? ["LEAGUE", ...withVersusTag]
		: withVersusTag;
}

function findAllBetweenTwoTimestampsMapped(
	rows: Awaited<ReturnType<typeof findAllBetweenTwoTimestampsQuery>>,
): Array<{
	at: number;
	events: Array<CalendarEventType>;
}> {
	const mapped: Array<CalendarEventType & { startsAt: number }> = rows.map(
		(row) => {
			const tags = calendarEventTags(row);

			const isPastEvent =
				databaseTimestampToDate(row.startsAt) < sub(new Date(), { days: 1 });
			const tentativeTier =
				row.tier === null &&
				row.organizationId !== null &&
				row.tournamentId !== null &&
				!isPastEvent
					? getTentativeTier(row.organizationId, row.name)
					: null;

			return {
				at: databaseTimestampToJavascriptTimestamp(row.startsAt),
				type: "calendar",
				id: row.eventId,
				tournamentId: row.tournamentId,
				url: row.tournamentId
					? tournamentLandingPage({
							tournamentId: row.tournamentId,
							status: row.tournamentStatus,
						})
					: calendarEventPage(row.eventId),
				name: row.name,
				organization: row.organization,
				authorId: row.authorId,
				tags: tags.filter((tag) => !EXCLUDED_TAGS.includes(tag)),
				teamsCount: row.teamsCount,
				membersCount: row.membersCount,
				minMembersPerTeam: row.tournamentSettings?.minMembersPerTeam ?? 4,
				normalizedTeamCount: normalizedTeamCount({
					teamsCount: row.teamsCount,
					minMembersPerTeam: row.tournamentSettings?.minMembersPerTeam ?? 4,
				}),
				modes: tags.includes("CARDS")
					? ["TB"]
					: tags.includes("SR")
						? ["SR"]
						: row.mapPickingStyle
							? modesIncluded(
									row.tournamentSettings?.teamPick,
									row.toSetMapPool,
								)
							: null,
				badges: row.badges,
				trophyId: row.trophyId,
				venue: row.venueCountryCode
					? {
							city: row.venueCity,
							countryCode: row.venueCountryCode,
						}
					: null,
				logoUrl: row.logoUrl,
				startsAt: row.normalizedStartsAt,
				isRanked: row.tournamentSettings
					? tournamentIsRanked({
							isSetAsRanked: row.tournamentSettings.isRanked,
							startsAt: databaseTimestampToDate(row.startsAt),
							minMembersPerTeam: row.tournamentSettings.minMembersPerTeam ?? 4,
							isTest: row.tournamentSettings.isTest ?? false,
						})
					: null,
				tier: row.tier ?? null,
				tentativeTier,
			};
		},
	);

	const grouped = R.groupBy(mapped, (row) => row.startsAt);
	return Object.keys(grouped)
		.map((dbTimestamp) => ({
			at: databaseTimestampToDate(Number(dbTimestamp)).getTime(),
			events: grouped[Number(dbTimestamp)].sort(
				CalendarEvent.compareByTeamCount,
			),
		}))
		.sort((a, b) => a.at - b.at);
}

/**
 * Every listed (not draft or test, see `hidden`) event with a venue that is upcoming or still running, the LANs of the
 * LAN map. A plain event is running until a day after its last day started. A tournament until it's finalized, at most
 * two days after its last start (its day or a later bracket's start time), so a multi-day LAN stays on its later days.
 * One row per event. Soonest first, `startsAt` is the event's first day.
 */
export async function findAllUpcomingWithVenue() {
	const rows = await db
		.selectFrom("CalendarEvent")
		.innerJoin(
			"CalendarEventVenue",
			"CalendarEventVenue.eventId",
			"CalendarEvent.id",
		)
		.innerJoin(
			"CalendarEventDate",
			"CalendarEventDate.eventId",
			"CalendarEvent.id",
		)
		.leftJoin("Tournament", "Tournament.id", "CalendarEvent.tournamentId")
		.select((eb) => [
			"CalendarEvent.id",
			"CalendarEvent.name",
			"CalendarEvent.tournamentId",
			eb.fn.min("CalendarEventDate.startsAt").as("startsAt"),
			tournamentLogoWithDefault(eb).as("logoUrl"),
			"CalendarEventVenue.name as venueName",
			"CalendarEventVenue.city",
			"CalendarEventVenue.countryCode",
			"CalendarEventVenue.latitude",
			"CalendarEventVenue.longitude",
			"CalendarEventVenue.timezone",
			tournamentStatus(eb).as("tournamentStatus"),
		])
		.where("CalendarEvent.hidden", "=", 0)
		.where((eb) =>
			eb.or([
				eb("Tournament.id", "is", null),
				eb("Tournament.isFinalized", "=", 0),
			]),
		)
		.groupBy("CalendarEvent.id")
		.having((eb) =>
			eb.or([
				eb.and([
					eb("Tournament.id", "is", null),
					eb(
						eb.fn.max("CalendarEventDate.startsAt"),
						">=",
						dateToDatabaseTimestamp(sub(new Date(), LAN_MAP_EVENT_SHOWN_FOR)),
					),
				]),
				eb.and([
					eb("Tournament.id", "is not", null),
					eb(
						sql<number>`max(${eb.fn.max("CalendarEventDate.startsAt")}, coalesce(${latestBracketStartTime()}, 0))`,
						">=",
						dateToDatabaseTimestamp(
							sub(new Date(), LAN_MAP_TOURNAMENT_SHOWN_FOR),
						),
					),
				]),
			]),
		)
		.orderBy("startsAt", "asc")
		.execute();

	return rows.map((row) => ({
		id: row.id,
		name: row.name,
		url: row.tournamentId
			? tournamentLandingPage({
					tournamentId: row.tournamentId,
					status: row.tournamentStatus,
				})
			: calendarEventPage(row.id),
		logoUrl: row.logoUrl,
		startsAt: row.startsAt,
		venue: {
			name: row.venueName,
			city: row.city,
			countryCode: row.countryCode,
			latitude: row.latitude,
			longitude: row.longitude,
			timezone: row.timezone,
		},
	}));
}

/**
 * The event with its start times (soonest first), venue and organization, `null` if there is none. Its
 * `permissions`: the author can always edit it, delete it only before it starts and report its winners only once
 * every day has started. A tournament's event is checked against the tournament's permissions instead.
 * `logoUrl` is `null` without a logo of its own, one awaiting approval included only with `includeUnvalidatedLogo`.
 */
export async function findById(
	id: number,
	{
		includeMapPool = false,
		includeBadgePrizes = false,
		includeTrophy = false,
		includeUnvalidatedLogo = false,
	}: {
		includeMapPool?: boolean;
		includeBadgePrizes?: boolean;
		includeTrophy?: boolean;
		includeUnvalidatedLogo?: boolean;
	} = {},
) {
	const [firstRow, ...rest] = await db
		.selectFrom("CalendarEvent")
		.$if(includeMapPool, (qb) => qb.select(withMapPool))
		.$if(includeBadgePrizes, (qb) =>
			qb.select((eb) => withBadgePrizes(eb).as("badgePrizes")),
		)
		.$if(includeTrophy, (qb) => qb.select(withTrophy))
		.innerJoin(
			"CalendarEventDate",
			"CalendarEvent.id",
			"CalendarEventDate.eventId",
		)
		.innerJoin("User", "CalendarEvent.authorId", "User.id")
		.leftJoin("Tournament", "CalendarEvent.tournamentId", "Tournament.id")
		.select((eb) => [
			"CalendarEvent.name",
			"CalendarEvent.description",
			"CalendarEvent.discordInviteCode",
			"CalendarEvent.discordUrl",
			"CalendarEvent.bracketUrl",
			"CalendarEvent.tags",
			"CalendarEvent.tournamentId",
			tournamentStatus(eb).as("tournamentStatus"),
			"CalendarEvent.participantCount",
			"CalendarEvent.avatarImgId",
			submittedImageUrl(eb.ref("CalendarEvent.avatarImgId"), {
				includeUnvalidated: includeUnvalidatedLogo,
			}).as("logoUrl"),
			"Tournament.mapPickingStyle",
			"CalendarEventDate.startsAt",
			"CalendarEventDate.eventId",
			...commonUserSelect(eb, { idAs: "authorId" }),
			withVenue(eb),
			tournamentOrganization(eb.ref("CalendarEvent.organizationId")).as(
				"organization",
			),
		])
		.where("CalendarEvent.id", "=", id)
		.orderBy("CalendarEventDate.startsAt", "asc")
		.execute();

	if (!firstRow) return null;

	const startTimes = [firstRow, ...rest].map((row) => row.startsAt);
	const now = new Date();

	return {
		...firstRow,
		tags: firstRow.tags ?? [],
		startTimes,
		startsAt: undefined,
		permissions: {
			EDIT: [firstRow.authorId],
			DELETE:
				databaseTimestampToDate(startTimes[0]) > now ? [firstRow.authorId] : [],
			REPORT_WINNERS: startTimes.every(
				(startTime) => databaseTimestampToDate(startTime) < now,
			)
				? [firstRow.authorId]
				: [],
		},
	};
}

/** Logo image ids of the given event and of the given tournament's event: what the new event form may keep when editing or copying. */
export async function findAvatarImgIds({
	eventId,
	tournamentId,
}: {
	eventId?: number;
	tournamentId?: number;
}) {
	if (!eventId && !tournamentId) return [];

	const rows = await db
		.selectFrom("CalendarEvent")
		.select("CalendarEvent.avatarImgId")
		.where((eb) =>
			eb.or([
				...(eventId ? [eb("CalendarEvent.id", "=", eventId)] : []),
				...(tournamentId
					? [eb("CalendarEvent.tournamentId", "=", tournamentId)]
					: []),
			]),
		)
		.where("CalendarEvent.avatarImgId", "is not", null)
		.execute();

	return rows.flatMap((row) => (row.avatarImgId ? [row.avatarImgId] : []));
}

/**
 * Past year's tournaments the user organized (author, organization ADMIN/ORGANIZER or staff
 * ORGANIZER), newest first. Latest event per series only, the next newest filling spare spots.
 */
export async function findRecentTournamentsByOrganizerUserId(userId: number) {
	const tournaments = await db
		.selectFrom("CalendarEvent")
		.innerJoin("Tournament", "Tournament.id", "CalendarEvent.tournamentId")
		.innerJoin(
			"CalendarEventDate",
			"CalendarEvent.id",
			"CalendarEventDate.eventId",
		)
		.select(({ fn }) => [
			"CalendarEvent.id",
			"CalendarEvent.name",
			"CalendarEvent.organizationId",
			fn.min("CalendarEventDate.startsAt").as("startsAt"),
		])
		.where((eb) =>
			eb.or([
				eb("CalendarEvent.authorId", "=", userId),
				eb.exists(
					eb
						.selectFrom("TournamentOrganizationMember")
						.select("TournamentOrganizationMember.userId")
						.whereRef(
							"TournamentOrganizationMember.organizationId",
							"=",
							"CalendarEvent.organizationId",
						)
						.where("TournamentOrganizationMember.userId", "=", userId)
						.where("TournamentOrganizationMember.role", "in", [
							"ADMIN",
							"ORGANIZER",
						]),
				),
				eb.exists(
					eb
						.selectFrom("TournamentStaff")
						.select("TournamentStaff.userId")
						.whereRef(
							"TournamentStaff.tournamentId",
							"=",
							"CalendarEvent.tournamentId",
						)
						.where("TournamentStaff.userId", "=", userId)
						.where("TournamentStaff.role", "=", "ORGANIZER"),
				),
			]),
		)
		.where(
			"CalendarEventDate.startsAt",
			">=",
			dateToDatabaseTimestamp(sub(new Date(), { years: 1 })),
		)
		.groupBy("CalendarEvent.id")
		.orderBy("startsAt", "desc")
		.execute();

	const series =
		await TournamentOrganizationRepository.findAllSeriesByOrganizationIds(
			R.unique(
				tournaments
					.map((tournament) => tournament.organizationId)
					.filter((organizationId) => organizationId !== null),
			),
		);

	const latestOfEachSeries = R.uniqueBy(tournaments, (tournament) => {
		const tournamentSeries = Series.findByEventName({
			series: series.filter(
				(oneSeries) => oneSeries.organizationId === tournament.organizationId,
			),
			eventName: tournament.name,
		});

		return tournamentSeries
			? `series-${tournamentSeries.id}`
			: `event-${tournament.id}`;
	});

	return R.sortBy(
		R.take(
			R.unique([...latestOfEachSeries, ...tournaments]),
			RECENT_TOURNAMENTS_SHOWN,
		),
		[(tournament) => tournament.startsAt, "desc"],
	);
}

/** The reported results of a calendar event, best placement first, each team with its players. */
export async function findResultsByEventId(eventId: number) {
	return db
		.selectFrom("CalendarEventResultTeam")
		.select(({ eb }) => [
			"CalendarEventResultTeam.id",
			"CalendarEventResultTeam.name as teamName",
			"CalendarEventResultTeam.placement",
			jsonArrayFrom(
				eb
					.selectFrom("CalendarEventResultPlayer")
					.leftJoin("User", "User.id", "CalendarEventResultPlayer.userId")
					.select((playerEb) => [
						...commonUserSelect(playerEb),
						"CalendarEventResultPlayer.name",
					])
					.whereRef(
						"CalendarEventResultPlayer.teamId",
						"=",
						"CalendarEventResultTeam.id",
					),
			).as("players"),
		])
		.where("CalendarEventResultTeam.eventId", "=", eventId)
		.orderBy("CalendarEventResultTeam.placement", "asc")
		.execute();
}

/** Podium players of the events, one row each; players reported as plain text have a `null` id. */
export async function findTopThreeResultsByEventIds(eventIds: number[]) {
	return db
		.selectFrom("CalendarEventResultTeam")
		.innerJoin(
			"CalendarEventResultPlayer",
			"CalendarEventResultPlayer.teamId",
			"CalendarEventResultTeam.id",
		)
		.leftJoin("User", "User.id", "CalendarEventResultPlayer.userId")
		.select((eb) => [
			"CalendarEventResultTeam.id as teamId",
			"CalendarEventResultTeam.placement",
			...commonUserSelect(eb),
		])
		.where("CalendarEventResultTeam.eventId", "in", eventIds)
		.where("CalendarEventResultTeam.placement", "<=", 3)
		.execute();
}

type CreateArgs = Pick<
	Tables["CalendarEvent"],
	| "name"
	| "authorId"
	| "tags"
	| "description"
	| "discordInviteCode"
	| "bracketUrl"
	| "organizationId"
> & {
	startTimes: Array<Tables["CalendarEventDate"]["startsAt"]>;
	badges: Array<Tables["CalendarEventBadge"]["badgeId"]>;
	trophyId?: Tables["CalendarEvent"]["trophyId"];
	/** Where the event is held in person, `null` for an online event. */
	venue?: CalendarEventVenueArgs | null;
	/** The organizer's map pool: the maps of a "TO" tournament or the custom pool of a team picked one. */
	mapPoolMaps?: Array<Pick<Tables["MapPoolMap"], "mode" | "stageId">>;
	isFullTournament: boolean;
	mapPickingStyle: Tables["Tournament"]["mapPickingStyle"];
	/** Defaults to every ranked mode from the SendouQ pool for an "AUTO" tournament. */
	teamPick?: TeamPickSettings;
	bracketProgression: TournamentSettings["bracketProgression"] | null;
	minMembersPerTeam?: number;
	maxMembersPerTeam?: number;
	requireInGameNames?: boolean;
	isRanked?: boolean;
	isTest?: boolean;
	isLeague?: boolean;
	isDraft?: boolean;
	isInvitational?: boolean;
	enableSubs?: boolean;
	autonomousSubs?: boolean;
	helpdesk?: TournamentHelpdeskSettings;
	regClosesAt?: number;
	rules: string | null;
	tournamentToCopyId?: number | null;
	avatarImgId?: number;
};
/**
 * Adds an event, with a tournament when `isFullTournament`, copying the staff of `tournamentToCopyId` (bar the
 * author). A test or draft tournament is hidden from the listings. Returns the new ids, `tournamentId` `null` for
 * a calendar event.
 */
export async function insert(args: CreateArgs) {
	const copiedStaff = args.tournamentToCopyId
		? await db
				.selectFrom("TournamentStaff")
				.select(["role", "userId"])
				.where("tournamentId", "=", args.tournamentToCopyId)
				.where("TournamentStaff.userId", "!=", args.authorId)
				.execute()
		: [];

	return db.transaction().execute(async (trx) => {
		let tournamentId: number | null = null;
		if (args.isFullTournament) {
			const settings = buildTournamentSettings(args, { isTest: args.isTest });

			tournamentId = (
				await trx
					.insertInto("Tournament")
					.values({
						mapPickingStyle: args.mapPickingStyle,
						settings: JSON.stringify(settings),
						rules: args.rules,
					})
					.returning("id")
					.executeTakeFirstOrThrow()
			).id;

			await trx
				.insertInto("TournamentStaff")
				.values(
					copiedStaff.map((staff) => ({
						...staff,
						tournamentId: tournamentId!,
						createdAt: databaseTimestampNow(),
					})),
				)
				.execute();
		}

		const { id: eventId } = await trx
			.insertInto("CalendarEvent")
			.values({
				name: args.name,
				authorId: args.authorId,
				tags: args.tags ? JSON.stringify(args.tags) : null,
				description: args.description,
				discordInviteCode: args.discordInviteCode,
				bracketUrl: args.bracketUrl,
				avatarImgId: args.avatarImgId ?? null,
				organizationId: args.organizationId,
				hidden: toDBBoolean(Boolean(args.isTest || args.isDraft)),
				tournamentId,
				trophyId: args.trophyId ?? null,
				createdAt: databaseTimestampNow(),
			})
			.returning("id")
			.executeTakeFirstOrThrow();

		await insertDates({ eventId, startTimes: args.startTimes }, trx);
		await insertBadges({ eventId, badges: args.badges }, trx);
		await upsertVenue({ eventId, venue: args.venue ?? null }, trx);

		await upsertMapPool({ eventId, mapPoolMaps: args.mapPoolMaps ?? [] }, trx);

		return { eventId, tournamentId };
	});
}

type UpdateArgs = Omit<CreateArgs, "isFullTournament"> & {
	eventId: number;
};
/**
 * Replaces the event's details, dates, badge prizes and map pool, and its tournament's settings if it has one. The
 * venue is left as is when `venue` is left out.
 */
export async function update(args: UpdateArgs) {
	return db.transaction().execute(async (trx) => {
		const { tournamentId } = await trx
			.updateTable("CalendarEvent")
			.set({
				name: args.name,
				tags: args.tags ? JSON.stringify(args.tags) : null,
				description: args.description,
				discordInviteCode: args.discordInviteCode,
				bracketUrl: args.bracketUrl,
				avatarImgId: args.avatarImgId ?? null,
				organizationId: args.organizationId,
				trophyId: args.trophyId ?? null,
			})
			.where("id", "=", args.eventId)
			.returning("tournamentId")
			.executeTakeFirstOrThrow();

		if (tournamentId) {
			const { isTest } = await updateTournamentTables(args, trx, tournamentId);

			const hidden = toDBBoolean(Boolean(isTest || args.isDraft));
			await trx
				.updateTable("CalendarEvent")
				.set({ hidden })
				.where("id", "=", args.eventId)
				.execute();
		}

		await trx
			.deleteFrom("CalendarEventDate")
			.where("eventId", "=", args.eventId)
			.execute();
		await insertDates(
			{ eventId: args.eventId, startTimes: args.startTimes },
			trx,
		);

		await trx
			.deleteFrom("CalendarEventBadge")
			.where("eventId", "=", args.eventId)
			.execute();
		await insertBadges({ eventId: args.eventId, badges: args.badges }, trx);
		if (args.venue !== undefined) {
			await upsertVenue({ eventId: args.eventId, venue: args.venue }, trx);
		}

		await upsertMapPool(
			{ eventId: args.eventId, mapPoolMaps: args.mapPoolMaps ?? [] },
			trx,
		);
	});
}

async function updateTournamentTables(
	args: UpdateArgs,
	trx: Transaction<DB>,
	tournamentId: number,
) {
	const { settings: existingSettings, mapPickingStyle: existingStyle } =
		await trx
			.selectFrom("Tournament")
			.select(["settings", "mapPickingStyle"])
			.where("id", "=", tournamentId)
			.executeTakeFirstOrThrow();

	const builtSettings = buildTournamentSettings(args, {
		// not editable after creation
		isTest: existingSettings.isTest,
		// set on the admin stations page
		autoAssignStations: existingSettings.autoAssignStations,
	});
	const settings: Tables["Tournament"]["settings"] = {
		...builtSettings,
		// set on the admin brackets page
		bracketOrder: Progression.bracketOrderAfterProgressionChange({
			bracketOrder: existingSettings.bracketOrder,
			oldProgression: existingSettings.bracketProgression,
			newProgression: builtSettings.bracketProgression,
		}),
	};

	const changedFormat = Progression.changedBracketProgressionFormat(
		existingSettings.bracketProgression,
		settings.bracketProgression,
	);
	const changedMapPickingStyle =
		existingStyle !== args.mapPickingStyle ||
		!R.isDeepEqual(
			existingSettings.teamPick ?? null,
			settings.teamPick ?? null,
		);

	await trx
		.updateTable("Tournament")
		.set({
			mapPickingStyle: args.mapPickingStyle,
			settings: JSON.stringify(settings),
			rules: args.rules,
			preparedMaps: changedFormat || changedMapPickingStyle ? null : undefined,
		})
		.where("id", "=", tournamentId)
		.execute();

	const existingMapPool = await trx
		.selectFrom("MapPoolMap")
		.select(["mode", "stageId"])
		.where("calendarEventId", "=", args.eventId)
		.execute();
	const changedMapPool =
		MapPool.serialize(existingMapPool) !==
		MapPool.serialize(args.mapPoolMaps ?? []);

	// the teams' picks were made against the old settings, so they pick again
	if (changedMapPickingStyle || changedMapPool) {
		await resetTeamMapPicks({ tournamentId, args }, trx);
	}

	if (
		changedFormat ||
		Progression.changedStartingBrackets(
			existingSettings.bracketProgression,
			settings.bracketProgression,
		)
	) {
		await trx
			.updateTable("TournamentTeam")
			.set({ startingBracketIdx: null })
			.where("tournamentId", "=", tournamentId)
			.execute();
	}

	return { isTest: existingSettings.isTest };
}

/**
 * Deletes every team's map picks. Teams that had picked are also checked out when picks are still
 * a check-in requirement, as otherwise they would enter the bracket without a pool.
 */
async function resetTeamMapPicks(
	{
		tournamentId,
		args,
	}: { tournamentId: number; args: Pick<UpdateArgs, "mapPickingStyle"> },
	trx: Transaction<DB>,
) {
	// before the picks go, as the teams to check out are the ones that have them
	if (args.mapPickingStyle !== "TO") {
		await trx
			.deleteFrom("TournamentTeamCheckIn")
			.where("bracketIdx", "is", null)
			.where("tournamentTeamId", "in", (eb) =>
				eb
					.selectFrom("MapPoolMap")
					.innerJoin(
						"TournamentTeam",
						"TournamentTeam.id",
						"MapPoolMap.tournamentTeamId",
					)
					.select("TournamentTeam.id")
					.where("TournamentTeam.tournamentId", "=", tournamentId),
			)
			.execute();
	}

	await trx
		.deleteFrom("MapPoolMap")
		.where("tournamentTeamId", "in", (eb) =>
			eb
				.selectFrom("TournamentTeam")
				.select("id")
				.where("tournamentId", "=", tournamentId),
		)
		.execute();
}

function buildTournamentSettings(
	args: Omit<CreateArgs, "isFullTournament">,
	{
		isTest,
		autoAssignStations,
	}: Pick<Tables["Tournament"]["settings"], "isTest" | "autoAssignStations">,
): Tables["Tournament"]["settings"] {
	invariant(args.bracketProgression, "Expected bracketProgression");

	return {
		bracketProgression: args.bracketProgression,
		isRanked: args.isRanked,
		isTest,
		autoAssignStations,
		helpdesk: args.helpdesk,
		isLeague: args.isLeague,
		isDraft: args.isDraft,
		isInvitational: args.isInvitational,
		enableSubs: args.enableSubs,
		autonomousSubs: args.autonomousSubs,
		regClosesAt: args.regClosesAt,
		requireInGameNames: args.requireInGameNames,
		minMembersPerTeam: args.minMembersPerTeam,
		maxMembersPerTeam: args.maxMembersPerTeam,
		teamPick: teamPickSettings(args),
	};
}

function teamPickSettings(
	args: Pick<CreateArgs, "mapPickingStyle" | "teamPick">,
) {
	if (args.mapPickingStyle !== "AUTO") {
		return undefined;
	}

	return args.teamPick ?? TeamPick.defaultSettings([...rankedModesShort]);
}

function insertDates(
	{
		eventId,
		startTimes,
	}: { eventId: number; startTimes: CreateArgs["startTimes"] },
	trx: Transaction<DB>,
) {
	return trx
		.insertInto("CalendarEventDate")
		.values(startTimes.map((startsAt) => ({ startsAt, eventId })))
		.execute();
}

function insertBadges(
	{ eventId, badges }: { eventId: number; badges: CreateArgs["badges"] },
	trx: Transaction<DB>,
) {
	return trx
		.insertInto("CalendarEventBadge")
		.values(badges.map((badgeId) => ({ eventId, badgeId })))
		.execute();
}

/**
 * Replaces the reported results and participant count of a calendar event. Players who highlighted the result on
 * their profile keep the highlight if they are still in the results.
 */
export function upsertReportedScores(args: {
	eventId: number;
	participantCount: number;
	results: Array<{
		teamName: string;
		placement: number;
		players: Array<{
			userId: number | null;
			name: string | null;
		}>;
	}>;
}) {
	return db.transaction().execute(async (trx) => {
		await trx
			.updateTable("CalendarEvent")
			.set({ participantCount: args.participantCount })
			.where("id", "=", args.eventId)
			.execute();

		const highlighterIds = (
			await trx
				.selectFrom("UserResultHighlight")
				.innerJoin(
					"CalendarEventResultTeam",
					"CalendarEventResultTeam.id",
					"UserResultHighlight.teamId",
				)
				.select("UserResultHighlight.userId")
				.where("CalendarEventResultTeam.eventId", "=", args.eventId)
				.execute()
		).map((highlight) => highlight.userId);

		await trx
			.deleteFrom("CalendarEventResultTeam")
			.where("eventId", "=", args.eventId)
			.execute();

		const insertedTeams = await trx
			.insertInto("CalendarEventResultTeam")
			.values(
				args.results.map((result) => ({
					eventId: args.eventId,
					name: result.teamName,
					placement: result.placement,
				})),
			)
			.returning("CalendarEventResultTeam.id")
			.execute();

		const teamIds = insertedTeams.map((team) => team.id).sort((a, b) => a - b);

		const players = args.results.flatMap((result, i) =>
			result.players.map((player) => ({
				teamId: teamIds[i],
				name: player.name,
				userId: player.userId,
			})),
		);

		await trx.insertInto("CalendarEventResultPlayer").values(players).execute();

		const keptHighlights = R.unique(highlighterIds).flatMap((userId) => {
			const player = players.find((candidate) => candidate.userId === userId);
			return player ? [{ userId, teamId: player.teamId }] : [];
		});

		await trx
			.insertInto("UserResultHighlight")
			.values(keptHighlights)
			.execute();
	});
}

async function upsertMapPool(
	{
		eventId,
		mapPoolMaps,
	}: {
		eventId: number;
		mapPoolMaps: NonNullable<CreateArgs["mapPoolMaps"]>;
	},
	trx: Transaction<DB>,
) {
	await trx
		.deleteFrom("MapPoolMap")
		.where("calendarEventId", "=", eventId)
		.execute();

	await trx
		.insertInto("MapPoolMap")
		.values(
			mapPoolMaps.map((mapPoolMap) => ({
				stageId: mapPoolMap.stageId,
				mode: mapPoolMap.mode,
				calendarEventId: eventId,
			})),
		)
		.execute();
}

type CalendarEventVenueArgs = Omit<Tables["CalendarEventVenue"], "eventId">;

/**
 * Sets where the event is held in person, `null` makes it an online event. Exported for the venue factory, the app sets it via `insert` / `update`.
 * @internal
 */
export async function upsertVenue(
	{
		eventId,
		venue,
	}: {
		eventId: number;
		venue: CalendarEventVenueArgs | null;
	},
	executor: Kysely<DB> = db,
) {
	if (!venue) {
		await executor
			.deleteFrom("CalendarEventVenue")
			.where("eventId", "=", eventId)
			.execute();
		return;
	}

	await executor
		.insertInto("CalendarEventVenue")
		.values({ ...venue, eventId })
		.onConflict((oc) => oc.column("eventId").doUpdateSet(venue))
		.execute();
}

/** Deletes the event, and its tournament if it has one. */
export function deleteById(eventId: number) {
	return db.deleteFrom("CalendarEvent").where("id", "=", eventId).execute();
}

/** The latest bracket start time of the joined `Tournament`'s progression, `null` when none has one. */
function latestBracketStartTime() {
	return sql<
		number | null
	>`(select max(json_extract("bracket"."value", '$.startTime')) from json_each("Tournament"."settings", '$.bracketProgression') as "bracket")`;
}
