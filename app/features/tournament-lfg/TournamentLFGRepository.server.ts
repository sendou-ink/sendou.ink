import { type ExpressionBuilder, sql, type Transaction } from "kysely";
import { db } from "~/db/sql";
import type { DB, Tables } from "~/db/tables";
import { actorId } from "~/features/auth/core/user.server";
import * as TournamentTeamRepository from "~/features/tournament/TournamentTeamRepository.server";
import { databaseTimestampNow } from "~/utils/dates";
import { shortNanoid } from "~/utils/id";
import { invariant } from "~/utils/invariant";
import {
	calendarEventStartTime,
	commonUserMembersAgg,
	concatUserSubmittedImagePrefix,
	matchProfileWeapons,
	tournamentLogoWithDefault,
} from "~/utils/kysely.server";
import {
	errorIsSqliteForeignKeyConstraintFailure,
	toDBBoolean,
} from "~/utils/sql";
import { randomTeamName } from "~/utils/team-name";

/**
 * Puts a registered team in the queue to look for more members, giving it a chat room once it has two members.
 * @returns user ids whose chat room set changed, for `notifyRoomsChanged`.
 */
export function startLooking(args: { teamId: number }): Promise<number[]> {
	return db.transaction().execute(async (trx) => {
		await trx
			.updateTable("TournamentTeam")
			.set({ isLooking: 1 })
			.where("id", "=", args.teamId)
			.execute();

		return TournamentTeamRepository.ensureChatRoom(args.teamId, trx);
	});
}

type CreatePlaceholderTeamArgs = {
	tournamentId: number;
	userId: number;
	isStayAsSub?: boolean;
	lfgNote?: string;
};
/** Puts a player without a team in the queue as a placeholder team of their own. */
export function insertPlaceholderTeam(args: CreatePlaceholderTeamArgs) {
	return db.transaction().execute((trx) => insertPlaceholderTeamTrx(args, trx));
}

/**
 * Adds the user's sub post, a placeholder that stays as sub. Replaces the placeholder left over from them looking for a
 * team without staying as sub while registration was open, so the user keeps a single placeholder.
 */
export function insertSubPost(
	args: Omit<CreatePlaceholderTeamArgs, "isStayAsSub">,
) {
	return db.transaction().execute(async (trx) => {
		await trx
			.deleteFrom("TournamentTeam")
			.where("TournamentTeam.tournamentId", "=", args.tournamentId)
			.where("TournamentTeam.isPlaceholder", "=", 1)
			.where("TournamentTeam.id", "in", (eb) =>
				eb
					.selectFrom("TournamentTeamMember")
					.select("TournamentTeamMember.tournamentTeamId")
					.where("TournamentTeamMember.userId", "=", args.userId),
			)
			.execute();

		return insertPlaceholderTeamTrx({ ...args, isStayAsSub: true }, trx);
	});
}

/**
 * Groups in the tournament's queue, placeholders and registered teams looking for more members alike. The owner and
 * managers of a group handle its invitations and take it out of the queue, only the owner its members' roles and its
 * note.
 */
export async function findLookingTeamsByTournamentId(tournamentId: number) {
	const rows = await db
		.selectFrom("TournamentTeam")
		.innerJoin(
			"TournamentTeamMember",
			"TournamentTeamMember.tournamentTeamId",
			"TournamentTeam.id",
		)
		.innerJoin("User", "User.id", "TournamentTeamMember.userId")
		.leftJoin("PlusTier", "PlusTier.userId", "User.id")
		.leftJoin(
			"UserSubmittedImage",
			"UserSubmittedImage.id",
			"TournamentTeam.avatarImgId",
		)
		.select(({ eb }) => [
			"TournamentTeam.id",
			"TournamentTeam.isPlaceholder",
			"TournamentTeam.lfgNote as note",
			"TournamentTeam.name as teamName",
			concatUserSubmittedImagePrefix(eb.ref("UserSubmittedImage.url")).as(
				"teamAvatarUrl",
			),
			lfgMembersAgg(eb).as("members"),
		])
		.where("TournamentTeam.tournamentId", "=", tournamentId)
		.where("TournamentTeam.isLooking", "=", 1)
		.groupBy("TournamentTeam.id")
		.execute();

	return rows.map((row) => {
		const ownerIds = row.members
			.filter((member) => member.role === "OWNER")
			.map((member) => member.id);
		const managerIds = row.members
			.filter((member) => member.role !== "REGULAR")
			.map((member) => member.id);

		return {
			...row,
			permissions: {
				MANAGE_INVITATIONS: managerIds,
				MANAGE_ROLES: ownerIds,
				EDIT_NOTE: ownerIds,
				STOP_LOOKING: managerIds,
			},
		};
	});
}

