import * as R from "remeda";
import { instantToSeconds } from "~/db/database-time";
import type { Tables } from "~/db/tables";
import { SITE_STAFF_IDS } from "~/features/admin/admin-constants";
import { getUser } from "~/features/auth/core/user.server";
import * as Bans from "~/features/ban/core/Bans.server";
import * as BroadcastRepository from "~/features/broadcast/BroadcastRepository.server";
import {
	broadcastDashboardPage,
	tournamentBroadcastsPage,
} from "~/features/broadcast/broadcast-urls";
import * as CastChannel from "~/features/broadcast-cast/core/CastChannel";
import * as HelpdeskPost from "~/features/helpdesk/core/HelpdeskPost";
import * as HelpdeskRepository from "~/features/helpdesk/HelpdeskRepository.server";
import { helpdeskPostPageOf } from "~/features/helpdesk/helpdesk-urls";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import * as LobbyMatchRepository from "~/features/lobbies/LobbyMatchRepository.server";
import * as LobbyRepository from "~/features/lobbies/LobbyRepository.server";
import * as ScrimPostRepository from "~/features/scrims/ScrimPostRepository.server";
import * as SQGroupRepository from "~/features/sendouq/SQGroupRepository.server";
import * as SQMatchRepository from "~/features/sendouq-match/SQMatchRepository.server";
import type { organizerPermissions } from "~/features/tournament/core/permissions";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import * as TournamentTeamRepository from "~/features/tournament/TournamentTeamRepository.server";
import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import { requirePermission } from "~/modules/permissions/guards.server";
import { notFound, notFoundIfNullish } from "~/utils/http-errors.server";
import {
	lobbyPage,
	SENDOUQ_LOOKING_PAGE,
	scrimPage,
	sendouQMatchPage,
	tournamentMatchPage,
	tournamentSubsPage,
	tournamentTeamPage,
} from "~/utils/urls";
import * as ChatRepository from "./ChatRepository.server";
import type { ChatRoomType } from "./chat-types";

/** Room types whose observers may also post: the shared spaces where a TO or staff member talks to the players. Group and team chats stay read-only — a private team space is only ever read for moderation. */
const OBSERVER_POSTABLE_ROOM_TYPES: ChatRoomType[] = [
	"SQ_MATCH",
	"TOURNAMENT_MATCH",
	"SCRIM",
	"HELPDESK_POST",
	"HELPDESK_NOTES",
];

export interface ResolvedRoom {
	roomId: number;
	type: ChatRoomType;
	/** Interpolation values for the client-localized room title, keyed per room type. */
	titleParams: Record<string, string>;
	url: string;
	imageUrl: string | null;
	participantUserIds: number[];
	/** Role labels (e.g. "TO", "Stream") shown next to non-participant authors, keyed by user id. */
	labelByUserId: Record<number, string>;
	/**
	 * `VIEW`: reading the room, after `closedAt` only observers keep it. `POST`: sending while unexpired
	 * and unclosed. `OBSERVE`: read-only access from the owning entity (organizers, streamers) plus site staff.
	 */
	permissions: {
		VIEW: number[];
		POST: number[];
		OBSERVE: number[];
	};
	expiresAt: Temporal.Instant;
	closedAt: Temporal.Instant | null;
	/** Whether the owner's activity has concluded (e.g. the match was finalized). */
	inactive: boolean;
	isLookingForMembers: boolean;
	/** A site helpdesk thread, the only kind of room a user banned from the site keeps. */
	isOpenToBannedUsers: boolean;
}

type ChatRoomRow = Tables["ChatRoom"];

/** Resolves a room's participants, title and access live from its owning entity; `null` when the owner row is gone. */
export async function resolve(roomId: number): Promise<ResolvedRoom | null> {
	const [room] = await resolveAll([roomId]);

	return room ?? null;
}

/**
 * Resolves a room for the current user. A user banned from the site only gets their helpdesk threads.
 * @throws {Response} 404 if it does not resolve or is closed to the banned user, 403 without the permission.
 */
