import { addDays } from "date-fns";
import type { NotNull, Transaction } from "kysely";
import { sql } from "kysely";
import * as R from "remeda";
import { db } from "~/db/sql";
import type { DB, Tables } from "~/db/tables";
import { actorId } from "~/features/auth/core/user.server";
import * as ChatRepository from "~/features/chat/ChatRepository.server";
import type { MapPool } from "~/features/map-list-generator/core/map-pool";
import type {
	ModeShort,
	ModeWithStage,
	StageId,
} from "~/modules/in-game-lists/types";
import { RECENTLY_PLAYED_MAPS_WINDOW } from "~/modules/tournament-map-list-generator/constants";
import { databaseTimestampNow, databaseTimestampToDate } from "~/utils/dates";
import { shortNanoid } from "~/utils/id";
import { invariant } from "~/utils/invariant";
import {
	jsonArrayFrom,
	tournamentLogoWithDefault,
} from "~/utils/kysely.server";
import { toDBBoolean } from "~/utils/sql";
import { randomTeamName } from "~/utils/team-name";
import * as TournamentAuditLogRepository from "./TournamentAuditLogRepository.server";
import { TOURNAMENT } from "./tournament-constants";

const TEAM_CHAT_ROOM_LIFESPAN_DAYS = 7;
const LEAGUE_TEAM_CHAT_ROOM_LIFESPAN_DAYS = 60;

/** Teams owning the given chat rooms, with their members' user ids and the tournament they belong to. */
export async function findAllByChatRoomIds(chatRoomIds: number[]) {
	if (chatRoomIds.length === 0) return [];

	return db
		.selectFrom("TournamentTeam")
		.innerJoin("Tournament", "Tournament.id", "TournamentTeam.tournamentId")
		.innerJoin(
			"CalendarEvent",
			"CalendarEvent.tournamentId",
			"TournamentTeam.tournamentId",
		)
		.select((eb) => [
			"TournamentTeam.id",
			"TournamentTeam.chatRoomId",
			"TournamentTeam.name",
			"TournamentTeam.tournamentId",
			"TournamentTeam.isLooking",
			"Tournament.isFinalized",
			"CalendarEvent.name as tournamentName",
			tournamentLogoWithDefault(eb).as("logoUrl"),
			jsonArrayFrom(
				eb
					.selectFrom("TournamentTeamMember")
					.select("TournamentTeamMember.userId")
					.whereRef(
						"TournamentTeamMember.tournamentTeamId",
						"=",
						"TournamentTeam.id",
					),
			).as("members"),
		])
		.where("TournamentTeam.chatRoomId", "in", chatRoomIds)
		.$narrowType<{ chatRoomId: NotNull }>()
		.execute();
}

/** Members of the given teams, one row per member. */
export async function findAllMembersByTeamIds(tournamentTeamIds: number[]) {
	if (tournamentTeamIds.length === 0) return [];

	return db
		.selectFrom("TournamentTeamMember")
		.select([
			"TournamentTeamMember.tournamentTeamId",
			"TournamentTeamMember.userId",
		])
		.where("TournamentTeamMember.tournamentTeamId", "in", tournamentTeamIds)
		.execute();
}

export function setActiveRoster({
	teamId,
	activeRosterUserIds,
}: {
	teamId: number;
	activeRosterUserIds: number[] | null;
}) {
	return db
		.updateTable("TournamentTeam")
		.set({
			activeRosterUserIds: activeRosterUserIds
				? JSON.stringify(activeRosterUserIds)
				: null,
		})
		.where("TournamentTeam.id", "=", teamId)
		.execute();
}

const regOpenTournamentTeamsByJoinedUserId = (
	userId: number,
	trx: Transaction<DB>,
) =>
	trx
		.selectFrom("TournamentTeamMember")
		.innerJoin(
			"TournamentTeam",
			"TournamentTeam.id",
			"TournamentTeamMember.tournamentTeamId",
		)
		.innerJoin("Tournament", "Tournament.id", "TournamentTeam.tournamentId")
		.innerJoin("CalendarEvent", "CalendarEvent.tournamentId", "Tournament.id")
		.innerJoin(
			"CalendarEventDate",
			"CalendarEventDate.eventId",
			"CalendarEvent.id",
		)
		.select([
			"TournamentTeam.tournamentId",
			"TournamentTeamMember.tournamentTeamId",
		])
		.where("TournamentTeamMember.userId", "=", userId)
		.where(
			sql`coalesce(
      "Tournament"."settings" ->> 'regClosesAt', 
      "CalendarEventDate"."startsAt"
    )`,
			">",
			databaseTimestampNow(),
		)
		.execute();

export function updateMemberInGameName({
	userId,
	inGameName,
	tournamentTeamId,
}: {
	userId: number;
	inGameName: string;
	tournamentTeamId: number;
}) {
	return db.transaction().execute(async (trx) => {
		await trx
			.updateTable("TournamentTeamMember")
			.set({ inGameName })
			.where("TournamentTeamMember.userId", "=", userId)
			.where("TournamentTeamMember.tournamentTeamId", "=", tournamentTeamId)
			.execute();

		await TournamentAuditLogRepository.insert(
			{
				type: "UPDATE_IN_GAME_NAME",
				tournamentTeamId,
				subjectUserId: userId,
				metadata: { inGameName },
			},
			trx,
		);
	});
}

/** Updates the acting user's in-game name in tournaments not yet started, returning the ids of those tournaments. */
export async function updateOwnMemberInGameNameForNonStarted(
	inGameName: string,
	trx: Transaction<DB>,
): Promise<number[]> {
	const userId = actorId();
	const tournamentTeams = await regOpenTournamentTeamsByJoinedUserId(
		userId,
		trx,
	);

	await trx
		.updateTable("TournamentTeamMember")
		.set({ inGameName })
		.where("TournamentTeamMember.userId", "=", userId)
		// IGN can't be updated from here after check-in
		.where(
			"TournamentTeamMember.tournamentTeamId",
			"in",
			tournamentTeams.map((t) => t.tournamentTeamId),
		)
		// null when the tournament doesn't require IGN
		.where("TournamentTeamMember.inGameName", "is not", null)
		.execute();

	return tournamentTeams.map((t) => t.tournamentId);
}