/**
 * Sub posts of the tournament, listed once registration has closed: teams of one whose player stays as sub, placeholders
 * and registered teams alike.
 */
export async function findSubGroups(tournamentId: number) {
	const rows = await db
		.selectFrom("TournamentTeam")
		.innerJoin(
			"TournamentTeamMember",
			"TournamentTeamMember.tournamentTeamId",
			"TournamentTeam.id",
		)
		.innerJoin("User", "User.id", "TournamentTeamMember.userId")
		.leftJoin("PlusTier", "PlusTier.userId", "User.id")
		.select(({ eb }) => [
			"TournamentTeam.id",
			"TournamentTeam.lfgNote as message",
			lfgMembersAgg(eb).as("members"),
		])
		.where("TournamentTeam.tournamentId", "=", tournamentId)
		.where(isOnSubListFilter)
		.groupBy("TournamentTeam.id")
		.execute();

	return rows;
}

/** Is the user on the tournament's sub list, the one {@link findSubGroups} lists? */
export async function isOnSubList({
	tournamentId,
	userId,
}: {
	tournamentId: number;
	userId: number;
}) {
	const row = await db
		.selectFrom("TournamentTeamMember")
		.innerJoin(
			"TournamentTeam",
			"TournamentTeam.id",
			"TournamentTeamMember.tournamentTeamId",
		)
		.select("TournamentTeamMember.userId")
		.where("TournamentTeam.tournamentId", "=", tournamentId)
		.where("TournamentTeamMember.userId", "=", userId)
		.where(isOnSubListFilter)
		.executeTakeFirst();

	return Boolean(row);
}

/**
 * Moves the members of `otherTeamId` to `survivingTeamId` (its owner becoming a manager) and deletes the other team. The
 * merged team is a registered one, leaving the queue once full. Clears the likes of the surviving team.
 * @returns user ids whose chat room set changed, for `notifyRoomsChanged`.
 */
export function mergeTeams({
	survivingTeamId,
	otherTeamId,
	maxGroupSize,
	requireInGameNames,
}: {
	survivingTeamId: number;
	otherTeamId: number;
	maxGroupSize: number;
	/** Fills the in-game name of members who don't have one yet, as registering does. */
	requireInGameNames: boolean;
}): Promise<number[]> {
	return db.transaction().execute(async (trx) => {
		const otherMembers = await trx
			.selectFrom("TournamentTeamMember")
			.select(["TournamentTeamMember.userId", "TournamentTeamMember.role"])
			.where("TournamentTeamMember.tournamentTeamId", "=", otherTeamId)
			.execute();

		for (const member of otherMembers) {
			await trx
				.updateTable("TournamentTeamMember")
				.set({
					role: member.role === "OWNER" ? "MANAGER" : member.role,
					tournamentTeamId: survivingTeamId,
					// reset so the merged-in members sort after the surviving team's original members
					createdAt: databaseTimestampNow(),
				})
				.where("TournamentTeamMember.tournamentTeamId", "=", otherTeamId)
				.where("TournamentTeamMember.userId", "=", member.userId)
				.execute();
		}

		if (requireInGameNames) {
			await trx
				.updateTable("TournamentTeamMember")
				.set((eb) => ({
					inGameName: eb
						.selectFrom("User")
						.select("User.inGameName")
						.whereRef("User.id", "=", "TournamentTeamMember.userId"),
				}))
				.where("TournamentTeamMember.tournamentTeamId", "=", survivingTeamId)
				.where("TournamentTeamMember.inGameName", "is", null)
				.execute();
		}

		await deleteLikesByTeamId(survivingTeamId, trx);

		await trx
			.deleteFrom("TournamentTeam")
			.where("TournamentTeam.id", "=", otherTeamId)
			.execute();

		const memberUserIds = await findMemberUserIds(survivingTeamId, trx);

		invariant(
			memberUserIds.length <= maxGroupSize,
			"Group has too many members after merge",
		);

		const isFull = memberUserIds.length >= maxGroupSize;

		await trx
			.updateTable("TournamentTeam")
			.set({
				isLooking: isFull ? 0 : undefined,
				isPlaceholder: 0,
			})
			.where("id", "=", survivingTeamId)
			.execute();

		// as when leaving the queue, so no one is listed as a sub should the team shrink back to one member
		if (isFull) {
			await trx
				.updateTable("TournamentTeamMember")
				.set({ isStayAsSub: 0 })
				.where("tournamentTeamId", "=", survivingTeamId)
				.execute();
		}

		await TournamentTeamRepository.ensureChatRoom(survivingTeamId, trx);

		// merged-in members lost their old room or gained the surviving team's, which may itself be new
		return memberUserIds;
	});
}