export async function requireRoom(
	roomId: number,
	permission: keyof ResolvedRoom["permissions"],
): Promise<ResolvedRoom> {
	const room = notFoundIfNullish(await resolve(roomId));
	const user = getUser();
	if (user && !isOpenToUser(room, user.id)) notFound();
	requirePermission(room, permission);

	return room;
}

/** Rooms the user currently participates in (unexpired and unclosed), only their helpdesk threads while banned from the site and none once staff revoked those. */
export async function findAllByUserId(userId: number): Promise<ResolvedRoom[]> {
	const roomIds = await ChatRepository.findAllOpenRoomIdsByUserId(userId);

	const resolved = await resolveAll(roomIds);

	return resolved.filter(
		(room) =>
			isOpenToUser(room, userId) &&
			((room.type !== "SQ_GROUP" && room.type !== "TOURNAMENT_TEAM") ||
				room.participantUserIds.length >= 2),
	);
}

/** Whether a site ban leaves the user the room: every room without a ban, only their site helpdesk threads with one and none once staff revoked those. */
export function isOpenToUser(
	room: Pick<ResolvedRoom, "isOpenToBannedUsers">,
	userId: number,
) {
	if (!Bans.isBanned(userId)) return true;

	return room.isOpenToBannedUsers && !Bans.isHelpdeskRevoked(userId);
}

/** Resolves many rooms at once; a room whose owner row is gone is left out. */
export async function resolveAll(roomIds: number[]): Promise<ResolvedRoom[]> {
	if (roomIds.length === 0) return [];

	const rooms = await ChatRepository.findAllRoomsByIds(roomIds);

	const byType = (type: ChatRoomType) =>
		rooms.filter((room) => room.type === type);

	const resolved = [
		...(await resolveSqGroupRooms(byType("SQ_GROUP"))),
		...(await resolveSqMatchRooms(byType("SQ_MATCH"))),
		...(await resolveTournamentMatchRooms(byType("TOURNAMENT_MATCH"))),
		...(await resolveTournamentTeamRooms(byType("TOURNAMENT_TEAM"))),
		...(await resolveTournamentBroadcastRooms(byType("TOURNAMENT_BROADCAST"))),
		...(await resolveScrimRooms(byType("SCRIM"))),
		...(await resolveLobbyRooms(byType("LOBBY"))),
		...(await resolveLobbyTeamRooms(byType("LOBBY_TEAM"))),
		...(await resolveHelpdeskRooms(byType("HELPDESK_POST"), "chatRoomId")),
		...(await resolveHelpdeskRooms(
			byType("HELPDESK_NOTES"),
			"internalChatRoomId",
		)),
	];

	return resolved.sort((a, b) => a.roomId - b.roomId);
}

async function resolveSqGroupRooms(
	rooms: ChatRoomRow[],
): Promise<ResolvedRoom[]> {
	if (rooms.length === 0) return [];

	const owners = await SQGroupRepository.findAllByChatRoomIds(
		rooms.map((room) => room.id),
	);

	return joinOwners(rooms, owners, (owner) => ({
		titleParams: {},
		url: SENDOUQ_LOOKING_PAGE,
		imageUrl: null,
		participantUserIds: owner.members.map((member) => member.userId),
		observerUserIds: [],
		// derived live instead of a persisted flag: a dead group can never chat again
		inactive: owner.status === "INACTIVE",
	}));
}

async function resolveSqMatchRooms(
	rooms: ChatRoomRow[],
): Promise<ResolvedRoom[]> {
	if (rooms.length === 0) return [];

	const owners = await SQMatchRepository.findAllByChatRoomIds(
		rooms.map((room) => room.id),
	);

	return joinOwners(rooms, owners, (owner, room) => ({
		inactive: Boolean(room.inactive),
		titleParams: { matchId: String(owner.id) },
		url: sendouQMatchPage(owner.id),
		imageUrl: null,
		participantUserIds: owner.members.map((member) => member.userId),
		observerUserIds: [],
	}));
}

