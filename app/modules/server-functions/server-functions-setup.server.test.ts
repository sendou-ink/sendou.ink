import { configureServerFunctionsServer } from "@solidjs/web/server-functions/server";
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as Bans from "~/features/ban/core/Bans.server";
import { withNoUser, withUserId } from "~/utils/Test";
import "./server-functions-setup.server";

const FLIGHT_DATA = { data: "of the claimed page" };

vi.mock("@solidjs/web/server-functions/server", () => ({
	configureServerFunctionsServer: vi.fn(),
}));

vi.mock("@solidjs/router/server", () => ({
	createFlightDataCollector: () => async () => FLIGHT_DATA,
}));

vi.mock("~/routes", () => ({ routes: [] }));

const { collectFlightData } = vi.mocked(configureServerFunctionsServer).mock
	.calls[0][0] as { collectFlightData: (...args: unknown[]) => unknown };

const users = UserFactory.pool();
const staffId = () => users.id(1);
const userId = () => users.id(2);

describe("collectFlightData", () => {
	beforeEach(async () => {
		await users.create(2);
		await Bans.refresh();
	});

	test("answers a user's mutation with the data of the page they claim", async () => {
		expect(await withUserId(userId(), () => collectFlightData())).toBe(
			FLIGHT_DATA,
		);
	});

	test("answers an anonymous mutation with the data of the page it claims", async () => {
		expect(await withNoUser(() => collectFlightData())).toBe(FLIGHT_DATA);
	});

	test("collects nothing for a banned user", async () => {
		await UserFactory.grant(userId(), {
			ban: { banned: 1, bannedReason: null, bannedByUserId: staffId() },
		});
		await Bans.refresh();

		expect(
			await withUserId(userId(), () => collectFlightData()),
		).toBeUndefined();
	});
});