/** @returns the created team, or `null` when the owner is already on a team of the tournament. */
export function insert({
	team,
	avatarImgId = null,
	userId,
	tournamentId,
}: {
	team: Pick<Tables["TournamentTeam"], "name" | "prefersNotToHost" | "teamId">;
	avatarImgId?: number | null;
	/** The user who becomes the team owner. */
	userId: number;
	tournamentId: number;
}) {
	return db.transaction().execute(async (trx) => {
		if (await isOnTournamentTeam(trx, { userId, tournamentId })) return null;

		const tournamentTeam = await trx
			.insertInto("TournamentTeam")
			.values({
				tournamentId,
				name: team.name,
				inviteCode: shortNanoid(),
				prefersNotToHost: team.prefersNotToHost,
				teamId: team.teamId,
				avatarImgId,
			})
			.returning("id")
			.executeTakeFirstOrThrow();

		const isSub = toDBBoolean(await registrationClosedNow(trx, tournamentId));

		const inGameName = await resolveInGameName({ tournamentId, userId }, trx);

		await trx
			.insertInto("TournamentTeamMember")
			.values({
				tournamentTeamId: tournamentTeam.id,
				userId,
				role: "OWNER",
				inGameName,
				isSub,
			})
			.execute();

		await TournamentAuditLogRepository.insert(
			{
				type: "TEAM_REGISTERED",
				tournamentTeamId: tournamentTeam.id,
				subjectUserId: userId,
			},
			trx,
		);

		return {
			...tournamentTeam,
			roomsChangedUserIds: await ensureChatRoom(tournamentTeam.id, trx),
		};
	});
}

/** A player without an account an organizer adds to a LAN tournament's roster, created as a placeholder user (`User.isPlaceholder`). */
interface NewPlaceholderPlayer {
	name: string;
	inGameName: string | null;
}

/** Names of the players without an account on the tournament's teams. */
export function findPlaceholderNamesByTournamentId(tournamentId: number) {
	return db
		.selectFrom("TournamentTeamMember")
		.innerJoin(
			"TournamentTeam",
			"TournamentTeam.id",
			"TournamentTeamMember.tournamentTeamId",
		)
		.innerJoin("User", "User.id", "TournamentTeamMember.userId")
		.select(["TournamentTeam.id as tournamentTeamId", "User.username"])
		.where("TournamentTeam.tournamentId", "=", tournamentId)
		.where("User.isPlaceholder", "=", 1)
		.execute();
}

/**
 * Creates the user of a player without an account, to be added to a roster. Exported for the user factory, the app creates them via `upsertRegistration`.
 * @internal
 */
export function insertPlaceholderPlayer(
	{ name, inGameName }: NewPlaceholderPlayer,
	trx?: Transaction<DB>,
) {
	return (trx ?? db)
		.insertInto("User")
		.values({
			discordId: null,
			defaultName: name,
			inGameName,
			isPlaceholder: 1,
			createdAt: databaseTimestampNow(),
		})
		.returning("id")
		.executeTakeFirstOrThrow();
}

/**
 * Creates the fake player pool (`User.isFakePlayer`) like the migration that added it does in production. Exported
 * for the user factory, a wiped database (dev seed, tests) doesn't have it.
 * @internal
 */
export function insertFakePlayerPool() {
	const createdAt = databaseTimestampNow();

	return db
		.insertInto("User")
		.values(
			Array.from({ length: TOURNAMENT.FAKE_PLAYER_POOL_SIZE }, (_, i) => ({
				discordId: null,
				defaultName: `Fake player ${i + 1}`,
				isPlaceholder: 1 as const,
				isFakePlayer: 1 as const,
				createdAt,
			})),
		)
		.execute();
}

/**
 * Fills a test tournament with `count` fake teams of `membersPerTeam` fake players (`User.isFakePlayer`) each, taken
 * in id order from the ones not on any of its teams yet. Every team gets a random name unique in the tournament, its
 * first player as captain, the map pool `mapPool` draws (if given) and is checked in with `isCheckedIn`.
 * @returns the ids of the created teams.
 */
