import { beforeEach, describe, expect, test } from "vitest";
import * as ChatRoomFactory from "~/db/seed/factories/ChatRoomFactory";
import * as SQMatchFactory from "~/db/seed/factories/SQMatchFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as VoiceSessionFactory from "~/db/seed/factories/VoiceSessionFactory";
import { callHandler } from "~/utils/Test";
import * as VoicePresence from "../core/VoicePresence.server";
import { POST } from "./api.voice.rooms.$id";

const users = UserFactory.pool();
const playerId = () => users.id(1);

beforeEach(async () => {
	await users.create(8);
});

describe("POST /api/voice/rooms/:id", () => {
	test("CONNECTED with a session of another room is refused and adds no presence", async () => {
		const matchRoomId = await createMatchRoom();
		const otherRoom = await ChatRoomFactory.create();
		const session = await VoiceSessionFactory.create({
			userId: playerId(),
			roomId: otherRoom.id,
		});

		await expect(connected(matchRoomId, session.id)).rejects.toThrow("403");

		expect(presentUserIds(matchRoomId)).not.toContain(playerId());
	});

	test("CONNECTED arriving after leaving doesn't put the user back in presence", async () => {
		const matchRoomId = await createMatchRoom();
		const session = await VoiceSessionFactory.create({
			userId: playerId(),
			roomId: matchRoomId,
		});
		await postAction(matchRoomId, {
			_action: "LEAVE",
			voiceSessionId: session.id,
			leaveReason: "LEFT",
		});

		await expect(connected(matchRoomId, session.id)).rejects.toThrow("403");

		expect(presentUserIds(matchRoomId)).not.toContain(playerId());
	});

	test("LEAVE with a session of another room is refused", async () => {
		const matchRoomId = await createMatchRoom();
		const otherRoom = await ChatRoomFactory.create();
		const session = await VoiceSessionFactory.create({
			userId: playerId(),
			roomId: otherRoom.id,
		});

		await expect(
			postAction(matchRoomId, {
				_action: "LEAVE",
				voiceSessionId: session.id,
				leaveReason: "LEFT",
			}),
		).rejects.toThrow("403");
	});
});

async function createMatchRoom() {
	const match = await SQMatchFactory.create({
		alphaUserIds: users.ids(4),
		bravoUserIds: users.ids().slice(4),
	});

	return match.chatRoomId!;
}

function postAction(roomId: number, body: Record<string, unknown>) {
	return callHandler(POST, {
		user: playerId(),
		params: { id: String(roomId) },
		body,
	});
}

function connected(roomId: number, voiceSessionId: number) {
	return postAction(roomId, {
		_action: "CONNECTED",
		voiceSessionId,
		dailySessionId: "daily-1",
	});
}

function presentUserIds(roomId: number) {
	return (
		VoicePresence.allOccupiedRooms().find((room) => room.roomId === roomId)
			?.userIds ?? []
	);
}
