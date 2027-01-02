import { sql, type Transaction, type Updateable } from "kysely";
import { db } from "~/db/sql";
import type { DB, Tables, TablesInsertable } from "~/db/tables";
import { actorId } from "~/features/auth/core/user.server";
import * as BadgeRepository from "~/features/badges/BadgeRepository.server";
import * as BanStatus from "~/features/ban/core/BanStatus";
import * as BuildRepository from "~/features/builds/BuildRepository.server";
import { CANCELED_MATCH_SEASON } from "~/features/mmr/mmr-constants";
import {
	identifierToUserIds,
	userIdsToIdentifier,
} from "~/features/mmr/mmr-utils";
import * as PlusSuggestionRepository from "~/features/plus-suggestions/PlusSuggestionRepository.server";
import * as XRankPlacementRepository from "~/features/top-search/XRankPlacementRepository.server";
import * as TrophyRepository from "~/features/trophies/TrophyRepository.server";
import { invariant } from "~/utils/invariant";
import {
	commonUserSelect,
	isInRoster,
	isMemberOfMatch,
} from "~/utils/kysely.server";
import { toDBBoolean } from "~/utils/sql";

/**
 * For a user switching Discord accounts: moves the new account's data onto the old user and deletes
 * the new one. Resolves to `null` on success, or an error message if validation fails.
 */
export function migrate(args: { newUserId: number; oldUserId: number }) {
	return db.transaction().execute(async (trx) => {
		const error = await validateMigration(trx, args);
		if (error) {
			return error;
		}

		await mergeAccountRows(trx, {
			fromUserId: args.newUserId,
			toUserId: args.oldUserId,
		});

		const deletedUser = await trx
			.deleteFrom("User")
			.where("User.id", "=", args.newUserId)
			.returning("discordId")
			.executeTakeFirstOrThrow();

		await trx
			.updateTable("User")
			.set({ discordId: deletedUser.discordId })
			.where("User.id", "=", args.oldUserId)
			.execute();

		return null;
	});
}

/**
 * For a placeholder player (`User.isPlaceholder`) turning out to be an existing user: moves the placeholder's
 * tournament history (rosters, results, skill and stats) and the private notes written about them onto the user
 * and deletes the placeholder. Skill moves as is, except in a season where the user already has skill of their
 * own, which is kept instead. Resolves to the seasons the placeholder had skill in (their tiers and leaderboards
 * need refreshing), or an error message if validation fails.
 */
export function claimPlaceholder(
	args: ClaimArgs,
): Promise<{ error: string } | { error: null; skillSeasons: number[] }> {
	return db.transaction().execute(async (trx) => {
		const error = await validateClaim(trx, args);
		if (error) {
			return { error };
		}

		const skillSeasons = await placeholderSkillSeasons(trx, args);

		const moveArgs = {
			fromUserId: args.placeholderUserId,
			toUserId: args.userId,
		};
		await moveTournamentHistory(trx, moveArgs);
		await movePrivateNotes(trx, moveArgs);
		await mergeAccountRows(trx, moveArgs);

		await trx
			.deleteFrom("User")
			.where("User.id", "=", args.placeholderUserId)
			.execute();

		return { error: null, skillSeasons };
	});
}