export function insertFakeTeams({
	tournamentId,
	count,
	membersPerTeam,
	mapPool,
	isCheckedIn,
}: {
	tournamentId: number;
	count: number;
	membersPerTeam: number;
	/** Draws a team's counterpick map pool, `null` when teams don't pick maps. */
	mapPool: (() => MapPool) | null;
	isCheckedIn: boolean;
}) {
	return db.transaction().execute(async (trx) => {
		const playerIds = (
			await trx
				.selectFrom("User")
				.select("User.id")
				.where("User.isFakePlayer", "=", 1)
				.where(({ not, exists, selectFrom }) =>
					not(
						exists(
							selectFrom("TournamentTeamMember")
								.innerJoin(
									"TournamentTeam",
									"TournamentTeam.id",
									"TournamentTeamMember.tournamentTeamId",
								)
								.select("TournamentTeamMember.userId")
								.whereRef("TournamentTeamMember.userId", "=", "User.id")
								.where("TournamentTeam.tournamentId", "=", tournamentId),
						),
					),
				)
				.orderBy("User.id", "asc")
				.limit(count * membersPerTeam)
				.execute()
		).map((row) => row.id);
		invariant(
			playerIds.length === count * membersPerTeam,
			"Not enough fake players left",
		);

		const takenNames = new Set(
			(
				await trx
					.selectFrom("TournamentTeam")
					.select("TournamentTeam.name")
					.where("TournamentTeam.tournamentId", "=", tournamentId)
					.execute()
			).map((row) => row.name),
		);

		const teamIds: number[] = [];
		for (const memberUserIds of R.chunk(playerIds, membersPerTeam)) {
			let name = randomTeamName();
			while (takenNames.has(name)) name = randomTeamName();
			takenNames.add(name);

			const { id } = await trx
				.insertInto("TournamentTeam")
				.values({
					tournamentId,
					name,
					inviteCode: shortNanoid(),
					prefersNotToHost: 0,
					teamId: null,
				})
				.returning("id")
				.executeTakeFirstOrThrow();
			teamIds.push(id);

			await trx
				.insertInto("TournamentTeamMember")
				.values(
					memberUserIds.map((userId, i) => ({
						tournamentTeamId: id,
						userId,
						role: i === 0 ? ("OWNER" as const) : ("REGULAR" as const),
						inGameName: null,
						isSub: 0 as const,
						isOrganizerAdded: 1 as const,
					})),
				)
				.execute();

			for (const [i, userId] of memberUserIds.entries()) {
				await TournamentAuditLogRepository.insert(
					{
						type: i === 0 ? "TEAM_REGISTERED" : "MEMBER_ADDED",
						tournamentTeamId: id,
						subjectUserId: userId,
					},
					trx,
				);
			}

			if (mapPool) {
				await replaceCounterpickMaps(trx, {
					tournamentTeamId: id,
					mapPool: mapPool(),
				});
			}

			if (isCheckedIn) {
				await trx
					.insertInto("TournamentTeamCheckIn")
					.values({
						checkedInAt: databaseTimestampNow(),
						tournamentTeamId: id,
						bracketIdx: null,
					})
					.execute();
				await TournamentAuditLogRepository.insert(
					{ type: "TEAM_CHECKED_IN", tournamentTeamId: id },
					trx,
				);
			}
		}

		return teamIds;
	});
}

/**
 * Creates a registration or applies a full-state edit to an existing one (`tournamentTeamId`)
 * in one transaction: name, linked team, owner, members, in-game names, tournament names and
 * counterpick map pool. The caller validates the ops and handles side effects (caches,
 * notifications). Returns the tournament name changes actually applied (values equal to the
 * current one are no-ops), for the caller to log.
 */
export function upsertRegistration({
	tournamentTeamId,
	tournamentId,
	name,
	teamId,
	avatarImgId,
	ownerUserId,
	ownerChange,
	membersToAdd: existingUsersToAdd,
	membersToRemove,
	newPlaceholders = [],
	placeholderRenames = [],
	inGameNameUpdates,
	tournamentNameUpdates,
	mapPool,
}: {
	/** Present when editing an existing team, omitted when creating a new one. */
	tournamentTeamId?: number;
	tournamentId: number;
	name: string;
	/** Linked sendou.ink team id, or null for a pickup team. */
	teamId: number | null;
	/** Resolved pickup team logo image id (null for none / linked teams). */
	avatarImgId: number | null;
	/** Roster owner/captain, or one of `newPlaceholders`. Assigned the OWNER role when creating a new team. */
	ownerUserId: number | NewPlaceholderPlayer;
	/** Owner transfer for an existing team (null when unchanged or when creating). */
	ownerChange: {
		oldOwnerId: number;
		newOwnerId: number | NewPlaceholderPlayer;
	} | null;
	membersToAdd: number[];
	membersToRemove: number[];
	/** Created and added to the roster. */
	newPlaceholders?: NewPlaceholderPlayer[];
	/** Name changes of placeholder players already on the roster. */
	placeholderRenames?: Array<{ userId: number; name: string }>;
	inGameNameUpdates: Array<{ userId: number; inGameName: string }>;
	/** Organizer-set names shown in every tournament. `null` clears the user's current one. */
	tournamentNameUpdates: Array<{
		userId: number;
		tournamentName: string | null;
	}>;
	/** Counterpick map pool to replace the team's with. Omitted leaves it as is. */
	mapPool?: MapPool;
}) {
	const isNew = typeof tournamentTeamId !== "number";

	return db.transaction().execute(async (trx) => {
		const id = isNew
			? (
					await trx
						.insertInto("TournamentTeam")
						.values({
							tournamentId,
							name,
							inviteCode: shortNanoid(),
							prefersNotToHost: 0,
							teamId,
							avatarImgId,
						})
						.returning("id")
						.executeTakeFirstOrThrow()
				).id
			: tournamentTeamId;

		if (!isNew) {
			const { activeRosterUserIds } = await trx
				.selectFrom("TournamentTeam")
				.select("TournamentTeam.activeRosterUserIds")
				.where("TournamentTeam.id", "=", id)
				.executeTakeFirstOrThrow();
			const clearActiveRoster = (activeRosterUserIds ?? []).some((memberId) =>
				membersToRemove.includes(memberId),
			);

			await trx
				.updateTable("TournamentTeam")
				.set({
					name,
					teamId,
					avatarImgId,
					...(clearActiveRoster ? { activeRosterUserIds: null } : {}),
				})
				.where("TournamentTeam.id", "=", id)
				.execute();

			await TournamentAuditLogRepository.updateTeamHistoryName(trx, {
				tournamentTeamId: id,
				name,
			});
		}

		if (mapPool) {
			await replaceCounterpickMaps(trx, { tournamentTeamId: id, mapPool });
		}

		const placeholderIds = new Map<NewPlaceholderPlayer, number>();
		for (const placeholder of newPlaceholders) {
			placeholderIds.set(
				placeholder,
				(await insertPlaceholderPlayer(placeholder, trx)).id,
			);
		}
		const resolveUserId = (member: number | NewPlaceholderPlayer) =>
			typeof member === "number" ? member : placeholderIds.get(member)!;
		const ownerId = resolveUserId(ownerUserId);
		const membersToAdd = [...existingUsersToAdd, ...placeholderIds.values()];

		for (const { userId, name: placeholderName } of placeholderRenames) {
			await trx
				.updateTable("User")
				.set({ defaultName: placeholderName })
				.where("User.id", "=", userId)
				.where("User.isPlaceholder", "=", 1)
				// shared by every test tournament, a rename would show in all of them
				.where("User.isFakePlayer", "=", 0)
				.execute();
		}

		for (const userId of membersToRemove) {
			await TournamentAuditLogRepository.insert(
				{
					type: "MEMBER_REMOVED",
					tournamentTeamId: id,
					subjectUserId: userId,
				},
				trx,
			);

			await trx
				.deleteFrom("TournamentTeamMember")
				.where("TournamentTeamMember.tournamentTeamId", "=", id)
				.where("TournamentTeamMember.userId", "=", userId)
				.execute();
		}

		const isSub =
			membersToAdd.length > 0 &&
			(await registrationClosedNow(trx, tournamentId))
				? 1
				: 0;

		if (membersToAdd.length > 0) {
			const members: Array<
				Pick<
					Tables["TournamentTeamMember"],
					| "tournamentTeamId"
					| "userId"
					| "inGameName"
					| "isSub"
					| "role"
					| "isOrganizerAdded"
				>
			> = [];
			for (const userId of membersToAdd) {
				const isOwner = isNew && userId === ownerId;
				members.push({
					tournamentTeamId: id,
					userId,
					inGameName:
						inGameNameUpdates.find((member) => member.userId === userId)
							?.inGameName ??
						(await resolveInGameName({ tournamentId, userId }, trx)),
					isSub,
					// every row needs the same keys, otherwise Kysely inserts null for the missing ones
					role: isOwner ? "OWNER" : "REGULAR",
					isOrganizerAdded: 1,
				});
			}

			await trx.insertInto("TournamentTeamMember").values(members).execute();

			for (const userId of membersToAdd) {
				await TournamentAuditLogRepository.insert(
					{
						type:
							isNew && userId === ownerId ? "TEAM_REGISTERED" : "MEMBER_ADDED",
						tournamentTeamId: id,
						subjectUserId: userId,
					},
					trx,
				);
			}
		}

		// after adds so a newly added member can be designated owner
		if (ownerChange) {
			await setOwner(
				{
					tournamentTeamId: id,
					newOwnerUserId: resolveUserId(ownerChange.newOwnerId),
				},
				trx,
			);
		}

		for (const { userId, inGameName } of inGameNameUpdates) {
			await trx
				.updateTable("TournamentTeamMember")
				.set({ inGameName })
				.where("TournamentTeamMember.tournamentTeamId", "=", id)
				.where("TournamentTeamMember.userId", "=", userId)
				.execute();

			await TournamentAuditLogRepository.insert(
				{
					type: "UPDATE_IN_GAME_NAME",
					tournamentTeamId: id,
					subjectUserId: userId,
					metadata: { inGameName },
				},
				trx,
			);
		}

		const appliedTournamentNameChanges: Array<{
			userId: number;
			previousTournamentName: string | null;
			tournamentName: string | null;
		}> = [];
		for (const { userId, tournamentName } of tournamentNameUpdates) {
			const { tournamentName: previousTournamentName, isFakePlayer } = await trx
				.selectFrom("User")
				.select(["User.tournamentName", "User.isFakePlayer"])
				.where("User.id", "=", userId)
				.executeTakeFirstOrThrow();

			// shared by every test tournament, a name would show in all of them
			if (isFakePlayer || previousTournamentName === tournamentName) continue;

			await trx
				.updateTable("User")
				.set({ tournamentName })
				.where("User.id", "=", userId)
				.execute();

			await TournamentAuditLogRepository.insert(
				{
					type: "UPDATE_TOURNAMENT_NAME",
					tournamentTeamId: id,
					subjectUserId: userId,
					metadata: { tournamentName },
				},
				trx,
			);

			appliedTournamentNameChanges.push({
				userId,
				previousTournamentName,
				tournamentName,
			});
		}

		return {
			appliedTournamentNameChanges,
			roomsChangedUserIds: await ensureChatRoom(id, trx),
		};
	});
}

