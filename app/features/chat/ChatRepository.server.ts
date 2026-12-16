import { subDays, subHours } from "date-fns";
import type { ExpressionBuilder, SqlBool, Transaction } from "kysely";
import { sql } from "kysely";
import * as R from "remeda";
import { precompileSelect } from "~/db/precompiled-select";
import { db } from "~/db/sql";
import type { DB, Tables, TablesInsertable } from "~/db/tables";
import { HELPDESK_POST } from "~/features/helpdesk/helpdesk-constants";
import { databaseTimestampNow, dateToDatabaseTimestamp } from "~/utils/dates";
import { shortNanoid } from "~/utils/id";
import {
	commonUserSelect,
	jsonObjectFrom,
	userChatNameHue,
} from "~/utils/kysely.server";
import { toDBBoolean } from "~/utils/sql";
import * as ChatCustomImageRepository from "./ChatCustomImageRepository.server";
import type { ChatRoomType, SystemMessageType } from "./chat-types";

const MESSAGES_DEFAULT_LIMIT = 500;

/**
 * How far back the room list looks for SendouQ memberships: an unmatched group goes inactive
 * after an hour and a match room lives a day, so no open room hangs off an older membership.
 * Keeps a veteran's thousands of past groups out of the lookup — raise rather than let a room vanish.
 */
const SQ_MEMBERSHIP_LOOKBACK_HOURS = 72;

/** Chat rooms by id. */
export async function findAllRoomsByIds(roomIds: number[]) {
	if (roomIds.length === 0) return [];

	return db
		.selectFrom("ChatRoom")
		.selectAll()
		.where("ChatRoom.id", "in", roomIds)
		.execute();
}

interface OpenRoomParams {
	userId: number;
	now: number;
	/** SendouQ memberships older than this have no open room left. */
	joinedSince: number;
	/** Helpdesk posts resolved before this have left the requester's sidebar. */
	helpdeskResolvedSince: number;
	/** So have the unresolved ones filed before this. */
	helpdeskFiledSince: number;
}

// the opponent ids live in JSON, and only a list of team ids (not a subquery over the
// memberships) gets the expression indexes over them picked, so they are fetched first
const userTournamentTeamIdsQuery = precompileSelect(
	({ userId }: OpenRoomParams) =>
		db
			.selectFrom("TournamentTeamMember")
			.select("TournamentTeamMember.tournamentTeamId")
			.where("TournamentTeamMember.userId", "=", userId),
);

// one JSON parameter instead of a placeholder per team keeps the SQL the same for every user
const tournamentMatchRoomsQuery = (column: "opponentOne" | "opponentTwo") =>
	precompileSelect(
		({ now, teamIdsJson }: OpenRoomParams & { teamIdsJson: string }) =>
			db
				.selectFrom("TournamentMatch")
				.select("TournamentMatch.chatRoomId as id")
				.where(
					opponentTeamId(column),
					"in",
					sql<number>`(select "value" from json_each(${teamIdsJson}))`,
				)
				// only the matches with a room are in the opponent + room indexes
				.where("TournamentMatch.chatRoomId", "is not", null)
				.where(isOpenRoom("TournamentMatch.chatRoomId", now)),
	);

// a column per query so each opponent's expression index is used directly,
// mirroring the alpha/bravo split of the SendouQ match rooms
const tournamentMatchRoomQueries = [
	tournamentMatchRoomsQuery("opponentOne"),
	tournamentMatchRoomsQuery("opponentTwo"),
];