async function resolveTournamentMatchRooms(
	rooms: ChatRoomRow[],
): Promise<ResolvedRoom[]> {
	if (rooms.length === 0) return [];

	const owners = await TournamentMatchRepository.findAllByChatRoomIds(
		rooms.map((room) => room.id),
	);

	// the opponent team ids come from the already-fetched match rows; they are
	// never used as search predicates (see the resolver SQL spike)
	const teamIds = R.unique(
		owners.flatMap((owner) =>
			[owner.opponentOne?.id, owner.opponentTwo?.id].filter(
				(id): id is number => typeof id === "number",
			),
		),
	);
	const members =
		await TournamentTeamRepository.findAllMembersByTeamIds(teamIds);
	const organizers =
		await TournamentRepository.findOrganizerPermissionsByTournamentIds(
			R.unique(owners.map((owner) => owner.tournamentId)),
		);

	return joinOwners(rooms, owners, (owner, room) => {
		const opponentTeamIds = [
			owner.opponentOne?.id,
			owner.opponentTwo?.id,
		].filter((id): id is number => typeof id === "number");
		const permissions = organizers.get(owner.tournamentId);

		return {
			inactive: Boolean(room.inactive),
			titleParams: {
				tournamentName: owner.tournamentName,
				matchId: String(owner.id),
			},
			url: tournamentMatchPage({
				tournamentId: owner.tournamentId,
				matchId: owner.id,
			}),
			imageUrl: owner.logoUrl,
			participantUserIds: members
				.filter((member) => opponentTeamIds.includes(member.tournamentTeamId))
				.map((member) => member.userId),
			// streamers cast the matches, so they observe them as well
			observerUserIds: permissions?.MANAGE_MATCHES ?? [],
			labelByUserId: organizerLabels(permissions),
		};
	});
}

async function resolveTournamentTeamRooms(
	rooms: ChatRoomRow[],
): Promise<ResolvedRoom[]> {
	if (rooms.length === 0) return [];

	const owners = await TournamentTeamRepository.findAllByChatRoomIds(
		rooms.map((room) => room.id),
	);

	const organizers =
		await TournamentRepository.findOrganizerPermissionsByTournamentIds(
			R.unique(owners.map((owner) => owner.tournamentId)),
		);

	return joinOwners(rooms, owners, (owner) => ({
		titleParams: {
			teamName: owner.name,
			tournamentName: owner.tournamentName,
		},
		url: owner.isLooking
			? tournamentSubsPage(owner.tournamentId)
			: tournamentTeamPage({
					tournamentId: owner.tournamentId,
					tournamentTeamId: owner.id,
				}),
		imageUrl: owner.logoUrl,
		participantUserIds: owner.members.map((member) => member.userId),
		observerUserIds: organizers.get(owner.tournamentId)?.ORGANIZE ?? [],
		labelByUserId: organizerLabels(organizers.get(owner.tournamentId)),
		inactive: Boolean(owner.isFinalized),
		isLookingForMembers: Boolean(owner.isLooking),
	}));
}

async function resolveTournamentBroadcastRooms(
	rooms: ChatRoomRow[],
): Promise<ResolvedRoom[]> {
	if (rooms.length === 0) return [];

	const owners = await BroadcastRepository.findAllByChatRoomIds(
		rooms.map((room) => room.id),
	);

	const organizers =
		await TournamentRepository.findOrganizerPermissionsByTournamentIds(
			R.unique(owners.map((owner) => owner.tournamentId)),
		);

	return joinOwners(rooms, owners, (owner) => {
		// `undefined` once the cast account was removed from the tournament
		const channel = CastChannel.list(owner.castAccounts).find((castChannel) =>
			LiveStream.isSameAccount(castChannel, owner),
		);

		return {
			titleParams: {
				channelName: channel?.name ?? owner.account,
				tournamentName: owner.tournamentName,
			},
			url: channel
				? broadcastDashboardPage({
						tournamentId: owner.tournamentId,
						slug: channel.slug,
					})
				: tournamentBroadcastsPage(owner.tournamentId),
			imageUrl: owner.logoUrl,
			participantUserIds:
				organizers.get(owner.tournamentId)?.MANAGE_MATCHES ?? [],
			observerUserIds: [],
			inactive: Boolean(owner.isFinalized) || !channel,
		};
	});
}

