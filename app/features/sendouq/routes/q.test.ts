import { describe, expect, test } from "vitest";
import * as SQGroupFactory from "~/db/seed/factories/SQGroupFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import { wrappedAction, wrappedLoader } from "~/utils/Test";
import { SENDOUQ_LOOKING_PAGE, SENDOUQ_PREPARING_PAGE } from "~/utils/urls";
import { action as rawFrontPageAction } from "../actions/q.server";
import { refreshSendouQInstance, SendouQ } from "../core/SendouQ.server";
import { loader as rawFrontPageLoader } from "../loaders/q.server";
import type { frontPageSchema } from "../q-action-schemas";
import { qLookingSearchParams } from "../q-search-params";
import { sendouQInviteLink } from "../q-urls";
import { pinClockInsideSeason } from "../tests/season-clock";

const frontPageAction = wrappedAction<typeof frontPageSchema>({
	action: rawFrontPageAction,
});

const frontPageLoader = wrappedLoader<
	Awaited<ReturnType<typeof rawFrontPageLoader>>
>({
	loader: rawFrontPageLoader,
});

describe("JOIN_TEAM", () => {
	pinClockInsideSeason();

	test("redirects a member using their own group's invite link to the group", async () => {
		const admin = await UserFactory.createAdmin();
		const group = await SQGroupFactory.create({
			status: "PREPARING",
			memberUserIds: [admin.id],
		});
		await refreshSendouQInstance();
		const inviteCode = SendouQ.findOwnGroup(admin.id)!.inviteCode;

		const response = await frontPageAction(
			{ _action: "JOIN_TEAM" },
			{ user: "admin", url: sendouQInviteLink(inviteCode) },
		);

		expect(response.headers.get("Location")).toBe(SENDOUQ_PREPARING_PAGE);
		const members = await db
			.selectFrom("GroupMember")
			.select("userId")
			.where("groupId", "=", group.id)
			.execute();
		expect(members).toEqual([{ userId: admin.id }]);
	});
});

describe("loader", () => {
	pinClockInsideSeason();

	test("marks an invite code matching no group as not found", async () => {
		await UserFactory.createAdmin();

		const data = await frontPageLoader({
			user: "admin",
			url: sendouQInviteLink("BOGUSCODE"),
		});

		expect(data.groupInvitedTo).toBeNull();
	});

	test("sends a member of a looking group following another group's invite to the looking page with the joining notice", async () => {
		const admin = await UserFactory.createAdmin();
		const [other] = await UserFactory.createMany(1);
		await SQGroupFactory.create({ memberUserIds: [admin.id] });
		await SQGroupFactory.create({ memberUserIds: [other.id] });
		await refreshSendouQInstance();
		const otherInviteCode = SendouQ.findOwnGroup(other.id)!.inviteCode;

		const redirect = await frontPageLoader({
			user: "admin",
			url: sendouQInviteLink(otherInviteCode),
		}).then(
			() => null,
			(error: Error) => error.cause as Response,
		);

		expect(redirect?.headers.get("Location")).toBe(
			qLookingSearchParams.href(SENDOUQ_LOOKING_PAGE, { joining: true }),
		);
	});
});