const openRoomQueries = [
	precompileSelect(({ userId, now, joinedSince }: OpenRoomParams) =>
		db
			.selectFrom("GroupMember")
			.innerJoin("Group", "Group.id", "GroupMember.groupId")
			.select("Group.chatRoomId as id")
			.where("GroupMember.userId", "=", userId)
			.where("GroupMember.createdAt", ">", joinedSince)
			.where(isOpenRoom("Group.chatRoomId", now)),
	),
	// a side per query so both group id indexes are used, which an `or` denies
	precompileSelect(({ userId, now, joinedSince }: OpenRoomParams) =>
		db
			.selectFrom("GroupMember")
			.innerJoin("GroupMatch", "GroupMatch.alphaGroupId", "GroupMember.groupId")
			.select("GroupMatch.chatRoomId as id")
			.where("GroupMember.userId", "=", userId)
			.where("GroupMember.createdAt", ">", joinedSince)
			.where(isOpenRoom("GroupMatch.chatRoomId", now)),
	),
	precompileSelect(({ userId, now, joinedSince }: OpenRoomParams) =>
		db
			.selectFrom("GroupMember")
			.innerJoin("GroupMatch", "GroupMatch.bravoGroupId", "GroupMember.groupId")
			.select("GroupMatch.chatRoomId as id")
			.where("GroupMember.userId", "=", userId)
			.where("GroupMember.createdAt", ">", joinedSince)
			.where(isOpenRoom("GroupMatch.chatRoomId", now)),
	),
	precompileSelect(({ userId, now }: OpenRoomParams) =>
		db
			.selectFrom("TournamentTeamMember")
			.innerJoin(
				"TournamentTeam",
				"TournamentTeam.id",
				"TournamentTeamMember.tournamentTeamId",
			)
			.select("TournamentTeam.chatRoomId as id")
			.where("TournamentTeamMember.userId", "=", userId)
			// only the teams with a room are in the id + room index
			.where("TournamentTeam.chatRoomId", "is not", null)
			.where(isOpenRoom("TournamentTeam.chatRoomId", now)),
	),
	// open broadcast rooms are few, so unlike the others this starts from them; mirrors
	// who `organizerPermissions` lets manage matches
	precompileSelect(({ userId, now }: OpenRoomParams) =>
		db
			.selectFrom("TournamentBroadcast")
			.select("TournamentBroadcast.chatRoomId as id")
			.where(isOpenRoom("TournamentBroadcast.chatRoomId", now))
			.where((eb) =>
				eb.or([
					eb.exists(
						eb
							.selectFrom("TournamentStaff")
							.select("TournamentStaff.userId")
							.whereRef(
								"TournamentStaff.tournamentId",
								"=",
								"TournamentBroadcast.tournamentId",
							)
							.where("TournamentStaff.userId", "=", userId),
					),
					eb.exists(
						eb
							.selectFrom("CalendarEvent")
							.leftJoin("TournamentOrganizationMember", (join) =>
								join
									.onRef(
										"TournamentOrganizationMember.organizationId",
										"=",
										"CalendarEvent.organizationId",
									)
									.on("TournamentOrganizationMember.userId", "=", userId)
									.on("TournamentOrganizationMember.role", "!=", "MEMBER"),
							)
							.select("CalendarEvent.id")
							.whereRef(
								"CalendarEvent.tournamentId",
								"=",
								"TournamentBroadcast.tournamentId",
							)
							.where((innerEb) =>
								innerEb.or([
									innerEb("CalendarEvent.authorId", "=", userId),
									innerEb(
										"TournamentOrganizationMember.userId",
										"is not",
										null,
									),
								]),
							),
					),
				]),
			),
	),
	precompileSelect(({ userId, now }: OpenRoomParams) =>
		db
			.selectFrom("ScrimPostUser")
			.innerJoin("ScrimPost", "ScrimPost.id", "ScrimPostUser.scrimPostId")
			.select("ScrimPost.chatRoomId as id")
			.where("ScrimPostUser.userId", "=", userId)
			.where(isOpenRoom("ScrimPost.chatRoomId", now)),
	),
	precompileSelect(({ userId, now }: OpenRoomParams) =>
		db
			.selectFrom("ScrimPostRequestUser")
			.innerJoin(
				"ScrimPostRequest",
				"ScrimPostRequest.id",
				"ScrimPostRequestUser.scrimPostRequestId",
			)
			.innerJoin("ScrimPost", "ScrimPost.id", "ScrimPostRequest.scrimPostId")
			.select("ScrimPost.chatRoomId as id")
			.where("ScrimPostRequestUser.userId", "=", userId)
			.where("ScrimPostRequest.isAccepted", "=", 1)
			.where(isOpenRoom("ScrimPost.chatRoomId", now)),
	),
	precompileSelect(({ userId, now }: OpenRoomParams) =>
		db
			.selectFrom("LobbyParticipant")
			.innerJoin("Lobby", "Lobby.id", "LobbyParticipant.lobbyId")
			.select("Lobby.chatRoomId as id")
			.where("LobbyParticipant.userId", "=", userId)
			.where(isOpenRoom("Lobby.chatRoomId", now)),
	),
	precompileSelect(({ userId, now }: OpenRoomParams) =>
		db
			.selectFrom("LobbyLeftUser")
			.innerJoin("Lobby", "Lobby.id", "LobbyLeftUser.lobbyId")
			.select("Lobby.chatRoomId as id")
			.where("LobbyLeftUser.userId", "=", userId)
			.where(isOpenRoom("Lobby.chatRoomId", now)),
	),
	// the team chat of the side the user plays in the latest set of the lobby they're in the room of
	precompileSelect(({ userId }: OpenRoomParams) =>
		db
			.selectFrom("LobbyParticipant")
			.innerJoin("Lobby", "Lobby.id", "LobbyParticipant.lobbyId")
			.innerJoin("LobbySetParticipant", (join) =>
				join
					.onRef("LobbySetParticipant.userId", "=", "LobbyParticipant.userId")
					.on("LobbySetParticipant.side", "is not", null),
			)
			.innerJoin("LobbySet", (join) =>
				join
					.onRef("LobbySet.id", "=", "LobbySetParticipant.setId")
					.onRef("LobbySet.lobbyId", "=", "Lobby.id"),
			)
			.select((eb) =>
				eb
					.case()
					.when("LobbySetParticipant.side", "=", "ALPHA")
					.then(eb.ref("LobbySet.alphaChatRoomId"))
					.else(eb.ref("LobbySet.bravoChatRoomId"))
					.end()
					.as("id"),
			)
			.where("LobbyParticipant.userId", "=", userId)
			.where("LobbyParticipant.status", "=", "IN_ROOM")
			.where((eb) =>
				eb(
					"LobbySet.id",
					"=",
					eb
						.selectFrom("LobbySet as Latest")
						.select((innerEb) => innerEb.fn.max("Latest.id").as("id"))
						.whereRef("Latest.lobbyId", "=", "Lobby.id"),
				),
			),
	),
	// the requester's (their tournament team's, and the added users') threads, until a while after the post was
	// resolved, or filed if nobody ever resolves it
	precompileSelect(
		({
			userId,
			now,
			helpdeskResolvedSince,
			helpdeskFiledSince,
		}: OpenRoomParams) =>
			db
				.selectFrom("HelpdeskPost")
				.select("HelpdeskPost.chatRoomId as id")
				.where((eb) =>
					eb.or([
						eb("HelpdeskPost.authorId", "=", userId),
						eb(
							"HelpdeskPost.tournamentTeamId",
							"in",
							eb
								.selectFrom("TournamentTeamMember")
								.select("TournamentTeamMember.tournamentTeamId")
								.where("TournamentTeamMember.userId", "=", userId),
						),
						eb(
							"HelpdeskPost.id",
							"in",
							eb
								.selectFrom("HelpdeskPostParticipant")
								.select("HelpdeskPostParticipant.postId")
								.where("HelpdeskPostParticipant.userId", "=", userId),
						),
					]),
				)
				.where((eb) =>
					eb.or([
						eb.and([
							eb("HelpdeskPost.resolvedAt", "is", null),
							eb("HelpdeskPost.createdAt", ">", helpdeskFiledSince),
						]),
						eb("HelpdeskPost.resolvedAt", ">", helpdeskResolvedSince),
					]),
				)
				.where(isOpenRoom("HelpdeskPost.chatRoomId", now)),
	),
];

