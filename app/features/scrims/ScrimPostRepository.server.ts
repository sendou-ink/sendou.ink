import {
	type ExpressionBuilder,
	expressionBuilder,
	type Insertable,
	type NotNull,
	type SqlBool,
	sql,
} from "kysely";
import { precompileSelect } from "~/db/precompiled-select";
import type { DB, DBBoolean, Tables, TablesInsertable } from "~/db/tables";
import { actorId, actorIdOrNull } from "~/features/auth/core/user.server";
import { AVAILABILITY } from "~/features/availability/availability-constants";
import * as ChatRepository from "~/features/chat/ChatRepository.server";
import {
	ConcurrentModificationError,
	DuplicateEntryError,
} from "~/utils/errors";
import {
	asTimestamp,
	type CommonUser,
	commonUserSelect,
	isPublicNow,
	jsonArrayFrom,
	jsonBuildObject,
	jsonObjectFrom,
	mentionsAssociation,
	submittedImageUrl,
	tournamentLogoWithDefault,
	visibleTo,
} from "~/utils/kysely.server";
import { toDBBoolean } from "~/utils/sql";
import { db } from "../../db/sql";
import { invariant } from "../../utils/invariant";
import type { Unwrapped } from "../../utils/types";
import type { AssociationVisibility } from "../associations/associations-types";
import * as Visibility from "../associations/core/Visibility";
import * as Scrim from "./core/Scrim";
import { SCRIM } from "./scrims-constants";
import type { ScrimPost, ScrimPostUser } from "./scrims-types";
import {
	getPostRequestCensor,
	listedPostsCutoff,
	parseLutiDiv,
	relistedTimes,
} from "./scrims-utils";

const CHAT_ROOM_LIFESPAN_HOURS = 24;

type InsertArgs = Pick<
	TablesInsertable["ScrimPost"],
	| "startsAt"
	| "rangeEndsAt"
	| "maxDiv"
	| "minDiv"
	| "teamId"
	| "text"
	| "maps"
	| "mapsTournamentId"
> & {
	/** users related to the post other than the author */
	users: Array<Pick<Insertable<Tables["ScrimPostUser"]>, "userId" | "isOwner">>;
	visibility: AssociationVisibility | null;
	managedByAnyone: boolean;
	isScheduledForFuture: boolean;
};

export function insert({ users, visibility, ...args }: InsertArgs) {
	if (users.length === 0) {
		throw new Error("At least one user must be provided");
	}

	return db.transaction().execute(async (trx) => {
		const newPost = await trx
			.insertInto("ScrimPost")
			.values({
				...args,
				managedByAnyone: toDBBoolean(args.managedByAnyone),
				isScheduledForFuture: toDBBoolean(args.isScheduledForFuture),
			})
			.returning(["id", "createdAt"])
			.executeTakeFirstOrThrow();

		await trx
			.insertInto("ScrimPostUser")
			.values(users.map((user) => ({ ...user, scrimPostId: newPost.id })))
			.execute();

		const owner = users.find((user) => user.isOwner) ?? users[0];
		await trx
			.insertInto("ContentVisibility")
			.values(
				Visibility.toRows(visibility, {
					createdAt: newPost.createdAt,
					ownerId: owner.userId,
				}).map((row) => ({ ...row, scrimPostId: newPost.id })),
			)
			.execute();

		return newPost.id;
	});
}

type InsertRequestArgs = Pick<
	Insertable<Tables["ScrimPostRequest"]>,
	"scrimPostId" | "teamId" | "message" | "startsAt"
> & {
	users: Array<
		Pick<Insertable<Tables["ScrimPostRequestUser"]>, "userId" | "isOwner">
	>;
};

