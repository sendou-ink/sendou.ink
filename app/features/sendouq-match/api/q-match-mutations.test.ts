import { beforeEach, describe, expect, test } from "vitest";
import * as SQGroupFactory from "~/db/seed/factories/SQGroupFactory";
import * as SQMatchFactory from "~/db/seed/factories/SQMatchFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { refreshSendouQInstance } from "~/features/sendouq/core/SendouQ.server";
import { FULL_GROUP_SIZE } from "~/features/sendouq/q-constants";
import { assertResponseErrored, callMutationAnswer } from "~/utils/Test";
import * as ReportedWeaponRepository from "../ReportedWeaponRepository.server";
import * as SQMatchRepository from "../SQMatchRepository.server";
import * as mutations from "./q-match-mutations";
import * as queries from "./q-match-queries";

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
			queries.sqMatch.key,
		);
	});
});