/** The account merge shared by {@link migrate} and {@link claimPlaceholder}: moves one user's rows onto the other, dropping what would collide. */
async function mergeAccountRows(trx: Transaction<DB>, args: MoveArgs) {
	// small data on the new account is dropped so it doesn't block the migration;
	// bigger things (e.g. played tournaments) still fail validation
	await trx
		.deleteFrom("Build")
		.where("ownerId", "=", args.fromUserId)
		.execute();
	await trx
		.deleteFrom("UserFriendCode")
		.where("userId", "=", args.fromUserId)
		.execute();
	await trx
		.deleteFrom("LFGPost")
		.where("authorId", "=", args.fromUserId)
		.execute();
	await trx
		.deleteFrom("BanLog")
		.where("userId", "=", args.fromUserId)
		.execute();

	await moveUnfinishedSendouQHistory(trx, args);
	await moveRows(trx, "UnvalidatedUserSubmittedImage", "submitterUserId", args);
	await moveRows(trx, "ModNote", "userId", args);
	await moveRows(trx, "ModActionLog", "targetUserId", args);
	await moveRows(trx, "ModActionLog", "actorUserId", args);

	// reports between the two merged accounts would become self-reports
	await trx
		.deleteFrom("UserReport")
		.where((eb) =>
			eb.or([
				eb.and([
					eb("reporterUserId", "=", args.fromUserId),
					eb("reportedUserId", "=", args.toUserId),
				]),
				eb.and([
					eb("reporterUserId", "=", args.toUserId),
					eb("reportedUserId", "=", args.fromUserId),
				]),
			]),
		)
		.execute();
	await deleteOlderCollidingUserReports(trx, args, "reporterUserId");
	await deleteOlderCollidingUserReports(trx, args, "reportedUserId");
	await moveRows(trx, "UserReport", "reporterUserId", args);
	await moveRows(trx, "UserReport", "reportedUserId", args);

	// special case: delete same team membership to avoid unique constraint violation
	await trx
		.deleteFrom("AllTeamMember")
		.where("userId", "=", args.toUserId)
		.where("leftAt", "is not", null)
		.where((eb) =>
			eb(
				"AllTeamMember.teamId",
				"in",
				eb
					.selectFrom("AllTeamMember")
					.select("teamId")
					.where("userId", "=", args.fromUserId)
					.where("leftAt", "is", null),
			),
		)
		.execute();

	// delete past team membership data (not user visible)
	await trx
		.deleteFrom("AllTeamMember")
		.where("userId", "=", args.fromUserId)
		.where("leftAt", "is not", null)
		.execute();
	// existing team membership will stay
	await moveRows(trx, "AllTeamMember", "userId", args);
	await moveRows(trx, "TeamMemberStint", "userId", args);

	// if both accounts own the same trophy, drop the migrated account's duplicate rows
	await trx
		.deleteFrom("TrophyOwner")
		.where("userId", "=", args.fromUserId)
		.where((eb) =>
			eb.exists(
				eb
					.selectFrom("TrophyOwner as existing")
					.select("existing.trophyId")
					.where("existing.userId", "=", args.toUserId)
					.whereRef("existing.trophyId", "=", "TrophyOwner.trophyId")
					.whereRef("existing.tournamentId", "=", "TrophyOwner.tournamentId"),
			),
		)
		.execute();
	await deleteColliding(trx, "SpecialTrophyOwner", "trophyId", args);
	await deleteColliding(trx, "PendingTrophyApproval", "pendingTrophyId", args);

	await moveRows(trx, "TrophyOwner", "userId", args);
	await moveRows(trx, "SpecialTrophyOwner", "userId", args);
	await moveRows(trx, "Trophy", "creatorId", args);
	await moveRows(trx, "Trophy", "managerId", args);
	await moveRows(trx, "PendingTrophy", "submitterUserId", args);
	await moveRows(trx, "PendingTrophy", "creatorId", args);
	await moveRows(trx, "PendingTrophy", "managerId", args);
	await moveRows(trx, "PendingTrophy", "declinedByUserId", args);
	await moveRows(trx, "PendingTrophyApproval", "userId", args);

	// a merge is asked for on the helpdesk from the account it deletes
	await moveRows(trx, "HelpdeskPost", "authorId", args);

	await migrateBadges(trx, args);
	await moveRows(trx, "TournamentStreamer", "userId", args);
	await moveRows(trx, "TournamentStreamViewerCount", "userId", args);
}

