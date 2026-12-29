import { beforeEach, describe, expect, test, vi } from "vitest";
import * as SQGroupFactory from "~/db/seed/factories/SQGroupFactory";
import * as SQMatchFactory from "~/db/seed/factories/SQMatchFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { mayHaveChanged } from "~/features/chat/revalidation-scope";
import {
	refreshSendouQInstance,
	SendouQ,
} from "~/features/sendouq/core/SendouQ.server";
import { FULL_GROUP_SIZE } from "~/features/sendouq/q-constants";
import { assertResponseErrored, callMutationAnswer } from "~/utils/Test";
import * as ReportedWeaponRepository from "../ReportedWeaponRepository.server";
import * as SQMatchRepository from "../SQMatchRepository.server";
import * as mutations from "./q-match-mutations";
import * as queries from "./q-match-queries";

vi.mock("~/features/chat/ChatSystemMessage.server", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("~/features/chat/ChatSystemMessage.server")
	>()),
	send: vi.fn(),
}));

const WEAPON_SPL_ID = 40;

const users = UserFactory.pool();
const playerId = () => users.id(1);
const enemyId = () => users.id(FULL_GROUP_SIZE + 1);
const outsiderId = () => users.id(FULL_GROUP_SIZE * 2 + 1);

describe("reportWeapon", () => {
	let matchId: number;

	beforeEach(async () => {
		await users.create(FULL_GROUP_SIZE * 2 + 1);

		const match = await SQMatchFactory.create({
			alphaUserIds: users.ids().slice(0, FULL_GROUP_SIZE),
			bravoUserIds: users.ids().slice(FULL_GROUP_SIZE, FULL_GROUP_SIZE * 2),
		});
		matchId = match.id;
	});

	const reportWeapon = ({ user = playerId(), mapIndex = 0 } = {}) =>
		callMutationAnswer(
			() =>
				mutations.reportWeapon({
					matchId,
					mapIndex,
					weaponSplId: WEAPON_SPL_ID,
				}),
			{ user },
		);

	test("saves the weapon of a match in progress", async () => {
		await reportWeapon();

		expect(await ReportedWeaponRepository.findByMatchId(matchId)).toEqual([
			expect.objectContaining({
				mapIndex: 0,
				userId: playerId(),
				weaponSplId: WEAPON_SPL_ID,
			}),
		]);
	});

	test("refuses a weapon report for a canceled match", async () => {
		await SQMatchRepository.requestCancelMatch({
			matchId,
			requestedByUserId: playerId(),
			reason: "Disconnect",
			nominatedUserIds: [],
		});
		const acceptance = await SQMatchRepository.acceptCancelMatch({
			matchId,
			acceptedByUserId: enemyId(),
			reason: "Disconnect",
			nominatedUserIds: [],
		});
		expect(acceptance.status).toBe("ACCEPTED");

		assertResponseErrored(await reportWeapon(), "Match was canceled");
		expect(await ReportedWeaponRepository.findByMatchId(matchId)).toBeNull();
	});

	test("refuses a weapon report for a map the match doesn't have", async () => {
		const match = await SQMatchRepository.findById(matchId);

		assertResponseErrored(
			await reportWeapon({ mapIndex: match!.mapList.length }),
			"Map out of range",
		);
		expect(await ReportedWeaponRepository.findByMatchId(matchId)).toBeNull();
	});

	test("refuses a weapon report of someone outside the match", async () => {
		assertResponseErrored(
			await reportWeapon({ user: outsiderId() }),
			"Not a participant of this match",
		);
		expect(await ReportedWeaponRepository.findByMatchId(matchId)).toBeNull();
	});
});