/** Registration is closed after `regClosesAt`, or the start time without it. Members added after that are subs. */
async function registrationClosedNow(
	trx: Transaction<DB>,
	tournamentId: number,
) {
	const { regClosesAt } = await trx
		.selectFrom("Tournament")
		.innerJoin("CalendarEvent", "CalendarEvent.tournamentId", "Tournament.id")
		.innerJoin(
			"CalendarEventDate",
			"CalendarEventDate.eventId",
			"CalendarEvent.id",
		)
		.select(
			sql<number>`coalesce(
				"Tournament"."settings" ->> 'regClosesAt',
				min("CalendarEventDate"."startsAt")
			)`.as("regClosesAt"),
		)
		.where("Tournament.id", "=", tournamentId)
		.executeTakeFirstOrThrow();

	return regClosesAt <= databaseTimestampNow();
}

/** Re-checked inside the writing transaction, the caller's check can be stale by the time it writes. LFG placeholder teams don't count. */
async function isOnTournamentTeam(
	trx: Transaction<DB>,
	{
		userId,
		tournamentId,
		onlyCheckedInTeams = false,
	}: { userId: number; tournamentId: number; onlyCheckedInTeams?: boolean },
) {
	const membership = await trx
		.selectFrom("TournamentTeamMember")
		.innerJoin(
			"TournamentTeam",
			"TournamentTeam.id",
			"TournamentTeamMember.tournamentTeamId",
		)
		.select("TournamentTeamMember.userId")
		.where("TournamentTeamMember.userId", "=", userId)
		.where("TournamentTeam.tournamentId", "=", tournamentId)
		.where("TournamentTeam.isPlaceholder", "=", 0)
		.$if(onlyCheckedInTeams, (qb) =>
			qb.where(({ exists, selectFrom }) =>
				exists(
					selectFrom("TournamentTeamCheckIn")
						.select("TournamentTeamCheckIn.tournamentTeamId")
						.whereRef(
							"TournamentTeamCheckIn.tournamentTeamId",
							"=",
							"TournamentTeam.id",
						),
				),
			),
		)
		.executeTakeFirst();

	return Boolean(membership);
}