/** Manual grants of the same badge are merged by summing their counts; other duplicates keep the remaining user's row. */
async function migrateBadges(trx: Transaction<DB>, args: MoveArgs) {
	await deleteColliding(trx, "BadgeManager", "badgeId", args);
	await moveRows(trx, "BadgeManager", "userId", args);

	await trx
		.updateTable("TournamentBadgeOwner")
		.where("userId", "=", args.toUserId)
		.where("tournamentId", "is", null)
		.set((eb) => ({
			count: eb(
				"count",
				"+",
				eb.fn.coalesce(
					eb
						.selectFrom("TournamentBadgeOwner as migrated")
						.select((inner) =>
							inner.fn.sum<number>("migrated.count").as("count"),
						)
						.where("migrated.userId", "=", args.fromUserId)
						.where("migrated.tournamentId", "is", null)
						.whereRef("migrated.badgeId", "=", "TournamentBadgeOwner.badgeId"),
					eb.lit(0),
				),
			),
		}))
		.execute();
	await trx
		.deleteFrom("TournamentBadgeOwner")
		.where("userId", "=", args.fromUserId)
		.where((eb) =>
			eb.exists(
				eb
					.selectFrom("TournamentBadgeOwner as existing")
					.select("existing.badgeId")
					.where("existing.userId", "=", args.toUserId)
					.where((inner) =>
						inner.or([
							inner.and([
								inner("existing.tournamentId", "is", null),
								inner("TournamentBadgeOwner.tournamentId", "is", null),
								inner(
									"existing.badgeId",
									"=",
									inner.ref("TournamentBadgeOwner.badgeId"),
								),
							]),
							inner(
								"existing.tournamentId",
								"=",
								inner.ref("TournamentBadgeOwner.tournamentId"),
							),
						]),
					),
			),
		)
		.execute();
	await moveRows(trx, "TournamentBadgeOwner", "userId", args);

	await moveRows(trx, "Badge", "authorId", args);
}

/** Merging can collide on the one-report-per-pair unique index; the newer report (createdAt, then id) wins. */
function deleteOlderCollidingUserReports(
	trx: Transaction<DB>,
	args: MoveArgs,
	column: "reporterUserId" | "reportedUserId",
) {
	const otherColumn =
		column === "reporterUserId" ? "reportedUserId" : "reporterUserId";

	return trx
		.deleteFrom("UserReport")
		.where(column, "in", [args.fromUserId, args.toUserId])
		.where((eb) =>
			eb.exists(
				eb
					.selectFrom("UserReport as newer")
					.select("newer.id")
					.where(`newer.${column}`, "in", [args.fromUserId, args.toUserId])
					.whereRef(`newer.${otherColumn}`, "=", `UserReport.${otherColumn}`)
					.whereRef("newer.id", "!=", "UserReport.id")
					.where((inner) =>
						inner.or([
							inner("newer.createdAt", ">", inner.ref("UserReport.createdAt")),
							inner.and([
								inner(
									"newer.createdAt",
									"=",
									inner.ref("UserReport.createdAt"),
								),
								inner("newer.id", ">", inner.ref("UserReport.id")),
							]),
						]),
					),
			),
		)
		.execute();
}

async function validateMigration(
	trx: Transaction<DB>,
	args: { newUserId: number; oldUserId: number },
) {
	const newUserTeam = await trx
		.selectFrom("TournamentTeamMember")
		.select(["tournamentTeamId"])
		.where("userId", "=", args.newUserId)
		.executeTakeFirst();

	if (newUserTeam) {
		return "new user is in a tournament team";
	}

	const oldUserCurrentTeam = await trx
		.selectFrom("TeamMember")
		.select(["teamId"])
		.where("userId", "=", args.oldUserId)
		.executeTakeFirst();

	const newUserCurrentTeam = await trx
		.selectFrom("TeamMember")
		.select(["teamId"])
		.where("userId", "=", args.newUserId)
		.executeTakeFirst();

	if (oldUserCurrentTeam && newUserCurrentTeam) {
		return "both old and new user are in teams";
	}

	const newUserFinishedSendouQSet = await trx
		.selectFrom("GroupMember")
		.innerJoin("GroupMatch", (join) => join.on(isMemberOfMatch))
		.innerJoin("Skill", "Skill.groupMatchId", "GroupMatch.id")
		.select("GroupMatch.id")
		.where("GroupMember.userId", "=", args.newUserId)
		.where("Skill.season", "!=", CANCELED_MATCH_SEASON)
		.executeTakeFirst();

	if (newUserFinishedSendouQSet) {
		return "new user has finished SendouQ sets";
	}

	return null;
}

/** Finished sets are rejected by {@link validateMigration}, so only canceled or ongoing ones are left to move. */
async function moveUnfinishedSendouQHistory(
	trx: Transaction<DB>,
	args: MoveArgs,
) {
	await moveRows(trx, "GroupMember", "userId", args);
	await moveRows(trx, "ReportedWeapon", "userId", args);
	await moveRows(trx, "GroupMatchMap", "reportedByUserId", args);
	await moveRows(trx, "GroupMatch", "confirmedByUserId", args);
	await moveRows(trx, "GroupMatch", "cancelRequestedByUserId", args);
	await moveRows(trx, "GroupMatch", "cancelAcceptedByUserId", args);
}