/** Inserts a request to a scrim post, returning its id. @throws {DuplicateEntryError} if the team already has one for the post. */
export function insertRequest({ users, ...args }: InsertRequestArgs) {
	invariant(users.length > 0, "At least one user must be provided");

	return db.transaction().execute(async (trx) => {
		if (typeof args.teamId === "number") {
			const existingTeamRequest = await trx
				.selectFrom("ScrimPostRequest")
				.select("id")
				.where("scrimPostId", "=", args.scrimPostId)
				.where("teamId", "=", args.teamId)
				.executeTakeFirst();

			if (existingTeamRequest) {
				throw new DuplicateEntryError(
					"Team already has a request for this scrim post",
				);
			}
		}

		const newRequest = await trx
			.insertInto("ScrimPostRequest")
			.values(args)
			.returning("id")
			.executeTakeFirstOrThrow();

		await trx
			.insertInto("ScrimPostRequestUser")
			.values(
				users.map((user) => ({ ...user, scrimPostRequestId: newRequest.id })),
			)
			.execute();

		return newRequest.id;
	});
}

export function deleteById(scrimPostId: number) {
	return db.deleteFrom("ScrimPost").where("id", "=", scrimPostId).execute();
}

const baseFindQuery = db
	.selectFrom("ScrimPost")
	.leftJoin("Team", "ScrimPost.teamId", "Team.id")
	.leftJoin(
		"CalendarEvent",
		"ScrimPost.mapsTournamentId",
		"CalendarEvent.tournamentId",
	)
	.select((eb) => [
		"ScrimPost.id",
		"ScrimPost.startsAt",
		"ScrimPost.rangeEndsAt",
		"ScrimPost.createdAt",
		"ScrimPost.maxDiv",
		"ScrimPost.minDiv",
		"ScrimPost.text",
		"ScrimPost.maps",
		"ScrimPost.mapsTournamentId",
		"ScrimPost.managedByAnyone",
		"ScrimPost.canceledAt",
		"ScrimPost.canceledByUserId",
		"ScrimPost.cancelReason",
		"ScrimPost.isScheduledForFuture",
		jsonBuildObject({
			name: eb.ref("Team.name"),
			customUrl: eb.ref("Team.customUrl"),
			avatarUrl: submittedImageUrl(eb.ref("Team.avatarImgId")),
		}).as("team"),
		jsonBuildObject({
			id: eb.ref("CalendarEvent.tournamentId"),
			name: eb.ref("CalendarEvent.name"),
			avatarUrl: tournamentLogoWithDefault(eb),
		}).as("mapsTournament"),
		jsonArrayFrom(
			eb
				.selectFrom("ScrimPostUser")
				.innerJoin("User", "ScrimPostUser.userId", "User.id")
				.select((userEb) => [
					...commonUserSelect(userEb),
					"User.inGameName",
					"ScrimPostUser.isOwner",
				])
				.whereRef("ScrimPostUser.scrimPostId", "=", "ScrimPost.id"),
		).as("users"),
		jsonArrayFrom(
			eb
				.selectFrom("ScrimPostRequest")
				.leftJoin("Team", "ScrimPostRequest.teamId", "Team.id")
				.select((innerEb) => [
					"ScrimPostRequest.id",
					"ScrimPostRequest.isAccepted",
					"ScrimPostRequest.createdAt",
					"ScrimPostRequest.message",
					"ScrimPostRequest.startsAt",
					jsonBuildObject({
						name: innerEb.ref("Team.name"),
						customUrl: innerEb.ref("Team.customUrl"),
						avatarUrl: submittedImageUrl(innerEb.ref("Team.avatarImgId")),
					}).as("team"),
					jsonArrayFrom(
						innerEb
							.selectFrom("ScrimPostRequestUser")
							.innerJoin("User", "ScrimPostRequestUser.userId", "User.id")
							.select((requestUserEb) => [
								...commonUserSelect(requestUserEb),
								"User.inGameName",
								"ScrimPostRequestUser.isOwner",
							])
							.whereRef(
								"ScrimPostRequestUser.scrimPostRequestId",
								"=",
								"ScrimPostRequest.id",
							),
					).as("users"),
				])
				.whereRef("ScrimPostRequest.scrimPostId", "=", "ScrimPost.id"),
		).as("requests"),
	]);

/** The booked start of a scrim: the accepted request's chosen time for a range post, the post's own otherwise. */
const bookedStartsAt = expressionBuilder<DB, "ScrimPost">().fn.coalesce(
	(eb) =>
		eb
			.selectFrom("ScrimPostRequest")
			.select("ScrimPostRequest.startsAt")
			.whereRef("ScrimPostRequest.scrimPostId", "=", "ScrimPost.id")
			.where("ScrimPostRequest.isAccepted", "=", 1),
	"ScrimPost.startsAt",
);

