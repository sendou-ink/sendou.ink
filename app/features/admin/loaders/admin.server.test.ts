import { beforeEach, describe, expect, test } from "vitest";
import {
	DEV_TEST_ID,
	REGULAR_USER_TEST_ID,
	STAFF_TEST_ID,
} from "~/db/seed/constants";
import * as ChatCustomImageFactory from "~/db/seed/factories/ChatCustomImageFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import type { SerializeFrom } from "~/utils/remix";
import { wrappedLoader } from "~/utils/Test";
import { adminSearchParams } from "../admin-search-params";
import { loader } from "./admin.server";

const adminLoader = wrappedLoader<SerializeFrom<typeof loader>>({ loader });

describe("loader", () => {
	beforeEach(async () => {
		await UserFactory.createAdmin();
		await UserFactory.createRegular();
		await UserFactory.createStaff();
		await UserFactory.createDev();
	});

	test.each([
		{ why: "the admin", user: "admin" as const },
		{ why: "staff", user: STAFF_TEST_ID },
		{ why: "a developer", user: DEV_TEST_ID },
	])("lets $why in", async ({ user }) => {
		const data = await adminLoader({ user });

		expect(data.friendCodeSearchUsers).toEqual([]);
	});

	test.each([
		{
			why: "a regular user",
			user: "regular" as const,
			error: "Response thrown with status code: 403",
		},
		{
			why: "a logged-out visitor",
			user: undefined,
			error: "Response thrown with status code: 401",
		},
	])("rejects $why", async ({ user, error }) => {
		await expect(adminLoader({ user })).rejects.toThrow(error);
	});

	test("looks up a custom chat emote with its owner for staff", async () => {
		const emote = await ChatCustomImageFactory.create({
			userId: REGULAR_USER_TEST_ID,
			kind: "EMOTE",
		});

		const data = await adminLoader({
			user: STAFF_TEST_ID,
			url: adminSearchParams.href("/admin", { chatCustomImage: emote.id }),
		});

		expect(data.chatCustomImage?.kind).toBe("EMOTE");
		expect(data.chatCustomImage?.owner.id).toBe(REGULAR_USER_TEST_ID);
	});
});