async function resolveInGameName(
	{ tournamentId, userId }: { tournamentId: number; userId: number },
	trx: Transaction<DB>,
) {
	const tournament = await trx
		.selectFrom("Tournament")
		.select("Tournament.settings")
		.where("Tournament.id", "=", tournamentId)
		.executeTakeFirstOrThrow();

	if (!tournament.settings.requireInGameNames) return null;

	const user = await trx
		.selectFrom("User")
		.select("User.inGameName")
		.where("User.id", "=", userId)
		.executeTakeFirstOrThrow();

	invariant(user.inGameName, "In-game name is required but not set");

	return user.inGameName;
}

export function update({
	team,
	avatarImgId,
}: {
	team: Pick<
		Tables["TournamentTeam"],
		"id" | "name" | "prefersNotToHost" | "teamId"
	>;
	/** Resolved logo image id. `null` clears the pickup avatar (e.g. when switching to a linked team). */
	avatarImgId: number | null;
}) {
	return db.transaction().execute(async (trx) => {
		await trx
			.updateTable("TournamentTeam")
			.set({
				name: team.name,
				prefersNotToHost: team.prefersNotToHost,
				teamId: team.teamId,
				avatarImgId,
			})
			.where("TournamentTeam.id", "=", team.id)
			.execute();

		await TournamentAuditLogRepository.updateTeamHistoryName(trx, {
			tournamentTeamId: team.id,
			name: team.name,
		});
	});
}

export function updateStartingBrackets(
	startingBrackets: {
		tournamentTeamId: number;
		startingBracketIdx: number;
	}[],
) {
	const grouped = Object.groupBy(
		startingBrackets,
		(sb) => sb.startingBracketIdx,
	);

	return db.transaction().execute(async (trx) => {
		for (const [startingBracketIdx, tournamentTeamIds = []] of Object.entries(
			grouped,
		)) {
			await trx
				.updateTable("TournamentTeam")
				.set({ startingBracketIdx: Number(startingBracketIdx) })
				.where(
					"TournamentTeam.id",
					"in",
					tournamentTeamIds.map((t) => t.tournamentTeamId),
				)
				.execute();
		}
	});
}

export function updateAbDivisions(
	abDivisions: {
		tournamentTeamId: number;
		abDivision: 0 | 1 | null;
	}[],
) {
	const grouped = Object.groupBy(abDivisions, (ab) => String(ab.abDivision));

	return db.transaction().execute(async (trx) => {
		for (const [abDivisionKey, tournamentTeams = []] of Object.entries(
			grouped,
		)) {
			if (tournamentTeams.length === 0) continue;

			await trx
				.updateTable("TournamentTeam")
				.set({
					abDivision: abDivisionKey === "null" ? null : Number(abDivisionKey),
				})
				.where(
					"TournamentTeam.id",
					"in",
					tournamentTeams.map((t) => t.tournamentTeamId),
				)
				.execute();
		}
	});
}

/** Checks a team in to the whole tournament, or to one bracket with `bracketIdx`. Clears existing check-outs first. */
export function checkIn(
	tournamentTeamId: number,
	options?: { bracketIdx?: number },
) {
	const bracketIdx = options?.bracketIdx ?? null;

	return db.transaction().execute(async (trx) => {
		let query = trx
			.deleteFrom("TournamentTeamCheckIn")
			.where("TournamentTeamCheckIn.tournamentTeamId", "=", tournamentTeamId);

		if (typeof bracketIdx === "number") {
			query = query.where("TournamentTeamCheckIn.bracketIdx", "=", bracketIdx);
		} else {
			query = query.where((eb) =>
				eb.or([
					eb("TournamentTeamCheckIn.isCheckOut", "=", 1),
					eb("TournamentTeamCheckIn.bracketIdx", "is", null),
				]),
			);
		}

		await query.execute();

		await trx
			.insertInto("TournamentTeamCheckIn")
			.values({
				checkedInAt: databaseTimestampNow(),
				tournamentTeamId,
				bracketIdx,
			})
			.execute();

		await TournamentAuditLogRepository.insert(
			{
				type: "TEAM_CHECKED_IN",
				tournamentTeamId,
				metadata: typeof bracketIdx === "number" ? { bracketIdx } : null,
			},
			trx,
		);
	});
}

export function checkOut({
	tournamentTeamId,
	bracketIdx,
}: {
	tournamentTeamId: number;
	bracketIdx: number | null;
}) {
	return db.transaction().execute(async (trx) => {
		let query = trx
			.deleteFrom("TournamentTeamCheckIn")
			.where("TournamentTeamCheckIn.tournamentTeamId", "=", tournamentTeamId);

		if (typeof bracketIdx === "number") {
			query = query.where("TournamentTeamCheckIn.bracketIdx", "=", bracketIdx);
		}

		await query.execute();

		if (typeof bracketIdx === "number") {
			await trx
				.insertInto("TournamentTeamCheckIn")
				.values({
					checkedInAt: databaseTimestampNow(),
					tournamentTeamId,
					bracketIdx,
					isCheckOut: 1,
				})
				.execute();
		}

		await TournamentAuditLogRepository.insert(
			{
				type: "TEAM_CHECKED_OUT",
				tournamentTeamId,
				metadata: typeof bracketIdx === "number" ? { bracketIdx } : null,
			},
			trx,
		);
	});
}

/** Check-ins are kept so {@link undoDropOut} restores them, the brackets leave dropped teams out on their own. */
export function dropOut(tournamentTeamId: number) {
	return db.transaction().execute(async (trx) => {
		await trx
			.updateTable("TournamentTeam")
			.set({
				droppedOut: 1,
			})
			.where("id", "=", tournamentTeamId)
			.execute();

		await TournamentAuditLogRepository.insert(
			{
				type: "TEAM_DROPPED_OUT",
				tournamentTeamId,
			},
			trx,
		);
	});
}