/**
 * Recent posts the viewer may see: their own, ones they requested and the rest by their visibility. With
 * `associationId` posts the viewer neither owns nor has booked must have the association in their visibility.
 */
function findMany({
	viewerId,
	associationId,
}: {
	viewerId: number | null;
	associationId: number | null;
}) {
	const now = Temporal.Now.instant();
	const listedSince = listedPostsCutoff();
	const earliestListedWindowOpen = listedSince.subtract({
		milliseconds: SCRIM.MAX_TIME_RANGE_MS,
	});

	return baseFindQuery
		.select((eb) =>
			eb.not(isPublicNow({ entity: "ScrimPost", now })).as("isPrivate"),
		)
		.orderBy("startsAt", "asc")
		.where("ScrimPost.startsAt", ">=", earliestListedWindowOpen)
		.where(bookedStartsAt, ">=", listedSince)
		.where((eb) => {
			const visible = visibleTo({ entity: "ScrimPost", viewerId, now });
			if (viewerId === null) {
				return associationId === null
					? visible
					: eb.and([
							visible,
							mentionsAssociation({ entity: "ScrimPost", associationId }),
						]);
			}

			const isInPost = isAnyInPost(eb, [viewerId]);
			const hasRequested = hasAnyRequested(eb, [viewerId]);

			if (associationId === null) {
				return eb.or([isInPost, hasRequested, visible]);
			}

			const isAccepted = eb.exists(
				eb
					.selectFrom("ScrimPostRequest")
					.select("ScrimPostRequest.id")
					.whereRef("ScrimPostRequest.scrimPostId", "=", "ScrimPost.id")
					.where("ScrimPostRequest.isAccepted", "=", 1),
			);

			return eb.or([
				isInPost,
				eb.and([hasRequested, isAccepted]),
				eb.and([
					eb.or([hasRequested, visible]),
					mentionsAssociation({ entity: "ScrimPost", associationId }),
				]),
			]);
		})
		.execute();
}

const mapDBRowToScrimPost = (
	row: Unwrapped<typeof baseFindQuery.execute> & {
		chatRoomId?: number | null;
		isPrivate?: SqlBool;
	},
): ScrimPost => {
	const acceptedRequest = row.requests.find((request) => request.isAccepted);

	const requests = row.requests
		// once one is accepted, rest are not relevant
		.filter((request) => !acceptedRequest || request.isAccepted)
		.map((request) => ({
			...request,
			isAccepted: Boolean(request.isAccepted),
			team: request.team.name
				? {
						name: request.team.name,
						customUrl: request.team.customUrl!,
						avatarUrl: request.team.avatarUrl,
					}
				: null,
			users: request.users.map(mapDBRowToScrimPostUser),
			permissions: {
				CANCEL: request.users.map((u) => u.id),
			},
		}));

	const users = row.users.map(mapDBRowToScrimPostUser);

	const ownerIds = users.filter((user) => user.isOwner).map((user) => user.id);
	const managerIds = row.managedByAnyone
		? users.map((user) => user.id)
		: ownerIds;

	const cancelingUser = [
		...users,
		...requests.flatMap((request) => request.users),
	].find((user) => user.id === row.canceledByUserId);

	return {
		id: row.id,
		startsAt: acceptedRequest?.startsAt ?? row.startsAt,
		rangeEndsAt: acceptedRequest ? null : row.rangeEndsAt,
		createdAt: row.createdAt,
		isPrivate: Boolean(row.isPrivate),
		text: row.text,
		isScheduledForFuture: Boolean(row.isScheduledForFuture),
		divs:
			typeof row.maxDiv === "number" && typeof row.minDiv === "number"
				? { max: parseLutiDiv(row.maxDiv), min: parseLutiDiv(row.minDiv) }
				: null,
		maps: row.maps,
		mapsTournament: row.mapsTournament.id
			? {
					id: row.mapsTournament.id,
					name: row.mapsTournament.name!,
					avatarUrl: row.mapsTournament.avatarUrl,
				}
			: null,
		chatRoomId: row.chatRoomId ?? null,
		team: row.team.name
			? {
					name: row.team.name,
					customUrl: row.team.customUrl!,
					avatarUrl: row.team.avatarUrl,
				}
			: null,
		requests,
		users,
		permissions: {
			MANAGE_REQUESTS: managerIds,
			DELETE_POST: managerIds,
			CANCEL: managerIds.concat(requests.at(0)?.users.map((u) => u.id) ?? []),
			MANAGE_TRACKING: acceptedRequest
				? [...users, ...acceptedRequest.users].map((u) => u.id)
				: [],
		},
		managedByAnyone: Boolean(row.managedByAnyone),
		canceled:
			row.canceledAt && row.cancelReason && cancelingUser
				? {
						at: row.canceledAt,
						byUser: cancelingUser,
						reason: row.cancelReason,
					}
				: null,
	};
};

