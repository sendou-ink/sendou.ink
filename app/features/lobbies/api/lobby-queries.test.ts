import { subMinutes } from "date-fns";
import { beforeEach, describe, expect, test } from "vitest";
import * as LobbyFactory from "~/db/seed/factories/LobbyFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as ReportedWeaponRepository from "~/features/sendouq-match/ReportedWeaponRepository.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { readQuery, withUserId } from "~/utils/Test";
import * as LobbySet from "../core/LobbySet";
import * as LobbyMatchRepository from "../LobbyMatchRepository.server";
import * as LobbyRepository from "../LobbyRepository.server";
import * as queries from "./lobby-queries";

const SPLOOSH_O_MATIC_ID = 0;

const users = UserFactory.pool();

const hostId = () => users.id(1);
const participantId = () => users.id(2);
const visitorId = () => users.id(3);

const lobbyFormOf = (userId: number, lobbyId: number | null) =>
	readQuery(() => queries.lobbyForm(lobbyId), { user: userId });

describe("lobbyForm", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	test("the host gets the lobby to edit", async () => {
		const lobby = await LobbyFactory.create({
			hostUserId: hostId(),
			name: "Edited 8s",
		});

		const data = await lobbyFormOf(hostId(), lobby.id);

		expect(data.lobbyToEdit).toMatchObject({
			id: lobby.id,
			name: "Edited 8s",
			hasStarted: false,
			visibility: { baseVisibility: "PUBLIC" },
		});
	});

	test("a started lobby is marked as such", async () => {
		const lobby = await LobbyFactory.create({
			hostUserId: hostId(),
			startsAt: dateToDatabaseTimestamp(subMinutes(new Date(), 10)),
		});

		const data = await lobbyFormOf(hostId(), lobby.id);

		expect(data.lobbyToEdit?.hasStarted).toBe(true);
	});

	test.each([
		{ why: "a participant", userId: participantId },
		{ why: "a visitor", userId: visitorId },
	])("$why can't edit the lobby", async ({ userId }) => {
		const lobby = await LobbyFactory.create(
			{ hostUserId: hostId() },
			{ signedUpUserIds: [participantId()] },
		);

		await expect(lobbyFormOf(userId(), lobby.id)).rejects.toMatchObject({
			status: 403,
		});
	});

	test("the host of an ended lobby can't edit it", async () => {
		const lobby = await LobbyFactory.create(
			{ hostUserId: hostId() },
			{ isEnded: true },
		);

		await expect(lobbyFormOf(hostId(), lobby.id)).rejects.toMatchObject({
			status: 403,
		});
	});

	test("an unknown lobby is not found", async () => {
		await expect(lobbyFormOf(hostId(), 999_999)).rejects.toMatchObject({
			status: 404,
		});
	});

	test("without a lobby to edit there is none", async () => {
		const data = await lobbyFormOf(hostId(), null);

		expect(data.lobbyToEdit).toBeNull();
	});
});