/**
 * Ids of the open rooms the user participates in. Membership-first: every branch starts from the
 * user's own membership rows so the cost tracks their participation, not the site's open room
 * count. SendouQ branches narrow further to {@link SQ_MEMBERSHIP_LOOKBACK_HOURS}.
 */
export async function findAllOpenRoomIdsByUserId(
	userId: number,
): Promise<number[]> {
	const params: OpenRoomParams = {
		userId,
		now: databaseTimestampNow(),
		joinedSince: dateToDatabaseTimestamp(
			subHours(new Date(), SQ_MEMBERSHIP_LOOKBACK_HOURS),
		),
		helpdeskResolvedSince: dateToDatabaseTimestamp(
			subHours(new Date(), HELPDESK_POST.SIDEBAR_HOURS_AFTER_RESOLVE),
		),
		helpdeskFiledSince: dateToDatabaseTimestamp(
			subDays(new Date(), HELPDESK_POST.SIDEBAR_DAYS_UNRESOLVED),
		),
	};

	const tournamentTeamIds = (
		await userTournamentTeamIdsQuery.execute(params)
	).map((row) => row.tournamentTeamId);

	const rooms: Array<{ id: number | null }> = [];
	for (const query of openRoomQueries) {
		rooms.push(...(await query.execute(params)));
	}
	if (tournamentTeamIds.length > 0) {
		const teamIdsJson = JSON.stringify(tournamentTeamIds);
		for (const query of tournamentMatchRoomQueries) {
			rooms.push(...(await query.execute({ ...params, teamIdsJson })));
		}
	}

	return R.unique(rooms.map((room) => room.id).filter((id) => id !== null));
}