describe("lookAgain", () => {
	test("refreshes the match when a member turns out to have queued elsewhere", async () => {
		await users.create(FULL_GROUP_SIZE * 2);
		const match = await SQMatchFactory.create(
			{
				alphaUserIds: users.ids().slice(0, FULL_GROUP_SIZE),
				bravoUserIds: users.ids().slice(FULL_GROUP_SIZE, FULL_GROUP_SIZE * 2),
			},
			{ isConcluded: true },
		);
		await SQGroupFactory.create({ memberUserIds: [users.id(2)] });
		await refreshSendouQInstance();

		const answer = await callMutationAnswer(
			() =>
				mutations.lookAgain({
					matchId: match.id,
					previousGroupId: match.alphaGroup.id,
				}),
			{ user: playerId() },
		);

		assertResponseErrored(answer, "Member is already in a group");
		expect((answer as Response).headers.get("X-Revalidate")).toBe(
			queries.sqMatchDetails.key,
		);
	});
});

describe("reportScore", () => {
	test("frees the reporting group from the queue once the set is decided, not before", async () => {
		await users.create(FULL_GROUP_SIZE * 2);
		const match = await SQMatchFactory.create({
			alphaUserIds: users.ids().slice(0, FULL_GROUP_SIZE),
			bravoUserIds: users.ids().slice(FULL_GROUP_SIZE),
		});
		await refreshSendouQInstance();
		const reportNextMap = (reportedCount: number) =>
			callMutationAnswer(
				() =>
					mutations.reportScore({
						matchId: match.id,
						winnerId: match.alphaGroup.id,
						reportedCount,
					}),
				{ user: playerId() },
			);
		const { mapList } = (await SQMatchRepository.findById(match.id))!;
		const mapsToWin = Math.ceil(mapList.length / 2);

		for (let reported = 0; reported < mapsToWin - 1; reported++) {
			await reportNextMap(reported);
		}
		expect(SendouQ.findOwnGroup(playerId())).toBeDefined();

		await reportNextMap(mapsToWin - 1);
		expect(SendouQ.findOwnGroup(playerId())).toBeUndefined();
		expect(SendouQ.findOwnGroup(enemyId())).toBeDefined();
	});
});

describe("the broadcast to the other viewers of the match", () => {
	const matchKey = queries.sqMatchDetails.key;
	const chatRoomsKey = queries.sqMatchChatRooms.key;

	let match: Awaited<ReturnType<typeof createMatch>>;

	const createMatch = () =>
		SQMatchFactory.create({
			alphaUserIds: users.ids().slice(0, FULL_GROUP_SIZE),
			bravoUserIds: users.ids().slice(FULL_GROUP_SIZE, FULL_GROUP_SIZE * 2),
		});

	const reportScore = () =>
		mutations.reportScore({
			matchId: match.id,
			winnerId: match.alphaGroup.id,
			reportedCount: 0,
		});
	const reportWeapon = () =>
		mutations.reportWeapon({
			matchId: match.id,
			mapIndex: 0,
			weaponSplId: WEAPON_SPL_ID,
		});

	/** Which of the match and its chat rooms a page refetches on the broadcast sent last. */
	const refetchedOnBroadcast = () => {
		const [broadcast] = vi.mocked(ChatSystemMessage.send).mock.lastCall!;
		const { revalidateScope } = [broadcast].flat()[0];

		return [matchKey, chatRoomsKey].filter((key) =>
			mayHaveChanged(key, revalidateScope),
		);
	};

	beforeEach(async () => {
		await users.create(FULL_GROUP_SIZE * 2);
		match = await createMatch();
	});

	test.each([
		{ why: "a reported map", calls: [reportScore], expected: [matchKey] },
		{
			why: "an undone map",
			calls: [
				reportScore,
				() => mutations.undoMapReport({ matchId: match.id, mapIndex: 0 }),
			],
			expected: [matchKey],
		},
		{ why: "a reported weapon", calls: [reportWeapon], expected: [] },
		{
			why: "an undone weapon",
			calls: [
				reportWeapon,
				() => mutations.undoWeaponReport({ matchId: match.id, mapIndex: 0 }),
			],
			expected: [],
		},
	])("$why refetches only what it changed", async ({ calls, expected }) => {
		for (const call of calls) {
			vi.mocked(ChatSystemMessage.send).mockClear();
			await callMutationAnswer<unknown>(call, { user: playerId() });
		}

		expect(refetchedOnBroadcast()).toEqual(expected);
	});
});