/** Posts owning the given chat rooms, with the users of the post and of its accepted request. */
export async function findAllByChatRoomIds(chatRoomIds: number[]) {
	return db
		.selectFrom("ScrimPost")
		.select((eb) => [
			"ScrimPost.id",
			"ScrimPost.chatRoomId",
			"ScrimPost.startsAt",
			jsonArrayFrom(
				eb
					.selectFrom("ScrimPostUser")
					.select("ScrimPostUser.userId")
					.whereRef("ScrimPostUser.scrimPostId", "=", "ScrimPost.id"),
			).as("postUsers"),
			jsonArrayFrom(
				eb
					.selectFrom("ScrimPostRequestUser")
					.innerJoin(
						"ScrimPostRequest",
						"ScrimPostRequest.id",
						"ScrimPostRequestUser.scrimPostRequestId",
					)
					.select("ScrimPostRequestUser.userId")
					.whereRef("ScrimPostRequest.scrimPostId", "=", "ScrimPost.id")
					.where("ScrimPostRequest.isAccepted", "=", 1),
			).as("acceptedRequestUsers"),
			eb
				.selectFrom("ScrimPostRequest")
				.select("ScrimPostRequest.startsAt")
				.whereRef("ScrimPostRequest.scrimPostId", "=", "ScrimPost.id")
				.where("ScrimPostRequest.isAccepted", "=", 1)
				.limit(1)
				.$asScalar()
				.as("acceptedRequestStartsAt"),
		])
		.where("ScrimPost.chatRoomId", "in", chatRoomIds)
		.$narrowType<{ chatRoomId: NotNull }>()
		.execute();
}

export async function findById(scrimPostId: number): Promise<ScrimPost | null> {
	const row = await baseFindQuery
		.select(["ScrimPost.chatRoomId"])
		.where("ScrimPost.id", "=", scrimPostId)
		.executeTakeFirst();

	if (!row) return null;

	return mapDBRowToScrimPost(row);
}

/**
 * Recent posts visible to the actor, see {@link findMany}. Accepted posts only for their participants, requests
 * of others censored.
 */
export async function findAllRelevant(
	associationId: number | null = null,
): Promise<ScrimPost[]> {
	const userId = actorIdOrNull();
	const rows = await findMany({ viewerId: userId, associationId });

	const mapped = rows
		.map(mapDBRowToScrimPost)
		.filter(
			(post) =>
				!Scrim.isAccepted(post) ||
				(userId && Scrim.isParticipating(post, userId)),
		);

	if (!userId) return mapped.map((post) => ({ ...post, requests: [] }));

	return mapped.map(getPostRequestCensor(userId));
}

/**
 * Open posts (not canceled, nothing accepted) of others the user may see that are playable now or by `startsBefore`:
 * starting by then and their start or time range not over, "looking now" posts for as long as the scrims page lists
 * them. Soonest start first. `owner` is the post's owner, standing in for a pickup without a team.
 */