interface ClaimArgs {
	placeholderUserId: number;
	userId: number;
}

async function validateClaim(trx: Transaction<DB>, args: ClaimArgs) {
	const users = await trx
		.selectFrom("User")
		.select(["User.id", "User.isPlaceholder", "User.isFakePlayer"])
		.where("User.id", "in", [args.placeholderUserId, args.userId])
		.execute();
	const placeholder = users.find((row) => row.id === args.placeholderUserId);
	const user = users.find((row) => row.id === args.userId);

	if (!placeholder?.isPlaceholder) {
		return "placeholder is not a player without an account";
	}
	if (placeholder.isFakePlayer) {
		return "placeholder is a fake player of test tournaments";
	}
	if (!user || user.isPlaceholder) {
		return "user claiming it is not a player with an account";
	}

	const placeholderTournamentIds = await playedTournamentIds(
		trx,
		args.placeholderUserId,
	);
	const userTournamentIds = await playedTournamentIds(trx, args.userId);
	if ([...placeholderTournamentIds].some((id) => userTournamentIds.has(id))) {
		return "both played the same tournament";
	}

	return null;
}

async function playedTournamentIds(trx: Transaction<DB>, userId: number) {
	const rows = await trx
		.selectFrom("TournamentTeamMember")
		.innerJoin(
			"TournamentTeam",
			"TournamentTeam.id",
			"TournamentTeamMember.tournamentTeamId",
		)
		.select("TournamentTeam.tournamentId")
		.where("TournamentTeamMember.userId", "=", userId)
		.union(
			trx
				.selectFrom("TournamentResult")
				.select("TournamentResult.tournamentId")
				.where("TournamentResult.userId", "=", userId),
		)
		.execute();

	return new Set(rows.map((row) => row.tournamentId));
}

async function placeholderSkillSeasons(trx: Transaction<DB>, args: ClaimArgs) {
	const rows = await trx
		.selectFrom("Skill")
		.select("Skill.season")
		.where("Skill.userId", "=", args.placeholderUserId)
		.union(
			trx
				.selectFrom("Skill")
				.select("Skill.season")
				.where("Skill.identifier", "is not", null)
				.where((eb) =>
					isInRoster(eb.ref("Skill.identifier"), args.placeholderUserId),
				),
		)
		.execute();

	return rows.map((row) => row.season);
}

/** Notes about the placeholder now are about the user, except where the author already has one about the user (or is the user). */
async function movePrivateNotes(trx: Transaction<DB>, args: MoveArgs) {
	await trx
		.deleteFrom("PrivateUserNote")
		.where("targetId", "=", args.fromUserId)
		.where((eb) =>
			eb.or([
				eb("authorId", "=", args.toUserId),
				eb(
					"authorId",
					"in",
					eb
						.selectFrom("PrivateUserNote as own")
						.select("own.authorId")
						.where("own.targetId", "=", args.toUserId),
				),
			]),
		)
		.execute();
	await moveRows(trx, "PrivateUserNote", "targetId", args);
}

/** The tournament tables {@link mergeAccountRows} leaves alone, as an account being migrated can't have played. */
async function moveTournamentHistory(trx: Transaction<DB>, args: MoveArgs) {
	const replaceId = (userId: number) =>
		userId === args.fromUserId ? args.toUserId : userId;

	const teams = await trx
		.selectFrom("TournamentTeamMember")
		.innerJoin(
			"TournamentTeam",
			"TournamentTeam.id",
			"TournamentTeamMember.tournamentTeamId",
		)
		.innerJoin("Tournament", "Tournament.id", "TournamentTeam.tournamentId")
		.select([
			"TournamentTeam.id",
			"TournamentTeam.activeRosterUserIds",
			"Tournament.id as tournamentId",
			"Tournament.seedingSnapshot",
		])
		.where("TournamentTeamMember.userId", "=", args.fromUserId)
		.execute();
	for (const team of teams) {
		if (team.activeRosterUserIds?.includes(args.fromUserId)) {
			await trx
				.updateTable("TournamentTeam")
				.set({
					activeRosterUserIds: team.activeRosterUserIds.map(replaceId),
				})
				.where("TournamentTeam.id", "=", team.id)
				.execute();
		}
		if (team.seedingSnapshot) {
			await trx
				.updateTable("Tournament")
				.set({
					seedingSnapshot: {
						...team.seedingSnapshot,
						teams: team.seedingSnapshot.teams.map((snapshotTeam) => ({
							...snapshotTeam,
							members: snapshotTeam.members.map((member) => ({
								...member,
								userId: replaceId(member.userId),
							})),
						})),
					},
				})
				.where("Tournament.id", "=", team.tournamentId)
				.execute();
		}
	}

	await moveRows(trx, "TournamentTeamMember", "userId", args);
	await moveRows(trx, "TournamentMatchGameResultParticipant", "userId", args);
	await moveRows(trx, "TournamentResult", "userId", args);
	await moveRows(trx, "TournamentAuditLog", "subjectUserId", args);
	await moveRows(trx, "TournamentAuditLog", "actorUserId", args);

	await moveSkills(trx, args);
}