export function undoDropOut(tournamentTeamId: number) {
	return db.transaction().execute(async (trx) => {
		await trx
			.updateTable("TournamentTeam")
			.set({
				droppedOut: 0,
			})
			.where("id", "=", tournamentTeamId)
			.execute();

		await TournamentAuditLogRepository.insert(
			{
				type: "TEAM_DROP_OUT_UNDONE",
				tournamentTeamId,
			},
			trx,
		);
	});
}

/** @returns user ids whose chat room set changed, for `notifyRoomsChanged`, or `null` when the user is already on another team of the tournament and that isn't allowed. */
export function join({
	previousTeamIdToDelete,
	newTeamId,
	userId,
	isOrganizerAdded = false,
	allowOtherTeamMembership = false,
	ignoreNotCheckedInTeams = false,
}: {
	/** Team to delete as the user joins, e.g. a solo team they leave behind. */
	previousTeamIdToDelete?: number;
	newTeamId: number;
	userId: number;
	/** Added by the organizer rather than joining on their own. */
	isOrganizerAdded?: boolean;
	/** Lets the user stay on their other team of the tournament too, e.g. subbing in after the start. */
	allowOtherTeamMembership?: boolean;
	/** Only checked-in teams count as another team, e.g. after the start when the rest are out of the bracket. */
	ignoreNotCheckedInTeams?: boolean;
}): Promise<number[] | null> {
	return db.transaction().execute(async (trx) => {
		const roomsChangedUserIds: number[] = [];

		if (previousTeamIdToDelete) {
			await TournamentAuditLogRepository.insert(
				{
					type: "TEAM_UNREGISTERED",
					tournamentTeamId: previousTeamIdToDelete,
				},
				trx,
			);
			roomsChangedUserIds.push(
				...(await chatRoomMemberIds(previousTeamIdToDelete, trx)),
			);
			await trx
				.deleteFrom("TournamentTeam")
				.where("TournamentTeam.id", "=", previousTeamIdToDelete)
				.execute();
		}

		const newTeam = await trx
			.selectFrom("TournamentTeam")
			.select(["TournamentTeam.tournamentId", "TournamentTeam.chatRoomId"])
			.where("TournamentTeam.id", "=", newTeamId)
			.executeTakeFirstOrThrow();
		const tournamentId = newTeam.tournamentId;

		if (
			!allowOtherTeamMembership &&
			(await isOnTournamentTeam(trx, {
				userId,
				tournamentId,
				onlyCheckedInTeams: ignoreNotCheckedInTeams,
			}))
		) {
			return null;
		}

		if (newTeam.chatRoomId !== null) {
			roomsChangedUserIds.push(userId);
		}

		const inGameName = await resolveInGameName({ tournamentId, userId }, trx);
		const isSub = toDBBoolean(await registrationClosedNow(trx, tournamentId));

		await trx
			.insertInto("TournamentTeamMember")
			.values({
				tournamentTeamId: newTeamId,
				userId,
				inGameName,
				isSub,
				isOrganizerAdded: toDBBoolean(isOrganizerAdded),
			})
			.execute();

		await TournamentAuditLogRepository.insert(
			{
				type: "MEMBER_ADDED",
				tournamentTeamId: newTeamId,
				subjectUserId: userId,
			},
			trx,
		);

		roomsChangedUserIds.push(...(await ensureChatRoom(newTeamId, trx)));

		return roomsChangedUserIds;
	});
}

/** @returns user ids whose chat room set changed, for `notifyRoomsChanged`. */
export function deleteById(tournamentTeamId: number): Promise<number[]> {
	return db.transaction().execute(async (trx) => {
		await TournamentAuditLogRepository.insert(
			{
				type: "TEAM_UNREGISTERED",
				tournamentTeamId,
			},
			trx,
		);

		const roomsChangedUserIds = await chatRoomMemberIds(tournamentTeamId, trx);

		await trx
			.deleteFrom("TournamentTeam")
			.where("TournamentTeam.id", "=", tournamentTeamId)
			.execute();

		return roomsChangedUserIds;
	});
}

/** Deletes the tournament's fake teams, the ones whose every member is a fake player (`User.isFakePlayer`). Resolves to how many were deleted. */
export function deleteFakeTeams(tournamentId: number) {
	return db.transaction().execute(async (trx) => {
		const teams = await trx
			.selectFrom("TournamentTeam")
			.select("TournamentTeam.id")
			.where("TournamentTeam.tournamentId", "=", tournamentId)
			.where("TournamentTeam.isPlaceholder", "=", 0)
			.where(({ exists, not, selectFrom }) =>
				not(
					exists(
						selectFrom("TournamentTeamMember")
							.innerJoin("User", "User.id", "TournamentTeamMember.userId")
							.select("TournamentTeamMember.userId")
							.whereRef(
								"TournamentTeamMember.tournamentTeamId",
								"=",
								"TournamentTeam.id",
							)
							.where("User.isFakePlayer", "=", 0),
					),
				),
			)
			.execute();

		for (const team of teams) {
			await TournamentAuditLogRepository.insert(
				{ type: "TEAM_UNREGISTERED", tournamentTeamId: team.id },
				trx,
			);
		}

		if (teams.length > 0) {
			await trx
				.deleteFrom("TournamentTeam")
				.where(
					"TournamentTeam.id",
					"in",
					teams.map((team) => team.id),
				)
				.execute();
		}

		return teams.length;
	});
}

/** Whether the organizer added the user to the team rather than the user joining on their own. */
export async function isOrganizerAddedMember({
	tournamentTeamId,
	userId,
}: {
	tournamentTeamId: number;
	userId: number;
}) {
	const member = await db
		.selectFrom("TournamentTeamMember")
		.select("TournamentTeamMember.isOrganizerAdded")
		.where("TournamentTeamMember.tournamentTeamId", "=", tournamentTeamId)
		.where("TournamentTeamMember.userId", "=", userId)
		.executeTakeFirst();

	return Boolean(member?.isOrganizerAdded);
}

