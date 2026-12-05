import { beforeEach, describe, expect, test, vi } from "vitest";
import { STAFF_TEST_ID } from "~/db/seed/constants";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import type { TestUser } from "~/utils/Test";
import { wrappedAction } from "~/utils/Test";
import * as AdminRepository from "../AdminRepository.server";
import type { adminActionSchema } from "../admin-schemas";
import { action } from "./admin.server";

const adminAction = wrappedAction<typeof adminActionSchema>({
	action,
	isJsonSubmission: true,
});

const FORBIDDEN = "Response thrown with status code: 403";
const UNAUTHORIZED = "Response thrown with status code: 401";

const users = UserFactory.pool();
const targetId = () => users.id(1);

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
		// a ban is announced to the mod channel when the webhook is configured
		vi.stubEnv("MOD_DISCORD_WEBHOOK_URL", "");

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

	test.each([
		{ why: "a regular user", actor: "regular" as const, error: FORBIDDEN },
		{ why: "a logged-out visitor", actor: undefined, error: UNAUTHORIZED },
	])("rejects $why banning a user", async ({ actor, error }) => {
		await expect(ban(actor)).rejects.toThrow(error);

		expect(await isTargetBanned()).toBe(false);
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
