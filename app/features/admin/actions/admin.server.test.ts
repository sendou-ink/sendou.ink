import { beforeEach, describe, expect, test, vi } from "vitest";
import { STAFF_TEST_ID } from "~/db/seed/constants";
import * as ChatCustomImageFactory from "~/db/seed/factories/ChatCustomImageFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import * as ChatCustomImageRepository from "~/features/chat/ChatCustomImageRepository.server";
import { deleteFromS3 } from "~/features/img-upload/s3.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import type { TestUser } from "~/utils/Test";
import { wrappedAction } from "~/utils/Test";
import * as AdminRepository from "../AdminRepository.server";
import { ADMIN_ID } from "../admin-constants";
import type { adminActionSchema } from "../admin-schemas";
import { action } from "./admin.server";

vi.mock("~/features/img-upload/s3.server", () => ({
	deleteFromS3: vi.fn(),
}));

const adminAction = wrappedAction<typeof adminActionSchema>({
	action,
	isJsonSubmission: true,
});

const FORBIDDEN = "Response thrown with status code: 403";
const UNAUTHORIZED = "Response thrown with status code: 401";

const users = UserFactory.pool();
const targetId = () => users.id(1);

const modLog = () =>
	db
		.selectFrom("ModActionLog")
		.select([
			"ModActionLog.type",
			"ModActionLog.actorUserId",
			"ModActionLog.targetUserId",
			"ModActionLog.metadata",
		])
		.execute();

describe("action", () => {
	const ban = (actor: TestUser | undefined) =>
		adminAction(
			{ _action: "BAN_USER", user: targetId(), reason: "Griefing" },
			{ user: actor },
		);

	const giveTournamentOrganizer = (actor: TestUser | undefined) =>
		adminAction(
			{ _action: "TOURNAMENT_ORGANIZER", user: targetId() },
			{ user: actor },
		);

	const isTargetBanned = async () =>
		(await AdminRepository.findAllBannedUsers()).has(targetId());

	const isTargetTournamentOrganizer = async () =>
		Boolean(
			(await UserRepository.findModInfoById(targetId()))?.isTournamentOrganizer,
		);

	beforeEach(async () => {
		await UserFactory.createAdmin();
		await UserFactory.createRegular();
		await users.create(1);
		await UserFactory.createStaff();
	});

	test("staff ban a user", async () => {
		const response = await ban(STAFF_TEST_ID);

		expect(response.status).toBe(302);
		expect(await isTargetBanned()).toBe(true);
	});

	test("logs the ban in the mod log", async () => {
		await ban(STAFF_TEST_ID);

		expect(await modLog()).toEqual([
			{
				type: "BAN_USER",
				actorUserId: STAFF_TEST_ID,
				targetUserId: targetId(),
				metadata: { reason: "Griefing", expiresAt: null },
			},
		]);
	});

	test("logs the role given in the mod log", async () => {
		await giveTournamentOrganizer("admin");

		expect(await modLog()).toEqual([
			{
				type: "GIVE_ROLE",
				actorUserId: ADMIN_ID,
				targetUserId: targetId(),
				metadata: { role: "TOURNAMENT_ORGANIZER" },
			},
		]);
	});

	test.each([
		{ why: "a regular user", actor: "regular" as const, error: FORBIDDEN },
		{ why: "a logged-out visitor", actor: undefined, error: UNAUTHORIZED },
	])("rejects $why banning a user", async ({ actor, error }) => {
		await expect(ban(actor)).rejects.toThrow(error);

		expect(await isTargetBanned()).toBe(false);
		expect(await modLog()).toEqual([]);
	});

	test("the admin gives a user tournament organizer permissions", async () => {
		const response = await giveTournamentOrganizer("admin");

		expect(response.status).toBe(302);
		expect(await isTargetTournamentOrganizer()).toBe(true);
	});

	test.each([
		{ why: "staff", actor: STAFF_TEST_ID },
		{ why: "a regular user", actor: "regular" as const },
	])(
		"rejects $why giving tournament organizer permissions, an admin only action",
		async ({ actor }) => {
			await expect(giveTournamentOrganizer(actor)).rejects.toThrow(FORBIDDEN);

			expect(await isTargetTournamentOrganizer()).toBe(false);
		},
	);
});

describe("action, REMOVE_CHAT_CUSTOM_IMAGE", () => {
	const removeSticker = (customImageId: number, actor: TestUser) =>
		adminAction(
			{ _action: "REMOVE_CHAT_CUSTOM_IMAGE", customImageId },
			{ user: actor },
		);

	beforeEach(async () => {
		vi.mocked(deleteFromS3).mockClear();

		await UserFactory.createRegular();
		await users.create(1);
		await UserFactory.createStaff();
	});

	test.each(["STICKER", "EMOTE"] as const)(
		"staff remove a custom %s, its file deleted from the bucket",
		async (kind) => {
			const sticker = await ChatCustomImageFactory.create({
				userId: targetId(),
				kind,
			});

			const response = await removeSticker(sticker.id, STAFF_TEST_ID);

			expect(response.status).toBe(302);
			const removed = await ChatCustomImageRepository.findByIdWithOwner(
				sticker.id,
			);
			expect(removed?.moderatorRemovedAt).toEqual(expect.any(Number));
			expect(deleteFromS3).toHaveBeenCalledWith([removed?.fileName]);
		},
	);

	test("rejects a regular user removing a sticker", async () => {
		const sticker = await ChatCustomImageFactory.create({ userId: targetId() });

		await expect(removeSticker(sticker.id, "regular")).rejects.toThrow(
			FORBIDDEN,
		);

		const kept = await ChatCustomImageRepository.findByIdWithOwner(sticker.id);
		expect(kept?.moderatorRemovedAt).toBeNull();
		expect(deleteFromS3).not.toHaveBeenCalled();
	});

	test("404s a sticker already removed", async () => {
		const sticker = await ChatCustomImageFactory.create(
			{ userId: targetId() },
			{ isRemovedByModerator: true },
		);

		await expect(removeSticker(sticker.id, STAFF_TEST_ID)).rejects.toThrow(
			"Response thrown with status code: 404",
		);
	});
});
