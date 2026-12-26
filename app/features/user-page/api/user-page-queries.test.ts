import { beforeEach, describe, expect, test } from "vitest";
import { STAFF_TEST_ID } from "~/db/seed/constants";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as UserReportFactory from "~/db/seed/factories/UserReportFactory";
import { readQuery, type TestUser } from "~/utils/Test";
import * as queries from "./user-page-queries";

const users = UserFactory.pool();
const targetId = () => users.id(1);
const reporterId = () => users.id(2);

describe("userAdminInfo", () => {
	const loadAdminTab = (user: TestUser | undefined) =>
		readQuery(() => queries.userAdminInfo(String(targetId())), { user });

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
		{ why: "a regular user", actor: () => "regular" as const, status: 403 },
		{ why: "the user the page is about", actor: targetId, status: 403 },
		{ why: "a logged-out visitor", actor: () => undefined, status: 401 },
	])("rejects $why", async ({ actor, status }) => {
		await expect(loadAdminTab(actor())).rejects.toMatchObject({ status });
	});
});

describe("userPageRedirect", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test("redirects a page opened by id to the user's custom URL", async () => {
		await UserFactory.updateProfile(targetId(), { customUrl: "custom" });

		const response = await readQuery(() =>
			queries.userPageRedirect(
				String(targetId()),
				`/u/${targetId()}/builds?page=2`,
			),
		).catch((error: unknown) => error);

		expect((response as Response).headers.get("Location")).toBe(
			"/u/custom/builds?page=2",
		);
	});

	test("keeps a page opened by its preferred identifier", async () => {
		expect(
			await readQuery(() =>
				queries.userPageRedirect(String(targetId()), `/u/${targetId()}/builds`),
			),
		).toBeNull();
	});
});