/** Returns the latest `limit` messages of a room, oldest first, authors and custom stickers and emotes resolved live. */
export async function findAllMessagesByRoomId(
	roomId: number,
	{ limit = MESSAGES_DEFAULT_LIMIT }: { limit?: number } = {},
) {
	const rows = await db
		.selectFrom("ChatMessage")
		.select(messageWithAuthorSelect)
		.where("ChatMessage.roomId", "=", roomId)
		.orderBy("ChatMessage.id", "desc")
		.limit(limit)
		.execute();

	return ChatCustomImageRepository.withCustomImages(rows.reverse());
}

/** Returns a message with its author and custom sticker and emotes resolved live. */
export async function findMessageById(messageId: number) {
	const row = await db
		.selectFrom("ChatMessage")
		.select(messageWithAuthorSelect)
		.where("ChatMessage.id", "=", messageId)
		.executeTakeFirst();
	if (!row) return undefined;

	const [message] = await ChatCustomImageRepository.withCustomImages([row]);
	return message;
}

/** Users as rooms list their participants, for mentioning them. */
export async function findAllParticipantsByUserIds(userIds: number[]) {
	if (userIds.length === 0) return [];

	return db
		.selectFrom("User")
		.select((eb) => commonUserSelect(eb))
		.where("User.id", "in", userIds)
		.execute();
}

/** Per-room message stats for the user: unread count (messages newer than their read indicator) and the latest message. Rooms with no messages are left out. */
export async function findMessageStatsByRoomIds(
	userId: number,
	roomIds: number[],
): Promise<
	Array<{
		roomId: number;
		unreadCount: number;
		latestMessageId: number;
		latestMessageCreatedAt: number;
	}>
> {
	if (roomIds.length === 0) return [];

	return db
		.selectFrom("ChatMessage")
		.leftJoin("ChatMessageReadIndicator", (join) =>
			join
				.onRef("ChatMessageReadIndicator.roomId", "=", "ChatMessage.roomId")
				.on("ChatMessageReadIndicator.userId", "=", userId),
		)
		.select(({ eb, fn, val }) => [
			"ChatMessage.roomId",
			fn
				.sum<number>(
					eb
						.case()
						.when(
							"ChatMessage.id",
							">",
							fn.coalesce("ChatMessageReadIndicator.lastSeenMessageId", val(0)),
						)
						.then(1)
						.else(0)
						.end(),
				)
				.as("unreadCount"),
			fn.max<number>("ChatMessage.id").as("latestMessageId"),
			fn.max<number>("ChatMessage.createdAt").as("latestMessageCreatedAt"),
		])
		.where("ChatMessage.roomId", "in", roomIds)
		.groupBy("ChatMessage.roomId")
		.execute();
}

/** Inserts a chat room, returning the row. Called in the owning entity's insert transaction. */
export function insertRoom(
	args: { type: Tables["ChatRoom"]["type"]; expiresAt: Date },
	trx?: Transaction<DB>,
) {
	const executor = trx ?? db;

	return executor
		.insertInto("ChatRoom")
		.values({
			type: args.type,
			expiresAt: dateToDatabaseTimestamp(args.expiresAt),
		})
		.returningAll()
		.executeTakeFirstOrThrow();
}

