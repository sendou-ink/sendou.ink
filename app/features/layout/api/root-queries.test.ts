import { beforeEach, describe, expect, test, vi } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { resolveRoomList } from "~/features/chat/chat-room-list.server";
import * as ThemePalette from "~/features/theme/core/ThemePalette";
import { readQuery } from "~/utils/Test";
import { resolveLayoutData } from "../core/layout.server";
import * as queries from "./root-queries";

vi.mock("../core/layout.server", { spy: true });
vi.mock("~/features/chat/chat-room-list.server", { spy: true });

const users = UserFactory.pool();
const viewerId = () => users.id(1);

describe("viewer", () => {
	test("reads the logged in user", async () => {
		await users.create(1);

		const { user } = await readQuery(() => queries.viewer(), {
			user: viewerId(),
		});

		expect(user).toMatchObject({ id: viewerId(), preferences: {} });
	});

	test("has no user for a logged-out visitor", async () => {
		expect(await readQuery(() => queries.viewer())).toEqual({
			user: null,
			customTheme: null,
		});
	});

	test("has the custom theme of a supporter, not of a lapsed one", async () => {
		const customTheme = ThemePalette.build(ThemePalette.DEFAULT_THEME_INPUT);
		const supporter = await UserFactory.create(
			{},
			{ customTheme, patronTier: 2 },
		);
		const lapsed = await UserFactory.create({}, { customTheme });

		const ofSupporter = await readQuery(() => queries.viewer(), {
			user: supporter.id,
		});
		const ofLapsed = await readQuery(() => queries.viewer(), {
			user: lapsed.id,
		});

		expect(ofSupporter.customTheme).toEqual(customTheme);
		expect(ofLapsed.customTheme).toBeNull();
	});
});

describe("layoutData", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test("names the user the server read it for", async () => {
		const loggedIn = await readQuery(() => queries.layoutData(), {
			user: viewerId(),
		});
		const loggedOut = await readQuery(() => queries.layoutData());

		expect(loggedIn.loggedInUserId).toBe(viewerId());
		expect(loggedOut.loggedInUserId).toBeNull();
		expect(loggedOut.globalStatus).toBeNull();
	});

	test("is empty but still names the user when resolving it fails", async () => {
		vi.mocked(resolveLayoutData).mockRejectedValueOnce(new Error("db down"));

		const data = await readQuery(() => queries.layoutData(), {
			user: viewerId(),
		});

		expect(data).toMatchObject({
			loggedInUserId: viewerId(),
			sidebar: { events: [], friends: [], streams: [] },
			globalStatus: null,
		});
	});
});

describe("chatRoomList", () => {
	test("has no rooms for a logged-out visitor", async () => {
		expect(await readQuery(() => queries.chatRoomList())).toEqual([]);
	});

	test("has no rooms when resolving them fails", async () => {
		await users.create(1);
		vi.mocked(resolveRoomList).mockRejectedValueOnce(new Error("db down"));

		expect(
			await readQuery(() => queries.chatRoomList(), { user: viewerId() }),
		).toEqual([]);
	});
});