async function moveSkills(trx: Transaction<DB>, args: MoveArgs) {
	await deleteColliding(trx, "Skill", "season", args);
	await moveRows(trx, "Skill", "userId", args);

	const teamSkills = await trx
		.selectFrom("Skill")
		.select(["Skill.id", "Skill.identifier", "Skill.season"])
		.where("Skill.identifier", "is not", null)
		.where((eb) => isInRoster(eb.ref("Skill.identifier"), args.fromUserId))
		.execute();
	for (const teamSkill of teamSkills) {
		invariant(teamSkill.identifier, "Team skill without an identifier");
		const identifier = userIdsToIdentifier(
			identifierToUserIds(teamSkill.identifier).map((userId) =>
				userId === args.fromUserId ? args.toUserId : userId,
			),
		);

		const ownTeamSkill = await trx
			.selectFrom("Skill")
			.select("Skill.id")
			.where("Skill.identifier", "=", identifier)
			.where("Skill.season", "=", teamSkill.season)
			.executeTakeFirst();
		if (ownTeamSkill) {
			await trx
				.deleteFrom("Skill")
				.where("Skill.id", "=", teamSkill.id)
				.execute();
			continue;
		}

		await trx
			.updateTable("Skill")
			.set({ identifier })
			.where("Skill.id", "=", teamSkill.id)
			.execute();
	}

	// SeedingSkill replaces on conflict, which would overwrite the user's own
	await deleteColliding(trx, "SeedingSkill", "type", args);
	await moveRows(trx, "SeedingSkill", "userId", args);
}

interface MoveArgs {
	fromUserId: number;
	toUserId: number;
}

type UserIdColumn<Table extends keyof DB> = {
	[Column in keyof Updateable<DB[Table]> &
		`${string}Id`]: number extends Updateable<DB[Table]>[Column]
		? Column
		: never;
}[keyof Updateable<DB[Table]> & `${string}Id`];

function moveRows<Table extends keyof DB>(
	trx: Transaction<DB>,
	table: Table,
	column: UserIdColumn<Table>,
	args: MoveArgs,
) {
	return sql`update ${sql.table(table)} set ${sql.ref(column)} = ${args.toUserId} where ${sql.ref(column)} = ${args.fromUserId}`.execute(
		trx,
	);
}

/** Deletes the one user's rows that can't be moved as the other has a row with the same value in the column. */
function deleteColliding(
	trx: Transaction<DB>,
	...[table, column, args]:
		| [table: "BadgeManager", column: "badgeId", args: MoveArgs]
		| [
				table: "PendingTrophyApproval",
				column: "pendingTrophyId",
				args: MoveArgs,
		  ]
		| [table: "SeedingSkill", column: "type", args: MoveArgs]
		| [table: "Skill", column: "season", args: MoveArgs]
		| [table: "SpecialTrophyOwner", column: "trophyId", args: MoveArgs]
) {
	return trx
		.deleteFrom(table)
		.where("userId", "=", args.fromUserId)
		.where(column, "in", (eb) =>
			eb.selectFrom(table).select(column).where("userId", "=", args.toUserId),
		)
		.execute();
}