async function resolveScrimRooms(
	rooms: ChatRoomRow[],
): Promise<ResolvedRoom[]> {
	if (rooms.length === 0) return [];

	const owners = await ScrimPostRepository.findAllByChatRoomIds(
		rooms.map((room) => room.id),
	);

	return joinOwners(rooms, owners, (owner, room) => ({
		inactive: Boolean(room.inactive),
		titleParams: {
			startsAt: String(
				instantToSeconds(owner.acceptedRequestStartsAt ?? owner.startsAt),
			),
		},
		url: scrimPage(owner.id),
		imageUrl: null,
		participantUserIds: [
			...owner.postUsers.map((user) => user.userId),
			...owner.acceptedRequestUsers.map((user) => user.userId),
		],
		observerUserIds: [],
	}));
}

async function resolveLobbyRooms(
	rooms: ChatRoomRow[],
): Promise<ResolvedRoom[]> {
	if (rooms.length === 0) return [];

	const owners = await LobbyRepository.findAllByChatRoomIds(
		rooms.map((room) => room.id),
	);

	return joinOwners(rooms, owners, (owner) => ({
		titleParams: { name: owner.name },
		url: lobbyPage(owner.id),
		imageUrl: null,
		// leaving after playing a set keeps the chat, only a kick takes it away
		participantUserIds: R.unique(
			[...owner.participants, ...owner.leftUsers].map(
				(participant) => participant.userId,
			),
		),
		observerUserIds: [],
		inactive: owner.endedAt !== null,
	}));
}

async function resolveLobbyTeamRooms(
	rooms: ChatRoomRow[],
): Promise<ResolvedRoom[]> {
	if (rooms.length === 0) return [];

	const owners = await LobbyMatchRepository.findAllTeamChatsByChatRoomIds(
		rooms.map((room) => room.id),
	);

	return joinOwners(rooms, owners, (owner) => ({
		titleParams: { name: owner.lobbyName, side: owner.side },
		url: lobbyPage(owner.lobbyId),
		imageUrl: null,
		participantUserIds: owner.userIds,
		observerUserIds: [],
		inactive: owner.isInactive,
	}));
}

/** A post's thread (`chatRoomId`) has its requester (and on a tournament post their team) as the participants, its notes room (`internalChatRoomId`) only the handlers. Handlers observe and post in both, neither takes messages once the post is resolved. */
async function resolveHelpdeskRooms(
	rooms: ChatRoomRow[],
	column: "chatRoomId" | "internalChatRoomId",
): Promise<ResolvedRoom[]> {
	if (rooms.length === 0) return [];

	const owners = await HelpdeskRepository.findAllByChatRoomIds(
		rooms.map((room) => room.id),
		column,
	);
	const organizers =
		await TournamentRepository.findOrganizerPermissionsByTournamentIds(
			R.unique(
				owners.flatMap((owner) =>
					owner.tournamentId === null ? [] : [owner.tournamentId],
				),
			),
		);

	return joinOwners(rooms, owners, (owner) => {
		const handlerIds =
			owner.tournamentId === null
				? SITE_STAFF_IDS
				: (organizers.get(owner.tournamentId)?.ORGANIZE ?? []);
		const isThread = column === "chatRoomId";
		const handlerLabel = owner.tournamentId === null ? "Staff" : "TO";

		return {
			titleParams: { postId: String(owner.id) },
			url: helpdeskPostPageOf(owner),
			imageUrl: null,
			participantUserIds: isThread ? owner.requesterIds : [],
			observerUserIds: handlerIds,
			postingObserverUserIds: isThread
				? HelpdeskPost.answererIdsOf(
						{
							...owner,
							isAuthorBannedByStaff: Bans.isBannedByStaff(owner.authorId),
						},
						handlerIds,
					)
				: handlerIds,
			labelByUserId: isThread
				? R.mapToObj(handlerIds, (userId) => [userId, handlerLabel])
				: {},
			inactive: owner.resolvedAt !== null,
			acceptsMessages: owner.resolvedAt === null,
			isOpenToBannedUsers: isThread && owner.tournamentId === null,
		};
	});
}