describe("lobbyView", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	const lobbyOf = (userId: number, lobbyId: number, shareKey: string | null) =>
		readQuery(() => queries.lobbyView(String(lobbyId), shareKey), {
			user: userId,
		});
	const shareKeyOf = async (lobbyId: number) =>
		(await withUserId(hostId(), () => LobbyRepository.findById(lobbyId)))
			?.shareKey ?? null;

	test("friend codes go to the participants only", async () => {
		const lobby = await LobbyFactory.create(
			{ hostUserId: hostId() },
			{ signedUpUserIds: [participantId()] },
		);

		const forParticipant = await lobbyOf(participantId(), lobby.id, null);
		const forVisitor = await lobbyOf(visitorId(), lobby.id, null);

		expect(forParticipant.friendCodes[hostId()]).toEqual(expect.any(String));
		expect(forVisitor.friendCodes).toEqual({});
	});

	test("a link-only lobby opened without its key is forbidden", async () => {
		const lobby = await LobbyFactory.create({
			hostUserId: hostId(),
			visibility: "LINK_ONLY",
		});

		await expect(lobbyOf(visitorId(), lobby.id, null)).rejects.toMatchObject({
			status: 403,
		});
	});

	test("a link-only lobby opens through its key", async () => {
		const lobby = await LobbyFactory.create({
			hostUserId: hostId(),
			visibility: "LINK_ONLY",
		});

		const data = await lobbyOf(
			visitorId(),
			lobby.id,
			await shareKeyOf(lobby.id),
		);

		expect(data.lobby.id).toBe(lobby.id);
	});

	test("the host opening a link-only lobby without its key is taken to its invite link", async () => {
		const lobby = await LobbyFactory.create({
			hostUserId: hostId(),
			visibility: "LINK_ONLY",
		});
		const shareKey = await shareKeyOf(lobby.id);

		const response: Response = await lobbyOf(hostId(), lobby.id, null).catch(
			(error) => error,
		);

		expect(response.headers.get("Location")).toContain(`key=${shareKey}`);
	});

	test("an unknown lobby is not found", async () => {
		await expect(lobbyOf(hostId(), 999_999, null)).rejects.toMatchObject({
			status: 404,
		});
	});
});

describe("lobbyWeapons", () => {
	beforeEach(async () => {
		await users.create(8);
	});

	const weaponsOf = (
		userId: number,
		lobbyId: number,
		shareKey: string | null,
	) =>
		readQuery(() => queries.lobbyWeapons(String(lobbyId), shareKey), {
			user: userId,
		});

	test("a link-only lobby read without its key is forbidden", async () => {
		const lobby = await LobbyFactory.create({
			hostUserId: hostId(),
			visibility: "LINK_ONLY",
		});

		await expect(weaponsOf(visitorId(), lobby.id, null)).rejects.toMatchObject({
			status: 403,
		});
	});

	test("a link-only lobby read through its key answers", async () => {
		const lobby = await LobbyFactory.create({
			hostUserId: hostId(),
			visibility: "LINK_ONLY",
		});
		const shareKey =
			(await withUserId(hostId(), () => LobbyRepository.findById(lobby.id)))
				?.shareKey ?? null;

		const data = await weaponsOf(visitorId(), lobby.id, shareKey);

		expect(data.reportedWeapons).toEqual([]);
	});

	test("leaderboard shows Sploosh-o-matic (weapon id 0) as a played weapon", async () => {
		const lobby = await LobbyFactory.create(
			{
				hostUserId: hostId(),
				startsAt: dateToDatabaseTimestamp(subMinutes(new Date(), 1)),
			},
			{
				signedUpUserIds: users.ids(8).slice(1),
				checkedInUserIds: users.ids(8),
				playedSetCount: 1,
			},
		);
		const [set] = await LobbyMatchRepository.findAllSetsByLobbyId(lobby.id);
		const playedMap = set!.games.find((game) => game.winnerSide)!;

		await withUserId(hostId(), () =>
			ReportedWeaponRepository.upsertOwnLobby({
				lobbySetId: set!.id,
				mapIndex: playedMap.index,
				weaponSplId: SPLOOSH_O_MATIC_ID,
			}),
		);

		const { leaderboard } = await weaponsOf(hostId(), lobby.id, null);

		expect(
			leaderboard.find((row) => row.userId === hostId())?.weaponSplIds,
		).toEqual([SPLOOSH_O_MATIC_ID]);
	});
});

