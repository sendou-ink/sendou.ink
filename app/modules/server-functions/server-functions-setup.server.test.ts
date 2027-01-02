import { configureServerFunctionsServer } from "@solidjs/web/server-functions/server";
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as Bans from "~/features/ban/core/Bans.server";
import { withNoUser, withUserId } from "~/utils/Test";
import "./server-functions-setup.server";

const FLIGHT_DATA = { data: "of the claimed page" };

const collected = vi.hoisted(() => ({
	current: {} as Record<string, unknown>,
}));

vi.mock("@solidjs/web/server-functions/server", () => ({
	configureServerFunctionsServer: vi.fn(),
}));

vi.mock("@solidjs/router/server", () => ({
	createFlightDataCollector: () => async () => collected.current,
}));

vi.mock("~/modules/page-routes/file-routes", () => ({ routes: [] }));

const { collectFlightData } = vi.mocked(configureServerFunctionsServer).mock
	.calls[0][0] as { collectFlightData: (...args: unknown[]) => unknown };

const users = UserFactory.pool();
const staffId = () => users.id(1);
const userId = () => users.id(2);

describe("collectFlightData", () => {
	beforeEach(async () => {
		collected.current = FLIGHT_DATA;
		await users.create(2);
		await Bans.refresh();
	});

	test("answers a user's mutation with the data of the page they claim", async () => {
		expect(await withUserId(userId(), () => collectFlightData())).toEqual(
			FLIGHT_DATA,
		);
	});

	test("answers an anonymous mutation with the data of the page it claims", async () => {
		expect(await withNoUser(() => collectFlightData())).toEqual(FLIGHT_DATA);
	});

	test("collects nothing for a banned user", async () => {
		await UserFactory.grant(userId(), {
			ban: { bannedUntil: null, bannedReason: null, bannedByUserId: staffId() },
		});
		await Bans.refresh();

		expect(
			await withUserId(userId(), () => collectFlightData()),
		).toBeUndefined();
	});

	test("answers with the results of the queries, those that threw or answered a response left out", async () => {
		collected.current = {
			read: Promise.resolve({ id: 1 }),
			redirected: Promise.reject(new Response(null, { status: 302 })),
			enveloped: Promise.resolve(new Response(null)),
			empty: Promise.resolve(undefined),
			none: Promise.resolve(null),
		};

		expect(await withNoUser(() => collectFlightData())).toEqual({
			read: { id: 1 },
			none: null,
		});
	});

	test("answers with nothing when every query threw", async () => {
		collected.current = { redirected: Promise.reject(new Error("gone")) };

		expect(await withNoUser(() => collectFlightData())).toBeUndefined();
	});
});