/** Inserts `count` chat rooms of one type, returning their ids in insertion order. Called in the owning entity's insert transaction. */
export async function insertRooms(
	args: {
		type: Tables["ChatRoom"]["type"];
		expiresAt: Date;
		count: number;
	},
	trx?: Transaction<DB>,
): Promise<number[]> {
	if (args.count === 0) return [];

	const executor = trx ?? db;

	const inserted = await executor
		.insertInto("ChatRoom")
		.values(
			R.range(0, args.count).map(() => ({
				type: args.type,
				expiresAt: dateToDatabaseTimestamp(args.expiresAt),
			})),
		)
		.returning("id")
		.execute();

	// the rows are identical, so sorting the ids is enough to line them up with
	// the callers' insertion order (RETURNING makes no ordering promise)
	return inserted.map((room) => room.id).sort((a, b) => a - b);
}

/** Extends a room's lifetime, e.g. when a successor group carries its chat over. */
export async function updateRoomExpiresAt(
	args: { roomId: number; expiresAt: Date },
	trx?: Transaction<DB>,
) {
	const executor = trx ?? db;

	await executor
		.updateTable("ChatRoom")
		.set({ expiresAt: dateToDatabaseTimestamp(args.expiresAt) })
		.where("ChatRoom.id", "=", args.roomId)
		.execute();
}

/** Sets rooms' expiry, e.g. to wind down league match rooms once their set is decided. */
export async function updateRoomsExpiresAt(
	roomIds: Array<number | null>,
	expiresAt: Date,
	trx?: Transaction<DB>,
) {
	const idsToUpdate = roomIds.filter((id) => id !== null);
	if (idsToUpdate.length === 0) return;

	const executor = trx ?? db;

	await executor
		.updateTable("ChatRoom")
		.set({ expiresAt: dateToDatabaseTimestamp(expiresAt) })
		.where("ChatRoom.id", "in", idsToUpdate)
		.execute();
}

/** Marks rooms' owner activity as concluded, or active again (a reopened tournament match). */
export async function updateRoomsInactive(
	roomIds: Array<number | null>,
	inactive: boolean,
	trx?: Transaction<DB>,
) {
	const idsToUpdate = roomIds.filter((id) => id !== null);
	if (idsToUpdate.length === 0) return;

	const executor = trx ?? db;

	await executor
		.updateTable("ChatRoom")
		.set({ inactive: toDBBoolean(inactive) })
		.where("ChatRoom.id", "in", idsToUpdate)
		.execute();
}

type InsertMessageArgs = Pick<
	TablesInsertable["ChatMessage"],
	"roomId" | "publicId"
> & {
	authorUserId: number;
	contents: string;
};

/** Inserts a user message. A `publicId` conflict (retried send) returns the existing row instead. */
export async function insertMessage(args: InsertMessageArgs) {
	const inserted = await db
		.insertInto("ChatMessage")
		.values(args)
		.onConflict((oc) => oc.column("publicId").doNothing())
		.returningAll()
		.executeTakeFirst();

	if (inserted) return inserted;

	return db
		.selectFrom("ChatMessage")
		.selectAll()
		.where("ChatMessage.publicId", "=", args.publicId)
		.executeTakeFirstOrThrow();
}

/** Inserts a system message rendered client-side from its `type`; `authorUserId` is the actor it describes. */
export function insertSystemMessage(
	args: {
		roomId: number;
		type: SystemMessageType;
		authorUserId: number;
	},
	trx?: Transaction<DB>,
) {
	const executor = trx ?? db;

	return executor
		.insertInto("ChatMessage")
		.values({ ...args, publicId: shortNanoid() })
		.returningAll()
		.executeTakeFirstOrThrow();
}

/** Marks the newest message a user has seen in a room. Never regresses: upserts keep the MAX. */
export async function upsertReadIndicator(
	args: TablesInsertable["ChatMessageReadIndicator"],
) {
	await db
		.insertInto("ChatMessageReadIndicator")
		.values(args)
		.onConflict((oc) =>
			oc.columns(["userId", "roomId"]).doUpdateSet({
				lastSeenMessageId: sql`max("ChatMessageReadIndicator"."lastSeenMessageId", "excluded"."lastSeenMessageId")`,
			}),
		)
		.execute();
}