describe("lobbyScannedTimelines", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	const linkOnlyLobby = () =>
		LobbyFactory.create({ hostUserId: hostId(), visibility: "LINK_ONLY" });
	const timelinesOf = (
		lobbyId: number,
		{
			shareKey = null,
			setId = 1,
		}: { shareKey?: string | null; setId?: number },
	) =>
		readQuery(
			() => queries.lobbyScannedTimelines(String(lobbyId), shareKey, setId),
			{ user: visitorId() },
		);

	test("a link-only lobby read without its key is forbidden", async () => {
		const lobby = await linkOnlyLobby();

		await expect(timelinesOf(lobby.id, {})).rejects.toMatchObject({
			status: 403,
		});
	});

	test("a link-only lobby read through its key answers", async () => {
		const lobby = await linkOnlyLobby();
		const shareKey =
			(await withUserId(hostId(), () => LobbyRepository.findById(lobby.id)))
				?.shareKey ?? null;

		expect(await timelinesOf(lobby.id, { shareKey })).toEqual([]);
	});

	test("an invalid set id is not found", async () => {
		const lobby = await LobbyFactory.create({ hostUserId: hostId() });

		await expect(
			timelinesOf(lobby.id, { setId: Number.NaN }),
		).rejects.toMatchObject({ status: 404 });
	});
});

describe("lobbyChatRooms", () => {
	beforeEach(async () => {
		await users.create(9);
	});

	const playerIds = () => users.ids(8);
	const outsiderId = () => users.id(9);

	const startedLobby = (
		options: { playedSetCount?: number; leftUserIds?: number[] } = {},
	) =>
		LobbyFactory.create(
			{
				hostUserId: playerIds()[0],
				startsAt: dateToDatabaseTimestamp(subMinutes(new Date(), 30)),
			},
			{
				signedUpUserIds: playerIds().slice(1),
				checkedInUserIds: playerIds(),
				reportedMapCount: 1,
				...options,
			},
		);
	const roomIdsOf = async (userId: number | undefined, lobbyId: number) =>
		(
			await readQuery(() => queries.lobbyChatRooms(String(lobbyId)), {
				user: userId,
			})
		).map((chatRoom) => chatRoom.room.id);
	const lobbyRoomIdOf = async (lobbyId: number, hostUserId: number) =>
		(await withUserId(hostUserId, () => LobbyRepository.findById(lobbyId)))
			?.chatRoomId;

	test("a participant before the start gets the lobby's room", async () => {
		const lobby = await LobbyFactory.create(
			{ hostUserId: hostId() },
			{ signedUpUserIds: [participantId()] },
		);

		expect(await roomIdsOf(participantId(), lobby.id)).toEqual([
			await lobbyRoomIdOf(lobby.id, hostId()),
		]);
	});

	test("a player of an unfinished set gets the lobby's room and their team's", async () => {
		const lobby = await startedLobby();
		const set = (await LobbyMatchRepository.findAllSetsByLobbyId(lobby.id))[0];
		const [alphaPlayerId] = LobbySet.playersOf(set, "ALPHA");

		expect(await roomIdsOf(alphaPlayerId, lobby.id)).toEqual([
			await lobbyRoomIdOf(lobby.id, playerIds()[0]),
			set.alphaChatRoomId,
		]);
	});

	test("one who left after playing keeps the lobby's room only", async () => {
		const lobby = await startedLobby({ playedSetCount: 1 });
		const [set] = await LobbyMatchRepository.findAllSetsByLobbyId(lobby.id);
		const [leaverId] = LobbySet.playersOf(set, "ALPHA");
		await LobbyFactory.progress(lobby.id, {
			playedSetCount: 1,
			reportedMapCount: 1,
			leftUserIds: [leaverId],
		});

		expect(await roomIdsOf(leaverId, lobby.id)).toEqual([
			await lobbyRoomIdOf(lobby.id, playerIds()[0]),
		]);
	});

	test.each([
		{ why: "an outsider", viewer: () => outsiderId() },
		{ why: "a logged out visitor", viewer: () => undefined },
	])("$why gets no rooms", async ({ viewer }) => {
		const lobby = await startedLobby();

		expect(await roomIdsOf(viewer(), lobby.id)).toEqual([]);
	});

	test("a kicked player gets no rooms", async () => {
		const lobby = await LobbyFactory.create(
			{ hostUserId: hostId() },
			{ kickedUserIds: [participantId()] },
		);

		expect(await roomIdsOf(participantId(), lobby.id)).toEqual([]);
	});
});