/** Replaces every `PlusTier` row, also refreshing the build sort values derived from them and dropping suggestions of the upcoming voting the new tiers made stale. */
export function replacePlusTiers(
	plusTiers: Array<{ userId: number; plusTier: number }>,
) {
	invariant(plusTiers.length > 0, "plusTiers must not be empty");

	return db.transaction().execute(async (trx) => {
		// biome-ignore lint/plugin: replaces every tier with the given ones
		await trx.deleteFrom("PlusTier").execute();
		await trx
			.insertInto("PlusTier")
			.values(
				plusTiers.map(({ plusTier, userId }) => ({ userId, tier: plusTier })),
			)
			.execute();

		await PlusSuggestionRepository.deleteAllOfMembersBeforeVoting(trx);
		await BuildRepository.recalculateAllSortValues(undefined, trx);
	});
}

export function makeVideoAdderByUserId(userId: number) {
	return updateUser(userId, { isVideoAdder: 1 });
}

export function makeArtistByUserId(userId: number) {
	return updateUser(userId, { isArtist: 1 });
}

export function makeTournamentOrganizerByUserId(userId: number) {
	return updateUser(userId, { isTournamentOrganizer: 1 });
}

export function makeApiAccesserByUserId(userId: number) {
	return updateUser(userId, { isApiAccesser: 1 });
}

export function makePublicMapNoteAdderByUserId(userId: number) {
	return updateUser(userId, { isPublicMapNoteAdder: 1 });
}

export async function linkUserAndPlayer({
	userId,
	playerId,
}: {
	userId: number;
	playerId: number;
}) {
	const previousUserId = (
		await db
			.selectFrom("SplatoonPlayer")
			.select("userId")
			.where("id", "=", playerId)
			.executeTakeFirst()
	)?.userId;

	await db
		.updateTable("SplatoonPlayer")
		.set({ userId: null })
		.where("SplatoonPlayer.userId", "=", userId)
		.execute();

	await db
		.updateTable("SplatoonPlayer")
		.set({ userId })
		.where("SplatoonPlayer.id", "=", playerId)
		.execute();

	await BadgeRepository.syncXPBadges();
	await TrophyRepository.syncSpecialTrophies();

	await BuildRepository.recalculateAllSortValues(userId);
	await XRankPlacementRepository.refreshTenStarWeapons(userId);

	if (previousUserId && previousUserId !== userId) {
		await BuildRepository.recalculateAllSortValues(previousUserId);
		await XRankPlacementRepository.refreshTenStarWeapons(previousUserId);
	}
}

export async function forcePatron(args: {
	id: number;
	patronTier: Tables["User"]["patronTier"];
	patronStartedAt: Temporal.Instant;
	patronExpiresAt: Temporal.Instant;
}) {
	await updateUser(args.id, {
		patronTier: args.patronTier,
		patronStartedAt: args.patronStartedAt,
		patronExpiresAt: args.patronExpiresAt,
	});
}

/** The users with a ban, one that has ended included, by user id. `isBannedByStaff` tells a ban staff gave from an automatic one. */
export async function findAllBannedUsers() {
	const rows = await db
		.selectFrom("User")
		.leftJoin("BanLog as LatestLog", (join) =>
			join.on("LatestLog.id", "=", (eb) =>
				eb
					.selectFrom("BanLog")
					.select("BanLog.id")
					.whereRef("BanLog.userId", "=", "User.id")
					.orderBy("BanLog.createdAt", "desc")
					.orderBy("BanLog.id", "desc")
					.limit(1),
			),
		)
		.select([
			"User.id as userId",
			"User.isBannedPermanently",
			"User.bannedUntil",
			"User.bannedReason",
			"User.isHelpdeskRevoked",
			"LatestLog.isBannedPermanently as loggedPermanently",
			"LatestLog.bannedUntil as loggedUntil",
		])
		.where((eb) =>
			eb.or([
				eb("User.isBannedPermanently", "=", 1),
				eb("User.bannedUntil", "is not", null),
			]),
		)
		.execute();

	return new Map(
		rows.map(({ loggedPermanently, loggedUntil, ...row }) => [
			row.userId,
			{
				...row,
				isBannedByStaff:
					loggedPermanently !== null &&
					BanStatus.sourceLogOf(row, {
						isBannedPermanently: loggedPermanently,
						bannedUntil: loggedUntil,
					}) !== null,
			},
		]),
	);
}