/** Makes the member the team's owner (captain), the old owner staying on the team as a regular member. */
export function updateOwner(args: {
	tournamentTeamId: number;
	newOwnerUserId: number;
}) {
	return db.transaction().execute((trx) => setOwner(args, trx));
}

export function leave({ teamId, userId }: { teamId: number; userId: number }) {
	return db.transaction().execute(async (trx) => {
		await TournamentAuditLogRepository.insert(
			{
				type: "MEMBER_REMOVED",
				tournamentTeamId: teamId,
				subjectUserId: userId,
			},
			trx,
		);

		await trx
			.deleteFrom("TournamentTeamMember")
			.where("TournamentTeamMember.tournamentTeamId", "=", teamId)
			.where("TournamentTeamMember.userId", "=", userId)
			.execute();
	});
}

export function upsertCounterpickMaps(args: {
	tournamentTeamId: Tables["TournamentTeam"]["id"];
	mapPool: MapPool;
}) {
	return db.transaction().execute((trx) => replaceCounterpickMaps(trx, args));
}

async function replaceCounterpickMaps(
	trx: Transaction<DB>,
	{
		tournamentTeamId,
		mapPool,
	}: {
		tournamentTeamId: Tables["TournamentTeam"]["id"];
		mapPool: MapPool;
	},
) {
	await trx
		.deleteFrom("MapPoolMap")
		.where("MapPoolMap.tournamentTeamId", "=", tournamentTeamId)
		.execute();

	if (mapPool.stageModePairs.length === 0) return;

	await trx
		.insertInto("MapPoolMap")
		.values(
			mapPool.stageModePairs.map(({ stageId, mode }) => ({
				tournamentTeamId,
				stageId,
				mode,
			})),
		)
		.execute();
}

async function findTeamRecentMaps(teamId: number, excludeMatchId: number) {
	return db
		.selectFrom("TournamentMatchGameResult")
		.innerJoin(
			"TournamentMatchGameResultParticipant",
			"TournamentMatchGameResultParticipant.matchGameResultId",
			"TournamentMatchGameResult.id",
		)
		.select([
			"TournamentMatchGameResult.mode",
			"TournamentMatchGameResult.stageId",
		])
		.where("TournamentMatchGameResultParticipant.tournamentTeamId", "=", teamId)
		.where("TournamentMatchGameResult.matchId", "!=", excludeMatchId)
		.groupBy([
			"TournamentMatchGameResult.mode",
			"TournamentMatchGameResult.stageId",
		])
		.orderBy(({ fn }) => fn.max("TournamentMatchGameResult.createdAt"), "desc")
		.orderBy(({ fn }) => fn.max("TournamentMatchGameResult.id"), "desc")
		.limit(RECENTLY_PLAYED_MAPS_WINDOW)
		.execute();
}

/**
 * Registrations of the given users starting within the window, one row per member per event
 * date; dropped-out teams and hidden events excluded. Rows also carry what estimating the
 * tournament's duration needs (settings, registered team count) for availability commitments.
 * `excludeTournamentId` leaves one tournament out, for "busy elsewhere" views of that tournament.
 */
export function findAllRegistrationsByUserIds({
	userIds,
	startsAt,
	endsAt,
	excludeTournamentId,
}: {
	userIds: Array<number>;
	startsAt: number;
	endsAt: number;
	excludeTournamentId?: number;
}) {
	if (userIds.length === 0) return Promise.resolve([]);

	return (
		db
			.selectFrom("CalendarEventDate")
			// cross join pins the join order: the date window is indexed and far narrower
			// than the users' registration histories the planner walks otherwise
			.crossJoin("CalendarEvent")
			.innerJoin("Tournament", "Tournament.id", "CalendarEvent.tournamentId")
			.innerJoin(
				"TournamentTeam",
				"TournamentTeam.tournamentId",
				"Tournament.id",
			)
			.innerJoin(
				"TournamentTeamMember",
				"TournamentTeamMember.tournamentTeamId",
				"TournamentTeam.id",
			)
			.select((eb) => [
				"TournamentTeamMember.userId",
				"CalendarEvent.name",
				"CalendarEvent.organizationId",
				"CalendarEventDate.startsAt",
				"Tournament.settings",
				eb
					.selectFrom("TournamentTeam as RegisteredTeam")
					.select(({ fn }) => fn.countAll<number>().as("count"))
					.whereRef("RegisteredTeam.tournamentId", "=", "Tournament.id")
					.where("RegisteredTeam.isPlaceholder", "=", 0)
					.as("teamCount"),
			])
			.$narrowType<{ teamCount: NotNull }>()
			.whereRef("CalendarEvent.id", "=", "CalendarEventDate.eventId")
			.where("TournamentTeamMember.userId", "in", userIds)
			.where("TournamentTeam.droppedOut", "=", 0)
			.where("CalendarEvent.hidden", "=", 0)
			.where("CalendarEventDate.startsAt", ">=", startsAt)
			.where("CalendarEventDate.startsAt", "<=", endsAt)
			.$if(typeof excludeTournamentId === "number", (qb) =>
				qb.where("Tournament.id", "!=", excludeTournamentId!),
			)
			.execute()
	);
}

/** Invite code of one team, the secret the tournament layout data does not carry. */
export async function findInviteCodeById(tournamentTeamId: number) {
	const row = await db
		.selectFrom("TournamentTeam")
		.select("TournamentTeam.inviteCode")
		.where("TournamentTeam.id", "=", tournamentTeamId)
		.executeTakeFirst();

	return row?.inviteCode ?? null;
}

/** Chat rooms of the given teams, left out for teams without one (only pickup teams formed via LFG have one). */
export async function findAllChatRoomIdsByIds(tournamentTeamIds: number[]) {
	if (tournamentTeamIds.length === 0) return [];

	return db
		.selectFrom("TournamentTeam")
		.select(["TournamentTeam.id", "TournamentTeam.chatRoomId"])
		.where("TournamentTeam.id", "in", tournamentTeamIds)
		.where("TournamentTeam.chatRoomId", "is not", null)
		.$narrowType<{ chatRoomId: NotNull }>()
		.execute();
}

