import { beforeEach, describe, expect, test } from "vitest";
import {
	DEV_TEST_ID,
	REGULAR_USER_TEST_ID,
	STAFF_TEST_ID,
} from "~/db/seed/constants";
import * as ChatCustomImageFactory from "~/db/seed/factories/ChatCustomImageFactory";
import * as HelpdeskPostFactory from "~/db/seed/factories/HelpdeskPostFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { helpdeskInboxSearchParams } from "~/features/helpdesk/helpdesk-search-params";
import * as imageValidationQueries from "~/features/img-upload/api/image-validation-queries";
import { readQuery, type TestUser } from "~/utils/Test";
import { adminSearchParams } from "../admin-search-params";
import * as queries from "./admin-queries";

const noSearchParams = new URLSearchParams();

beforeEach(async () => {
	await UserFactory.createAdmin();
	await UserFactory.createRegular();
	await UserFactory.createStaff();
	await UserFactory.createDev();
});

describe("adminPage", () => {
	const read = (user: TestUser | undefined) =>
		readQuery(() => queries.adminPage(), { user });

	test.each([
		{ why: "the admin", user: "admin" as const },
		{ why: "staff", user: STAFF_TEST_ID },
		{ why: "a developer", user: DEV_TEST_ID },
	])("lets $why in", async ({ user }) => {
		expect((await read(user)).isImpersonating).toBe(false);
	});

	test.each([
		{ why: "a regular user", user: "regular" as const, status: 403 },
		{ why: "a logged-out visitor", user: undefined, status: 401 },
	])("rejects $why", async ({ user, status }) => {
		await expect(read(user)).rejects.toMatchObject({ status });
	});

	test("counts what waits for staff", async () => {
		await HelpdeskPostFactory.create({ authorId: REGULAR_USER_TEST_ID });

		expect((await read(STAFF_TEST_ID)).counts).toEqual({
			openHelpdeskPosts: 1,
			unvalidatedImages: 0,
		});
	});
});

describe("staff queries", () => {
	const inboxParams = helpdeskInboxSearchParams.parse(noSearchParams);
	const adminParams = adminSearchParams.parse(noSearchParams);

	test.each([
		{
			why: "the helpdesk inbox",
			read: () => queries.siteHelpdeskInbox(inboxParams, adminParams),
		},
		{ why: "SendouQ cancels", read: () => queries.seasonCancels() },
		{ why: "reports", read: () => queries.seasonReports() },
		{
			why: "the mod log",
			read: () => queries.modLog({ month: null, page: 1 }),
		},
		{ why: "a custom chat image", read: () => queries.chatCustomImage(1) },
		{
			why: "the image validation queue",
			read: () => imageValidationQueries.imageValidationQueue(),
		},
	])("$why is null for anyone else", async ({ read }) => {
		expect(await readQuery<unknown>(read, { user: "regular" })).toBeNull();
		expect(await readQuery<unknown>(read)).toBeNull();
	});
});

describe("siteHelpdeskInbox", () => {
	test("redirects to the first post keeping the admin page's search params", async () => {
		const post = await HelpdeskPostFactory.create({
			authorId: REGULAR_USER_TEST_ID,
		});

		const thrown = await readQuery(
			() =>
				queries.siteHelpdeskInbox(
					helpdeskInboxSearchParams.parse(noSearchParams),
					{ ...adminSearchParams.parse(noSearchParams), modLogPage: 2 },
				),
			{ user: STAFF_TEST_ID },
		).catch((error: unknown) => error);

		const url = new URL(
			(thrown as Response).headers.get("Location")!,
			"http://localhost",
		);
		expect(url.pathname).toBe("/admin");
		expect(helpdeskInboxSearchParams.parse(url).post).toBe(post.id);
		expect(adminSearchParams.parse(url).modLogPage).toBe(2);
	});
});

describe("siteHelpdeskInboxChatRooms", () => {
	const roomIds = async (postId: number | null, user: TestUser) =>
		(
			await readQuery(() => queries.siteHelpdeskInboxChatRooms(postId), {
				user,
			})
		).map((entry) => entry.room.id);

	test("gives the post's rooms to staff only", async () => {
		const post = await HelpdeskPostFactory.create({
			authorId: REGULAR_USER_TEST_ID,
		});

		expect(await roomIds(post.id, STAFF_TEST_ID)).toEqual([post.chatRoomId]);
		expect(await roomIds(post.id, "regular")).toEqual([]);
		expect(await roomIds(null, STAFF_TEST_ID)).toEqual([]);
	});
});

describe("chatCustomImage", () => {
	test("looks up a custom chat emote with its owner for staff", async () => {
		const emote = await ChatCustomImageFactory.create({
			userId: REGULAR_USER_TEST_ID,
			kind: "EMOTE",
		});

		const customImage = await readQuery(
			() => queries.chatCustomImage(emote.id),
			{ user: STAFF_TEST_ID },
		);

		expect(customImage?.kind).toBe("EMOTE");
		expect(customImage?.owner.id).toBe(REGULAR_USER_TEST_ID);
	});
});

describe("usersByFriendCode", () => {
	test("rejects a regular user", async () => {
		await expect(
			readQuery(() => queries.usersByFriendCode("1234-1234-1234"), {
				user: "regular",
			}),
		).rejects.toMatchObject({ status: 403 });
	});
});

describe("externalStreams", () => {
	test("rejects staff, an admin only page", async () => {
		await expect(
			readQuery(() => queries.externalStreams(), { user: STAFF_TEST_ID }),
		).rejects.toMatchObject({ status: 403 });
	});
});