/**
 * Bans the user, logging it unless it's an automatic ban. Revokes their API tokens. A new ban starts its
 * `bannedAt` and gives back the helpdesk access staff revoked during an earlier one, changing an ongoing ban
 * keeps both.
 */
export function banUser({
	userId,
	bannedUntil,
	bannedReason,
	bannedByUserId,
}: {
	userId: number;
	/** `null` for a ban without an end. */
	bannedUntil: Temporal.Instant | null;
	bannedReason: string | null;
	/** null means an automatic ban. */
	bannedByUserId: number | null;
}) {
	return db.transaction().execute(async (trx) => {
		const banArgs = {
			isBannedPermanently: toDBBoolean(bannedUntil === null),
			bannedUntil,
			bannedReason,
		};

		const current = await trx
			.selectFrom("User")
			.select(["User.isBannedPermanently", "User.bannedUntil"])
			.where("User.id", "=", userId)
			.executeTakeFirst();

		await trx
			.updateTable("User")
			.set({
				...banArgs,
				...(BanStatus.isActive(current)
					? {}
					: {
							bannedAt: Temporal.Now.instant(),
							isHelpdeskRevoked: 0,
						}),
			})
			.where("User.id", "=", userId)
			.execute();

		if (typeof bannedByUserId === "number") {
			await trx
				.insertInto("BanLog")
				.values({
					...banArgs,
					userId,
					bannedByUserId,
				})
				.execute();
		}

		await trx.deleteFrom("ApiToken").where("userId", "=", userId).execute();
	});
}

export function unbanUser({
	userId,
	unbannedByUserId,
}: {
	userId: number;
	unbannedByUserId: number;
}) {
	return db.transaction().execute(async (trx) => {
		const banArgs = {
			isBannedPermanently: 0 as const,
			bannedUntil: null,
			bannedReason: null,
		};

		await trx
			.updateTable("User")
			.set({ ...banArgs, bannedAt: null })
			.where("User.id", "=", userId)
			.execute();

		await trx
			.insertInto("BanLog")
			.values({
				...banArgs,
				userId,
				bannedByUserId: unbannedByUserId,
			})
			.execute();
	});
}

/** The user's ban as `User` holds it, with the latest ban or unban staff logged for them and who logged it. */
export async function findBanByUserId(userId: number) {
	const user = await db
		.selectFrom("User")
		.select([
			"User.isBannedPermanently",
			"User.bannedUntil",
			"User.bannedReason",
			"User.bannedAt",
		])
		.where("User.id", "=", userId)
		.executeTakeFirst();
	if (!user) return null;

	const latestLog = await db
		.selectFrom("BanLog")
		.innerJoin("User", "User.id", "BanLog.bannedByUserId")
		.select((eb) => [
			"BanLog.isBannedPermanently",
			"BanLog.bannedUntil",
			...commonUserSelect(eb),
		])
		.where("BanLog.userId", "=", userId)
		.orderBy("BanLog.createdAt", "desc")
		.orderBy("BanLog.id", "desc")
		.executeTakeFirst();
	if (!latestLog) return { ...user, latestLog: null };

	const { isBannedPermanently, bannedUntil, ...bannedBy } = latestLog;

	return {
		...user,
		latestLog: { isBannedPermanently, bannedUntil, bannedBy },
	};
}

/** Takes away a banned user's access to the site helpdesk for the rest of their ban. */
export function revokeHelpdeskAccess(userId: number) {
	return updateUser(userId, { isHelpdeskRevoked: 1 });
}

export function addModNote(
	args: Omit<TablesInsertable["ModNote"], "authorId">,
) {
	return db
		.insertInto("ModNote")
		.values({ ...args, authorId: actorId() })
		.execute();
}

export function findModNoteById(id: number) {
	return db
		.selectFrom("ModNote")
		.selectAll()
		.where("ModNote.id", "=", id)
		.executeTakeFirst();
}

export function deleteModNote(id: number) {
	return db
		.updateTable("ModNote")
		.set({ isDeleted: 1 })
		.where("ModNote.id", "=", id)
		.execute();
}

function updateUser(id: number, values: Updateable<DB["User"]>) {
	return db.updateTable("User").set(values).where("User.id", "=", id).execute();
}
