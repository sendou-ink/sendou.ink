import { beforeEach, describe, expect, test, vi } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as UserReportFactory from "~/db/seed/factories/UserReportFactory";
import { assertResponseErrored, wrappedAction } from "~/utils/Test";
import * as UserReportRepository from "../UserReportRepository.server";
import { INAPPROPRIATE_NICKNAME_CATEGORY } from "../user-report-constants";
import type { reportUserSchema } from "../user-report-schemas";
import { action } from "./user-report.$id";

const reportUserAction = wrappedAction<typeof reportUserSchema>({
	action,
	isJsonSubmission: true,
});

const DESCRIPTION = "Throws matches on purpose";
const NONEXISTENT_ID = 999_999;

type ReportFields = Partial<Parameters<typeof reportUserAction>[0]>;

const users = UserFactory.pool();
const reporterId = () => users.id(1);
const reportedId = () => users.id(2);

describe("action", () => {
	const report = (
		actorId: number | undefined,
		{
			reportedUserId = reportedId(),
			...fields
		}: ReportFields & { reportedUserId?: number } = {},
	) =>
		reportUserAction(
			{
				category: "CHEATING",
				description: DESCRIPTION,
				matchId: null,
				...fields,
			},
			{ user: actorId, params: { id: String(reportedUserId) } },
		);

	const reportsOf = async (userId: number) =>
		(await UserReportRepository.findAllByReportedUserId(userId)).map(
			({ reporterUserId, category, description }) => ({
				reporterUserId,
				category,
				description,
			}),
		);

	beforeEach(async () => {
		// a report is announced to the mod channel when the webhook is configured
		vi.stubEnv("MOD_DISCORD_WEBHOOK_URL", "");

		await UserFactory.createAdmin();
		await users.create(2);
	});

	test("files a report of another user", async () => {
		const response = await report(reporterId());

		expect(response).toBeNull();
		expect(await reportsOf(reportedId())).toEqual([
			{
				reporterUserId: reporterId(),
				category: "CHEATING",
				description: DESCRIPTION,
			},
		]);
	});

	test("a new report of the same user replaces the reporter's earlier one", async () => {
		await UserReportFactory.create({
			reportedUserId: reportedId(),
			reporterUserId: reporterId(),
			category: "ALTING",
		});

		await report(reporterId());

		expect(await reportsOf(reportedId())).toEqual([
			{
				reporterUserId: reporterId(),
				category: "CHEATING",
				description: DESCRIPTION,
			},
		]);
	});

	test("rejects a logged-out visitor", async () => {
		await expect(report(undefined)).rejects.toThrow(
			"Response thrown with status code: 401",
		);

		expect(await reportsOf(reportedId())).toEqual([]);
	});

	test("rejects reporting yourself", async () => {
		const response = await report(reporterId(), {
			reportedUserId: reporterId(),
		});

		assertResponseErrored(response as Response, "Can't report yourself");
		expect(await reportsOf(reporterId())).toEqual([]);
	});

	test("rejects reporting a user who does not exist", async () => {
		await expect(
			report(reporterId(), { reportedUserId: NONEXISTENT_ID }),
		).rejects.toThrow("Response thrown with status code: 404");

		expect(await reportsOf(NONEXISTENT_ID)).toEqual([]);
	});

	test.each<{ why: string; fields: ReportFields; erroredField: string }>([
		{
			why: "the nickname category that only shows guidance",
			fields: { category: INAPPROPRIATE_NICKNAME_CATEGORY },
			erroredField: "category",
		},
		{
			why: "a SendouQ match that does not exist",
			fields: { matchId: String(NONEXISTENT_ID) },
			erroredField: "matchId",
		},
	])(
		"returns a field error for $why without filing a report",
		async ({ fields, erroredField }) => {
			const response = await report(reporterId(), fields);

			expect(response?.fieldErrors[erroredField]).toBeTruthy();
			expect(await reportsOf(reportedId())).toEqual([]);
		},
	);
});
