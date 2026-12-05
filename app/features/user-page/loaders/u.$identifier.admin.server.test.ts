import type { LoaderFunctionArgs } from "react-router";
import { beforeEach, describe, expect, test } from "vitest";
import { STAFF_TEST_ID } from "~/db/seed/constants";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as UserReportFactory from "~/db/seed/factories/UserReportFactory";
import type { SerializeFrom } from "~/utils/remix";
import { wrappedLoader } from "~/utils/Test";
import { userPageMiddleware } from "../user-page-middleware.server";
import { loader } from "./u.$identifier.admin.server";

const adminTabLoader = wrappedLoader<SerializeFrom<typeof loader>>({
	loader: loaderOnUserPage,
});

const users = UserFactory.pool();
const targetId = () => users.id(1);
const reporterId = () => users.id(2);

describe("loader", () => {
	const loadAdminTab = (user: "regular" | number | undefined) =>
		adminTabLoader({ user, params: { identifier: String(targetId()) } });

	beforeEach(async () => {
		await UserFactory.createAdmin();
		await UserFactory.createRegular();
		await users.create(2);
		await UserFactory.createStaff();

		await UserReportFactory.create({
			reportedUserId: targetId(),
			reporterUserId: reporterId(),
		});
	});

	test("shows staff the reports made of the user", async () => {
		const data = await loadAdminTab(STAFF_TEST_ID);

		expect(data.reports.map((report) => report.reporterUserId)).toEqual([
			reporterId(),
		]);
	});

	test.each([
		{
			why: "a regular user",
			actor: () => "regular" as const,
			error: "Response thrown with status code: 403",
		},
		{
			why: "the user the page is about",
			actor: targetId,
			error: "Response thrown with status code: 403",
		},
		{
			why: "a logged-out visitor",
			actor: () => undefined,
			error: "Response thrown with status code: 401",
		},
	])("rejects $why", async ({ actor, error }) => {
		await expect(loadAdminTab(actor())).rejects.toThrow(error);
	});
});

// the loader reads the user the page is about from the context the /u/:identifier middleware sets up
async function loaderOnUserPage(args: LoaderFunctionArgs) {
	let result: unknown;
	await userPageMiddleware(args as any, async () => {
		result = await loader();
		return new Response();
	});

	return result;
}