/** Whether some team of some tournament has this image as its pickup logo; organizers copy those when importing teams. */
export async function isPickupAvatarImgId(imgId: number) {
	const row = await db
		.selectFrom("TournamentTeam")
		.select("TournamentTeam.id")
		.where("TournamentTeam.avatarImgId", "=", imgId)
		.executeTakeFirst();

	return Boolean(row);
}

export function findByInviteCode(inviteCode: string) {
	return db
		.selectFrom("TournamentTeam")
		.select(["TournamentTeam.id", "TournamentTeam.tournamentId"])
		.where("TournamentTeam.inviteCode", "=", inviteCode)
		.executeTakeFirst();
}

/** Map pools of the given tournament teams, keyed by tournament team id. */
export async function findMapPoolsByTeamIds(tournamentTeamIds: number[]) {
	const rows = await db
		.selectFrom("MapPoolMap")
		.select([
			"MapPoolMap.tournamentTeamId",
			"MapPoolMap.stageId",
			"MapPoolMap.mode",
		])
		.where("MapPoolMap.tournamentTeamId", "in", tournamentTeamIds)
		.$narrowType<{ tournamentTeamId: NotNull }>()
		.execute();

	const result = new Map<
		number,
		Array<{ mode: ModeShort; stageId: StageId }>
	>();
	for (const row of rows) {
		const existing = result.get(row.tournamentTeamId);
		if (existing) {
			existing.push({ mode: row.mode, stageId: row.stageId });
		} else {
			result.set(row.tournamentTeamId, [
				{ mode: row.mode, stageId: row.stageId },
			]);
		}
	}

	return result;
}

/** Each team's distinct recently played maps, most recent first, in the order of `teamIds`. */
export async function findRecentlyPlayedMapsByIds({
	teamIds,
	excludeMatchId,
}: {
	teamIds: [number, number];
	/** The match the maps are resolved for, left out so its own played games don't change the map list mid-set. */
	excludeMatchId: number;
}): Promise<[ModeWithStage[], ModeWithStage[]]> {
	const teamOneMaps = await findTeamRecentMaps(teamIds[0], excludeMatchId);
	const teamTwoMaps = await findTeamRecentMaps(teamIds[1], excludeMatchId);

	return [teamOneMaps, teamTwoMaps];
}

/** @returns the members who lose the room when the team is deleted, empty when the team has none. */
/**
 * Gives the team its chat room once it has two members, lasting a week past the tournament's start (two months
 * for a league). Called after members are added.
 * @returns the members who gained the room, empty when none was created.
 */
export async function ensureChatRoom(
	tournamentTeamId: number,
	trx: Transaction<DB>,
): Promise<number[]> {
	const team = await trx
		.selectFrom("TournamentTeam")
		.innerJoin("Tournament", "Tournament.id", "TournamentTeam.tournamentId")
		.innerJoin("CalendarEvent", "CalendarEvent.tournamentId", "Tournament.id")
		.innerJoin(
			"CalendarEventDate",
			"CalendarEventDate.eventId",
			"CalendarEvent.id",
		)
		.select([
			"TournamentTeam.chatRoomId",
			sql<number>`min("CalendarEventDate"."startsAt")`.as("startsAt"),
			sql<number | null>`"Tournament"."settings" ->> 'isLeague'`.as("isLeague"),
		])
		.where("TournamentTeam.id", "=", tournamentTeamId)
		.groupBy("TournamentTeam.id")
		.executeTakeFirstOrThrow();

	if (team.chatRoomId !== null) return [];

	const members = await trx
		.selectFrom("TournamentTeamMember")
		.select("TournamentTeamMember.userId")
		.where("TournamentTeamMember.tournamentTeamId", "=", tournamentTeamId)
		.execute();
	if (members.length < 2) return [];

	const room = await ChatRepository.insertRoom(
		{
			type: "TOURNAMENT_TEAM",
			expiresAt: addDays(
				databaseTimestampToDate(team.startsAt),
				team.isLeague
					? LEAGUE_TEAM_CHAT_ROOM_LIFESPAN_DAYS
					: TEAM_CHAT_ROOM_LIFESPAN_DAYS,
			),
		},
		trx,
	);
	await trx
		.updateTable("TournamentTeam")
		.set({ chatRoomId: room.id })
		.where("TournamentTeam.id", "=", tournamentTeamId)
		.execute();

	return members.map((member) => member.userId);
}

async function chatRoomMemberIds(
	tournamentTeamId: number,
	trx: Transaction<DB>,
): Promise<number[]> {
	const team = await trx
		.selectFrom("TournamentTeam")
		.select("TournamentTeam.chatRoomId")
		.where("TournamentTeam.id", "=", tournamentTeamId)
		.executeTakeFirst();

	if (!team?.chatRoomId) return [];

	const members = await trx
		.selectFrom("TournamentTeamMember")
		.select("TournamentTeamMember.userId")
		.where("TournamentTeamMember.tournamentTeamId", "=", tournamentTeamId)
		.execute();

	return members.map((member) => member.userId);
}

async function setOwner(
	{
		tournamentTeamId,
		newOwnerUserId,
	}: { tournamentTeamId: number; newOwnerUserId: number },
	trx: Transaction<DB>,
) {
	await trx
		.updateTable("TournamentTeamMember")
		.set({ role: "REGULAR" })
		.where("TournamentTeamMember.tournamentTeamId", "=", tournamentTeamId)
		.where("TournamentTeamMember.role", "=", "OWNER")
		.execute();

	await trx
		.updateTable("TournamentTeamMember")
		.set({ role: "OWNER" })
		.where("TournamentTeamMember.tournamentTeamId", "=", tournamentTeamId)
		.where("TournamentTeamMember.userId", "=", newOwnerUserId)
		.execute();
}