export async function findAllOpenStartingBefore({
	userId,
	startsBefore,
	limit,
}: {
	userId: number;
	startsBefore: Temporal.Instant;
	limit: number;
}) {
	const now = Temporal.Now.instant();
	const listedFrom = listedPostsCutoff();

	const rows = await db
		.selectFrom("ScrimPost")
		.leftJoin("Team", "ScrimPost.teamId", "Team.id")
		.select((eb) => [
			"ScrimPost.id",
			"ScrimPost.startsAt",
			"Team.name as teamName",
			submittedImageUrl(eb.ref("Team.avatarImgId")).as("teamAvatarUrl"),
			jsonObjectFrom(
				eb
					.selectFrom("ScrimPostUser")
					.innerJoin("User", "ScrimPostUser.userId", "User.id")
					.select((userEb) => commonUserSelect(userEb))
					.whereRef("ScrimPostUser.scrimPostId", "=", "ScrimPost.id")
					.orderBy("ScrimPostUser.isOwner", "desc")
					.limit(1),
			).as("owner"),
		])
		.where("ScrimPost.canceledAt", "is", null)
		.where("ScrimPost.startsAt", ">=", listedFrom)
		.where("ScrimPost.startsAt", "<=", startsBefore)
		.where((eb) =>
			eb.or([
				eb(
					eb.fn.coalesce("ScrimPost.rangeEndsAt", "ScrimPost.startsAt"),
					">",
					now,
				),
				eb("ScrimPost.isScheduledForFuture", "=", 0),
			]),
		)
		.where(visibleTo({ entity: "ScrimPost", viewerId: userId, now }))
		.where((eb) =>
			eb.not(
				eb.or([
					eb.exists(
						eb
							.selectFrom("ScrimPostRequest")
							.select("ScrimPostRequest.id")
							.whereRef("ScrimPostRequest.scrimPostId", "=", "ScrimPost.id")
							.where("ScrimPostRequest.isAccepted", "=", 1),
					),
					isAnyInPost(eb, [userId]),
				]),
			),
		)
		.orderBy("ScrimPost.startsAt", "asc")
		.limit(limit)
		.$narrowType<{ owner: NotNull }>()
		.execute();

	return rows.map(({ teamName, teamAvatarUrl, ...row }) => ({
		...row,
		team: teamName ? { name: teamName, avatarUrl: teamAvatarUrl } : null,
	}));
}

export function acceptRequest(scrimPostRequestId: number) {
	return db.transaction().execute(async (trx) => {
		const request = await trx
			.updateTable("ScrimPostRequest")
			.set({ isAccepted: 1 })
			.where("id", "=", scrimPostRequestId)
			.returning(["scrimPostId", "startsAt"])
			.executeTakeFirstOrThrow();

		const acceptedRequests = await trx
			.selectFrom("ScrimPostRequest")
			.select("id")
			.where("scrimPostId", "=", request.scrimPostId)
			.where("isAccepted", "=", 1)
			.execute();

		if (acceptedRequests.length > 1) {
			throw new ConcurrentModificationError(
				"Another request for this scrim post was already accepted",
			);
		}

		// the scrim is now scheduled, so its chat becomes available
		const post = await trx
			.selectFrom("ScrimPost")
			.select(["ScrimPost.chatRoomId", "ScrimPost.startsAt"])
			.where("ScrimPost.id", "=", request.scrimPostId)
			.executeTakeFirstOrThrow();

		if (post.chatRoomId === null) {
			const scrimStartsAt = request.startsAt ?? post.startsAt;
			const chatRoom = await ChatRepository.insertRoom(
				{
					type: "SCRIM",
					expiresAt: scrimStartsAt.add({ hours: CHAT_ROOM_LIFESPAN_HOURS }),
				},
				trx,
			);
			await trx
				.updateTable("ScrimPost")
				.set({ chatRoomId: chatRoom.id })
				.where("ScrimPost.id", "=", request.scrimPostId)
				.execute();
		}
	});
}

export function deleteRequest(scrimPostRequestId: number) {
	return db
		.deleteFrom("ScrimPostRequest")
		.where("id", "=", scrimPostRequestId)
		.execute();
}