/** One group inviting another, a no-op when already invited or when either has left the queue since. */
export async function insertLike({
	likerTeamId,
	targetTeamId,
}: {
	likerTeamId: number;
	targetTeamId: number;
}) {
	try {
		await db
			.insertInto("TournamentLFGLike")
			.values({ likerTeamId, targetTeamId })
			.onConflict((oc) =>
				oc.columns(["likerTeamId", "targetTeamId"]).doNothing(),
			)
			.execute();
	} catch (error) {
		if (errorIsSqliteForeignKeyConstraintFailure(error)) {
			return;
		}
		throw error;
	}
}

/** Withdraws an invitation. */
export function deleteLike({
	likerTeamId,
	targetTeamId,
}: {
	likerTeamId: number;
	targetTeamId: number;
}) {
	return db
		.deleteFrom("TournamentLFGLike")
		.where("likerTeamId", "=", likerTeamId)
		.where("targetTeamId", "=", targetTeamId)
		.execute();
}

/** Invitations the group has given and received, each as the id of the other group. */
export async function findAllLikesByTeamId(teamId: number) {
	const rows = await db
		.selectFrom("TournamentLFGLike")
		.select(["TournamentLFGLike.likerTeamId", "TournamentLFGLike.targetTeamId"])
		.where((eb) =>
			eb.or([
				eb("TournamentLFGLike.likerTeamId", "=", teamId),
				eb("TournamentLFGLike.targetTeamId", "=", teamId),
			]),
		)
		.execute();

	return {
		given: rows
			.filter((row) => row.likerTeamId === teamId)
			.map((row) => ({ teamId: row.targetTeamId })),
		received: rows
			.filter((row) => row.targetTeamId === teamId)
			.map((row) => ({ teamId: row.likerTeamId })),
	};
}

/** Sets the note shown on the group's card, `null` to remove it. */
export function updateTeamNote({
	teamId,
	value,
}: {
	teamId: number;
	value: string | null;
}) {
	return db
		.updateTable("TournamentTeam")
		.set({ lfgNote: value })
		.where("id", "=", teamId)
		.execute();
}

/** Makes a member of the group a manager or a regular member. @throws if `role` is `OWNER`. */
export function updateMemberRole({
	userId,
	teamId,
	role,
}: {
	userId: number;
	teamId: number;
	role: Tables["TournamentTeamMember"]["role"];
}) {
	if (role === "OWNER") {
		throw new Error("Can't set role to OWNER with this function");
	}

	return db
		.updateTable("TournamentTeamMember")
		.set({ role })
		.where("userId", "=", userId)
		.where("tournamentTeamId", "=", teamId)
		.execute();
}

/** Sets whether the acting user stays as sub if their group finds no members before registration closes. */
export function updateOwnStayAsSub({
	teamId,
	value,
}: {
	teamId: number;
	value: boolean;
}) {
	return db
		.updateTable("TournamentTeamMember")
		.set({ isStayAsSub: toDBBoolean(value) })
		.where("tournamentTeamId", "=", teamId)
		.where("userId", "=", actorId())
		.execute();
}

/**
 * Takes the user's group out of the queue: a placeholder (sub posts included) is deleted, a registered team (a team of
 * one's sub post included) only stops looking, losing its likes and its members' stay as sub preference.
 * @returns user ids whose chat room set changed, for `notifyRoomsChanged`.
 */