function joinOwners<T extends { chatRoomId: number }>(
	rooms: ChatRoomRow[],
	owners: T[],
	build: (
		owner: T,
		room: ChatRoomRow,
	) => Pick<ResolvedRoom, "titleParams" | "url" | "imageUrl" | "inactive"> & {
		participantUserIds: number[];
		observerUserIds: number[];
		/** Observers who may post in a room whose observers post, all of them (site staff included) when left out. */
		postingObserverUserIds?: number[];
		/** `false` closes the room to new messages while its owner says so (a resolved helpdesk post). */
		acceptsMessages?: boolean;
	} & Partial<
			Pick<
				ResolvedRoom,
				"labelByUserId" | "isLookingForMembers" | "isOpenToBannedUsers"
			>
		>,
): ResolvedRoom[] {
	const ownerByRoomId = new Map(
		owners.map((owner) => [owner.chatRoomId, owner]),
	);

	return rooms.flatMap((room) => {
		const owner = ownerByRoomId.get(room.id);
		if (!owner) return [];

		const {
			observerUserIds,
			postingObserverUserIds,
			labelByUserId,
			acceptsMessages,
			...built
		} = build(owner, room);

		return {
			roomId: room.id,
			type: room.type,
			expiresAt: room.expiresAt,
			closedAt: room.closedAt,
			isLookingForMembers: false,
			isOpenToBannedUsers: false,
			...built,
			labelByUserId: nonParticipantLabels(
				labelByUserId ?? {},
				built.participantUserIds,
			),
			permissions: permissionsOf({
				room,
				participantUserIds: built.participantUserIds,
				observerUserIds,
				postingObserverUserIds,
				acceptsMessages,
			}),
		};
	});
}

/** Labels the tournament's organizers "TO" and its streamers "Stream". */
function organizerLabels(
	permissions?: Pick<
		ReturnType<typeof organizerPermissions>,
		"ORGANIZE" | "MANAGE_MATCHES"
	>,
) {
	const labelByUserId: Record<number, string> = {};
	if (!permissions) return labelByUserId;

	// MANAGE_MATCHES holds the organizers too, so the "TO" pass overwrites theirs
	for (const userId of permissions.MANAGE_MATCHES) {
		labelByUserId[userId] = "Stream";
	}
	for (const userId of permissions.ORGANIZE) {
		labelByUserId[userId] = "TO";
	}

	return labelByUserId;
}

/** Role labels apply to non-participant authors only (e.g. a TO posting into a match chat). */
function nonParticipantLabels(
	labelByUserId: Record<number, string>,
	participantUserIds: number[],
) {
	const participantIds = new Set(participantUserIds);

	return R.omitBy(labelByUserId, (_label, userId) =>
		participantIds.has(Number(userId)),
	);
}

/**
 * Who may view, post to and observe a room, given the participants and observers its owner resolved to.
 * @internal
 */
export function permissionsOf(args: {
	room: Pick<ChatRoomRow, "type" | "expiresAt" | "closedAt">;
	participantUserIds: number[];
	observerUserIds: number[];
	/** Narrows who of the observers may post, see `joinOwners`. */
	postingObserverUserIds?: number[];
	acceptsMessages?: boolean;
}): ResolvedRoom["permissions"] {
	const closed = args.room.closedAt !== null;
	const expired =
		Temporal.Instant.compare(args.room.expiresAt, Temporal.Now.instant()) <= 0;
	const postingClosed = closed || expired || args.acceptsMessages === false;
	// site staff read every room for moderation
	const OBSERVE = R.unique([...args.observerUserIds, ...SITE_STAFF_IDS]);
	const observersMayPost = OBSERVER_POSTABLE_ROOM_TYPES.includes(
		args.room.type,
	);

	return {
		VIEW: closed ? OBSERVE : R.unique([...args.participantUserIds, ...OBSERVE]),
		POST: postingClosed
			? []
			: R.unique([
					...args.participantUserIds,
					...(observersMayPost ? (args.postingObserverUserIds ?? OBSERVE) : []),
				]),
		OBSERVE,
	};
}