export function cancelScrim(id: number, reason: string) {
	return db.transaction().execute(async (trx) => {
		await trx
			.updateTable("ScrimPost")
			.set({
				canceledAt: Temporal.Now.instant(),
				canceledByUserId: actorId(),
				cancelReason: reason,
			})
			.where("id", "=", id)
			.where("canceledAt", "is", null)
			.execute();

		const post = await trx
			.selectFrom("ScrimPost")
			.select("ScrimPost.chatRoomId")
			.where("ScrimPost.id", "=", id)
			.executeTakeFirst();

		// the scrim is not happening anymore, so its chat belongs with the past ones
		await ChatRepository.updateRoomsInactive(
			[post?.chatRoomId ?? null],
			true,
			trx,
		);
	});
}

/**
 * Lists a copy of the post as a new open one: the same users, team, text, divisions, maps and visibility, its time
 * the post's own (not the booked one) cut down to what is still ahead. The post itself and its requests stay as they
 * are. Returns the new post's id, or null when none of its starts is left.
 */
export function relist(scrimPostId: number) {
	return db.transaction().execute(async (trx) => {
		const post = await trx
			.selectFrom("ScrimPost")
			.select([
				"ScrimPost.startsAt",
				"ScrimPost.rangeEndsAt",
				"ScrimPost.maxDiv",
				"ScrimPost.minDiv",
				"ScrimPost.teamId",
				"ScrimPost.text",
				"ScrimPost.maps",
				"ScrimPost.mapsTournamentId",
				"ScrimPost.managedByAnyone",
				"ScrimPost.isScheduledForFuture",
			])
			.where("ScrimPost.id", "=", scrimPostId)
			.executeTakeFirstOrThrow();

		const times = relistedTimes({ post, now: Temporal.Now.instant() });
		if (!times) return null;

		const newPost = await trx
			.insertInto("ScrimPost")
			.values({ ...post, ...times })
			.returning("id")
			.executeTakeFirstOrThrow();

		const users = await trx
			.selectFrom("ScrimPostUser")
			.select(["ScrimPostUser.userId", "ScrimPostUser.isOwner"])
			.where("ScrimPostUser.scrimPostId", "=", scrimPostId)
			.execute();
		await trx
			.insertInto("ScrimPostUser")
			.values(users.map((user) => ({ ...user, scrimPostId: newPost.id })))
			.execute();

		const visibilityRows = await trx
			.selectFrom("ContentVisibility")
			.select([
				"ContentVisibility.visibleFrom",
				"ContentVisibility.associationId",
				"ContentVisibility.plusTier",
				"ContentVisibility.friendsOfUserId",
				"ContentVisibility.isPublic",
			])
			.where("ContentVisibility.scrimPostId", "=", scrimPostId)
			.orderBy("ContentVisibility.id", "asc")
			.execute();
		await trx
			.insertInto("ContentVisibility")
			.values(
				visibilityRows.map((row) => ({ ...row, scrimPostId: newPost.id })),
			)
			.execute();

		return newPost.id;
	});
}

/** Accepted scrims starting within (startTime, endTime], excluding ones created after `excludeRecentlyCreated`. */
export async function findAcceptedScrimsBetweenTwoTimestamps({
	startTime,
	endTime,
	excludeRecentlyCreated,
}: {
	startTime: Temporal.Instant;
	endTime: Temporal.Instant;
	excludeRecentlyCreated: Temporal.Instant;
}) {
	const rows = await baseFindQuery
		.where(bookedStartsAt, ">", startTime)
		.where(bookedStartsAt, "<=", endTime)
		.where("ScrimPost.canceledAt", "is", null)
		.where("ScrimPost.createdAt", "<", excludeRecentlyCreated)
		.execute();

	return rows.map(mapDBRowToScrimPost).filter((post) => Scrim.isAccepted(post));
}