export function leaveLfg({
	userId,
	tournamentId,
}: {
	userId: number;
	tournamentId: number;
}): Promise<number[]> {
	return db.transaction().execute(async (trx) => {
		const userTeam = await trx
			.selectFrom("TournamentTeamMember")
			.innerJoin(
				"TournamentTeam",
				"TournamentTeam.id",
				"TournamentTeamMember.tournamentTeamId",
			)
			.select([
				"TournamentTeamMember.tournamentTeamId",
				"TournamentTeam.isPlaceholder",
				"TournamentTeam.chatRoomId",
			])
			.where("TournamentTeamMember.userId", "=", userId)
			.where("TournamentTeam.tournamentId", "=", tournamentId)
			// starting a bracket clears isLooking, also from sub posts
			.where((eb) =>
				eb.or([
					eb("TournamentTeam.isLooking", "=", 1),
					eb("TournamentTeam.isPlaceholder", "=", 1),
					eb("TournamentTeamMember.isStayAsSub", "=", 1),
				]),
			)
			.executeTakeFirst();

		if (!userTeam) return [];

		if (!userTeam.isPlaceholder) {
			await stopLookingTrx(userTeam.tournamentTeamId, trx);
			return [];
		}

		const memberUserIds = userTeam.chatRoomId
			? await findMemberUserIds(userTeam.tournamentTeamId, trx)
			: [];

		await trx
			.deleteFrom("TournamentTeam")
			.where("id", "=", userTeam.tournamentTeamId)
			.execute();

		return memberUserIds;
	});
}

/** A member staying as sub on a team of their own, what puts them on the sub list. */
function isOnSubListFilter(
	eb: ExpressionBuilder<DB, "TournamentTeam" | "TournamentTeamMember">,
) {
	return eb.and([
		eb("TournamentTeamMember.isStayAsSub", "=", 1),
		eb(
			eb
				.selectFrom("TournamentTeamMember as TeamMember")
				.select((countEb) => countEb.fn.countAll().as("count"))
				.whereRef("TeamMember.tournamentTeamId", "=", "TournamentTeam.id"),
			"=",
			1,
		),
	]);
}

function lfgMembersAgg(
	eb: ExpressionBuilder<DB, "User" | "TournamentTeamMember" | "PlusTier">,
) {
	return commonUserMembersAgg(eb, {
		languages: eb.ref("User.languages"),
		vc: eb.ref("User.vc"),
		role: eb.ref("TournamentTeamMember.role"),
		isStayAsSub: eb.ref("TournamentTeamMember.isStayAsSub"),
		weapons: matchProfileWeapons(eb),
		// both callers left join PlusTier which the signature can't express
		plusTier: eb.ref("PlusTier.tier").$castTo<number | null>(),
	});
}

async function insertPlaceholderTeamTrx(
	args: CreatePlaceholderTeamArgs,
	trx: Transaction<DB>,
) {
	const createdTeam = await trx
		.insertInto("TournamentTeam")
		.values({
			tournamentId: args.tournamentId,
			name: randomTeamName(),
			inviteCode: shortNanoid(),
			isPlaceholder: 1,
			isLooking: 1,
			lfgNote: args.lfgNote ?? null,
		})
		.returning("id")
		.executeTakeFirstOrThrow();

	await trx
		.insertInto("TournamentTeamMember")
		.values({
			tournamentTeamId: createdTeam.id,
			userId: args.userId,
			role: "OWNER",
			isStayAsSub: toDBBoolean(args.isStayAsSub ?? false),
		})
		.execute();

	return createdTeam;
}

/** Takes a registered team out of the queue once its roster has reached `maxMembers`, e.g. after players joined it by its invite link. */
export function stopLookingIfFull({
	teamId,
	maxMembers,
}: {
	teamId: number;
	maxMembers: number;
}) {
	return db.transaction().execute(async (trx) => {
		const team = await trx
			.selectFrom("TournamentTeam")
			.select("TournamentTeam.isLooking")
			.where("TournamentTeam.id", "=", teamId)
			.where("TournamentTeam.isPlaceholder", "=", 0)
			.executeTakeFirst();
		if (!team?.isLooking) return;

		const memberUserIds = await findMemberUserIds(teamId, trx);
		if (memberUserIds.length < maxMembers) return;

		await stopLookingTrx(teamId, trx);
	});
}