/** Closes rooms whose expiry is before `expiredBefore`, returning how many. Messages are kept; access narrows. */
export async function closeExpiredRooms(expiredBefore: Date) {
	const result = await db
		.updateTable("ChatRoom")
		.set({ closedAt: databaseTimestampNow() })
		.where("ChatRoom.expiresAt", "<", dateToDatabaseTimestamp(expiredBefore))
		.where("ChatRoom.closedAt", "is", null)
		.executeTakeFirst();

	return Number(result.numUpdatedRows);
}

/** Deletes rooms no owner row points at any more (backstop for owner deletes that missed their room), returning how many. A room's type names its one owner table. */
export async function deleteOrphanedRooms() {
	const result = await db
		.deleteFrom("ChatRoom")
		.where((eb) =>
			eb.or(
				R.entries(OWNER_COLUMNS_BY_ROOM_TYPE).map(([type, columns]) =>
					eb.and([eb("ChatRoom.type", "=", type), noOwner(eb, columns)]),
				),
			),
		)
		.executeTakeFirst();

	return Number(result.numDeletedRows);
}

type ChatRoomOwnerColumn =
	| "Group.chatRoomId"
	| "GroupMatch.chatRoomId"
	| "TournamentMatch.chatRoomId"
	| "TournamentTeam.chatRoomId"
	| "TournamentBroadcast.chatRoomId"
	| "ScrimPost.chatRoomId"
	| "Lobby.chatRoomId"
	| "LobbySet.alphaChatRoomId"
	| "LobbySet.bravoChatRoomId"
	| "HelpdeskPost.chatRoomId"
	| "HelpdeskPost.internalChatRoomId";

/** The one table that can own a room of each type, and the columns of it that point to the room. */
const OWNER_COLUMNS_BY_ROOM_TYPE = {
	SQ_GROUP: ["Group.chatRoomId"],
	SQ_MATCH: ["GroupMatch.chatRoomId"],
	TOURNAMENT_MATCH: ["TournamentMatch.chatRoomId"],
	TOURNAMENT_TEAM: ["TournamentTeam.chatRoomId"],
	TOURNAMENT_BROADCAST: ["TournamentBroadcast.chatRoomId"],
	SCRIM: ["ScrimPost.chatRoomId"],
	LOBBY: ["Lobby.chatRoomId"],
	LOBBY_TEAM: ["LobbySet.alphaChatRoomId", "LobbySet.bravoChatRoomId"],
	HELPDESK_POST: ["HelpdeskPost.chatRoomId"],
	HELPDESK_NOTES: ["HelpdeskPost.internalChatRoomId"],
} as const satisfies Record<ChatRoomType, ReadonlyArray<ChatRoomOwnerColumn>>;

function noOwner(
	eb: ExpressionBuilder<DB, "ChatRoom">,
	columns: ReadonlyArray<ChatRoomOwnerColumn>,
) {
	return eb.and(
		columns.map((column) => {
			const [table] = column.split(".");

			return sql<SqlBool>`not exists (select 1 from ${sql.table(table)} where ${sql.ref(column)} = "ChatRoom"."id")`;
		}),
	);
}

/** Whether the owner row's room is one the user can still be in: unexpired and unclosed. */
function isOpenRoom(chatRoomIdColumn: string, now: number) {
	return sql<SqlBool>`exists (
		select 1 from "ChatRoom"
		where "ChatRoom"."id" = ${sql.ref(chatRoomIdColumn)}
			and "ChatRoom"."expiresAt" > ${now}
			and "ChatRoom"."closedAt" is null
	)`;
}

function opponentTeamId(column: "opponentOne" | "opponentTwo") {
	return sql<number>`${sql.ref(`TournamentMatch.${column}`)} ->> '$.id'`;
}

function messageWithAuthorSelect(eb: ExpressionBuilder<DB, "ChatMessage">) {
	return [
		"ChatMessage.id",
		"ChatMessage.roomId",
		"ChatMessage.authorUserId",
		"ChatMessage.type",
		"ChatMessage.contents",
		"ChatMessage.publicId",
		"ChatMessage.createdAt",
		jsonObjectFrom(
			eb
				.selectFrom("User")
				.select((userEb) => [
					...commonUserSelect(userEb),
					"User.pronouns",
					userChatNameHue,
				])
				.whereRef("User.id", "=", "ChatMessage.authorUserId"),
		).as("author"),
	] as const;
}