/** Accepted, uncanceled scrims of the users whose resolved start (accepted request's time for a range post, else the post's) falls in the window; one row per participating user per scrim. */
export async function findAllAcceptedByUserIds({
	userIds,
	startsAt,
	endsAt,
}: {
	userIds: Array<number>;
	startsAt: Temporal.Instant;
	endsAt: Temporal.Instant;
}) {
	if (userIds.length === 0) return [];

	const resolvedStartsAt = asTimestamp(
		sql<Temporal.Instant>`coalesce("ScrimPostRequest"."startsAt", "ScrimPost"."startsAt")`,
	);

	const acceptedInWindow = db
		.selectFrom("ScrimPost")
		.innerJoin("ScrimPostRequest", (join) =>
			join
				.onRef("ScrimPostRequest.scrimPostId", "=", "ScrimPost.id")
				.on("ScrimPostRequest.isAccepted", "=", 1),
		)
		.where("ScrimPost.canceledAt", "is", null)
		.where(resolvedStartsAt, ">=", startsAt)
		.where(resolvedStartsAt, "<=", endsAt);

	const postSideUsers = await acceptedInWindow
		.innerJoin("ScrimPostUser", "ScrimPostUser.scrimPostId", "ScrimPost.id")
		.select(["ScrimPostUser.userId", resolvedStartsAt.as("startsAt")])
		.where("ScrimPostUser.userId", "in", userIds)
		.execute();
	const requestSideUsers = await acceptedInWindow
		.innerJoin(
			"ScrimPostRequestUser",
			"ScrimPostRequestUser.scrimPostRequestId",
			"ScrimPostRequest.id",
		)
		.select(["ScrimPostRequestUser.userId", resolvedStartsAt.as("startsAt")])
		.where("ScrimPostRequestUser.userId", "in", userIds)
		.execute();

	return [...postSideUsers, ...requestSideUsers];
}

/**
 * Pending (unaccepted, uncanceled, still listed) posts and requests involving the users that overlap
 * [startTime, endTime], for auto-cleaning when a scrim is scheduled: posts come with member ids
 * for notifying, requests are deleted silently.
 */
export async function findPendingOverlapsForUsers({
	userIds,
	startTime,
	endTime,
	excludePostId,
}: {
	userIds: number[];
	startTime: Temporal.Instant;
	endTime: Temporal.Instant;
	excludePostId: number;
}): Promise<{
	posts: Array<{
		id: number;
		startsAt: Temporal.Instant;
		memberIds: number[];
	}>;
	requestIds: number[];
}> {
	if (userIds.length === 0) {
		return { posts: [], requestIds: [] };
	}

	const rows = await baseFindQuery
		.where("ScrimPost.canceledAt", "is", null)
		.where("ScrimPost.startsAt", ">=", listedPostsCutoff())
		.where((eb) =>
			eb.or([isAnyInPost(eb, userIds), hasAnyRequested(eb, userIds)]),
		)
		.execute();

	const userIdSet = new Set(userIds);

	const posts: Array<{
		id: number;
		startsAt: Temporal.Instant;
		memberIds: number[];
	}> = [];
	const requestIds: number[] = [];

	for (const post of rows
		.map(mapDBRowToScrimPost)
		.filter((candidate) => !Scrim.isAccepted(candidate))) {
		if (post.id === excludePostId) continue;

		const postInvolvesUser = post.users.some((u) => userIdSet.has(u.id));
		const postIntervalOverlaps =
			Temporal.Instant.compare(post.startsAt, endTime) <= 0 &&
			Temporal.Instant.compare(post.rangeEndsAt ?? post.startsAt, startTime) >=
				0;
		if (postInvolvesUser && postIntervalOverlaps) {
			posts.push({
				id: post.id,
				startsAt: post.startsAt,
				memberIds: post.users.map((u) => u.id),
			});
		}

		for (const request of post.requests) {
			const effectiveAt = request.startsAt ?? post.startsAt;
			const requestInvolvesUser = request.users.some((u) =>
				userIdSet.has(u.id),
			);
			if (
				requestInvolvesUser &&
				Temporal.Instant.compare(effectiveAt, startTime) >= 0 &&
				Temporal.Instant.compare(effectiveAt, endTime) <= 0
			) {
				requestIds.push(request.id);
			}
		}
	}

	return { posts, requestIds };
}

export type SidebarScrim = {
	id: number;
	startsAt: Temporal.Instant;
	opponentName: string | null;
	opponentAvatarUrl: string | null;
	/** Owner of an opponent without a team, whose avatar stands in for a team's logo. */
	opponentUser: CommonUser | null;
	status: "booked" | "looking" | "requestPending";
};