async function stopLookingTrx(teamId: number, trx: Transaction<DB>) {
	await trx
		.updateTable("TournamentTeam")
		.set({ isLooking: 0 })
		.where("id", "=", teamId)
		.execute();
	await trx
		.updateTable("TournamentTeamMember")
		.set({ isStayAsSub: 0 })
		.where("tournamentTeamId", "=", teamId)
		.execute();
	await deleteLikesByTeamId(teamId, trx);
}

function deleteLikesByTeamId(teamId: number, trx: Transaction<DB>) {
	return trx
		.deleteFrom("TournamentLFGLike")
		.where((eb) =>
			eb.or([
				eb("TournamentLFGLike.likerTeamId", "=", teamId),
				eb("TournamentLFGLike.targetTeamId", "=", teamId),
			]),
		)
		.execute();
}

async function findMemberUserIds(
	teamId: number,
	trx: Transaction<DB>,
): Promise<number[]> {
	const members = await trx
		.selectFrom("TournamentTeamMember")
		.select("TournamentTeamMember.userId")
		.where("TournamentTeamMember.tournamentTeamId", "=", teamId)
		.execute();

	return members.map((member) => member.userId);
}

/**
 * Tournaments whose first day starts in the window that take players through their LFG until the start: registration
 * open until then, LFG enabled, not invitational, with at least one group looking (`lookingPlayerCount` counts their
 * players). Hidden, test, draft and league tournaments and ones the user is registered to are left out. Soonest start first.
 */
export function findAllOpenLfgStartingBetween({
	userId,
	startsAfter,
	startsBefore,
	limit,
}: {
	userId: number;
	startsAfter: number;
	startsBefore: number;
	limit: number;
}) {
	const setting = (key: string) =>
		sql<number | null>`json_extract("Tournament"."settings", ${`$.${key}`})`;
	const lookingPlayerCount = (eb: ExpressionBuilder<DB, "Tournament">) =>
		eb
			.selectFrom("TournamentTeamMember")
			.innerJoin(
				"TournamentTeam",
				"TournamentTeam.id",
				"TournamentTeamMember.tournamentTeamId",
			)
			.select((innerEb) => innerEb.fn.countAll<number>().as("count"))
			.whereRef("TournamentTeam.tournamentId", "=", "Tournament.id")
			.where("TournamentTeam.isLooking", "=", 1);

	return db
		.selectFrom("Tournament")
		.innerJoin("CalendarEvent", "CalendarEvent.tournamentId", "Tournament.id")
		.innerJoin(
			"CalendarEventDate",
			"CalendarEventDate.eventId",
			"CalendarEvent.id",
		)
		.select((eb) => [
			"Tournament.id",
			"CalendarEvent.name",
			"CalendarEventDate.startsAt",
			tournamentLogoWithDefault(eb).as("logoUrl"),
			lookingPlayerCount(eb).$asScalar().$notNull().as("lookingPlayerCount"),
		])
		.where("CalendarEventDate.startsAt", ">", startsAfter)
		.where("CalendarEventDate.startsAt", "<=", startsBefore)
		.where("CalendarEventDate.startsAt", "=", (eb) =>
			calendarEventStartTime(eb),
		)
		.where("CalendarEvent.hidden", "=", 0)
		.where("Tournament.isFinalized", "=", 0)
		.where(setting("isTest"), "is not", 1)
		.where(setting("isDraft"), "is not", 1)
		.where(setting("isLeague"), "is not", 1)
		.where(setting("isInvitational"), "is not", 1)
		.where(setting("enableSubs"), "is not", 0)
		.where((eb) =>
			eb.or([
				eb(setting("regClosesAt"), "is", null),
				eb(setting("regClosesAt"), "=", eb.ref("CalendarEventDate.startsAt")),
			]),
		)
		.where((eb) => eb(lookingPlayerCount(eb), ">", 0))
		.where((eb) =>
			eb.not(
				eb.exists(
					eb
						.selectFrom("TournamentTeamMember")
						.innerJoin(
							"TournamentTeam",
							"TournamentTeam.id",
							"TournamentTeamMember.tournamentTeamId",
						)
						.select("TournamentTeamMember.userId")
						.whereRef("TournamentTeam.tournamentId", "=", "Tournament.id")
						.where("TournamentTeam.isPlaceholder", "=", 0)
						.where("TournamentTeamMember.userId", "=", userId),
				),
			),
		)
		.orderBy("CalendarEventDate.startsAt", "asc")
		.limit(limit)
		.execute();
}
