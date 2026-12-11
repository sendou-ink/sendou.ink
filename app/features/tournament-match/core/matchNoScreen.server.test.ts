import { beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { cachedMatchNoScreen } from "./matchNoScreen.server";

const users = UserFactory.pool();

const regularPlayerId = () => users.id(1);
const avoidingPlayerId = () => users.id(2);

let matchId = 900_000;

describe("cachedMatchNoScreen", () => {
	beforeEach(async () => {
		await users.create(2);
		await UserFactory.grant(avoidingPlayerId(), { noScreen: "ENABLED" });
		matchId++;
	});

	test("keeps Screen allowed when a sub who avoids it joins after the first look", async () => {
		const firstLook = await cachedMatchNoScreen({
			matchId,
			opponentOneId: 1,
			opponentTwoId: 2,
			playerIds: [regularPlayerId()],
		});

		const afterSubJoined = await cachedMatchNoScreen({
			matchId,
			opponentOneId: 1,
			opponentTwoId: 2,
			playerIds: [regularPlayerId(), avoidingPlayerId()],
		});

		expect(firstLook).toBe(false);
		expect(afterSubJoined).toBe(false);
	});

	test("keeps Screen banned when the player who avoids it leaves after the first look", async () => {
		const firstLook = await cachedMatchNoScreen({
			matchId,
			opponentOneId: 1,
			opponentTwoId: 2,
			playerIds: [regularPlayerId(), avoidingPlayerId()],
		});

		const afterPlayerLeft = await cachedMatchNoScreen({
			matchId,
			opponentOneId: 1,
			opponentTwoId: 2,
			playerIds: [regularPlayerId()],
		});

		expect(firstLook).toBe(true);
		expect(afterPlayerLeft).toBe(true);
	});
});