const userScrimsQuery = precompileSelect(
	({
		userId,
		startsAfter,
		now,
	}: {
		userId: number;
		startsAfter: Temporal.Instant;
		now: Temporal.Instant;
	}) =>
		baseFindQuery
			.where("ScrimPost.canceledAt", "is", null)
			.where((eb) =>
				eb.or([
					eb(bookedStartsAt, ">=", startsAfter),
					// a flexible start whose window is still open, once booked only its booked start counts (below)
					eb("ScrimPost.rangeEndsAt", ">=", now),
				]),
			)
			.where("ScrimPost.id", "in", (eb) =>
				eb
					.selectFrom("ScrimPostUser")
					.select("ScrimPostUser.scrimPostId")
					.where("ScrimPostUser.userId", "=", userId)
					.union(
						eb
							.selectFrom("ScrimPostRequest")
							.innerJoin(
								"ScrimPostRequestUser",
								"ScrimPostRequestUser.scrimPostRequestId",
								"ScrimPostRequest.id",
							)
							.select("ScrimPostRequest.scrimPostId")
							.where("ScrimPostRequestUser.userId", "=", userId),
					),
			)
			.orderBy(bookedStartsAt, "asc"),
);

/** The user's scrims for their events: upcoming ones, open ones and booked ones started less than an assumed scrim length ago. */
export async function findUserScrims(userId: number): Promise<SidebarScrim[]> {
	const now = Temporal.Now.instant();
	// an ongoing scrim stays, its players still need the page
	const startsAfter = now.subtract({
		seconds: AVAILABILITY.SCRIM_COMMITMENT_SECONDS,
	});
	const rows = await userScrimsQuery.execute({ userId, startsAfter, now });

	return rows
		.map(mapDBRowToScrimPost)
		.filter((post) =>
			Scrim.isAccepted(post)
				? Scrim.isParticipating(post, userId) &&
					Temporal.Instant.compare(post.startsAt, startsAfter) >= 0
				: !post.isScheduledForFuture ||
					Temporal.Instant.compare(post.rangeEndsAt ?? post.startsAt, now) >= 0,
		)
		.map((post) => {
			const isAccepted = Scrim.isAccepted(post);
			const userIsInPost = post.users.some((u) => u.id === userId);

			if (!isAccepted) {
				return {
					id: post.id,
					startsAt: post.startsAt,
					opponentName: null,
					opponentAvatarUrl: null,
					opponentUser: null,
					status: userIsInPost
						? ("looking" as const)
						: ("requestPending" as const),
				};
			}

			const opponent = userIsInPost
				? post.requests[0]
				: { team: post.team, users: post.users };
			const opponentTeam = opponent?.team;
			const opponentOwner = opponent?.users.find((u) => u.isOwner);

			return {
				id: post.id,
				startsAt: post.startsAt,
				opponentName: opponentTeam?.name ?? opponentOwner?.username ?? null,
				opponentAvatarUrl: opponentTeam?.avatarUrl ?? null,
				opponentUser: opponentTeam ? null : (opponentOwner ?? null),
				status: "booked" as const,
			};
		});
}

function mapDBRowToScrimPostUser(
	user: Omit<ScrimPostUser, "isOwner"> & { isOwner: DBBoolean },
): ScrimPostUser {
	return { ...user, isOwner: Boolean(user.isOwner) };
}

function isAnyInPost(
	eb: ExpressionBuilder<DB, "ScrimPost">,
	userIds: number[],
) {
	return eb.exists(
		eb
			.selectFrom("ScrimPostUser")
			.select("ScrimPostUser.scrimPostId")
			.whereRef("ScrimPostUser.scrimPostId", "=", "ScrimPost.id")
			.where("ScrimPostUser.userId", "in", userIds),
	);
}

function hasAnyRequested(
	eb: ExpressionBuilder<DB, "ScrimPost">,
	userIds: number[],
) {
	return eb.exists(
		eb
			.selectFrom("ScrimPostRequest")
			.innerJoin(
				"ScrimPostRequestUser",
				"ScrimPostRequestUser.scrimPostRequestId",
				"ScrimPostRequest.id",
			)
			.select("ScrimPostRequest.id")
			.whereRef("ScrimPostRequest.scrimPostId", "=", "ScrimPost.id")
			.where("ScrimPostRequestUser.userId", "in", userIds),
	);
}
