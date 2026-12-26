import { beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as UserReportFactory from "~/db/seed/factories/UserReportFactory";
import { assertResponseErrored, callMutationAnswer } from "~/utils/Test";
import * as UserReportRepository from "../UserReportRepository.server";
import { INAPPROPRIATE_NICKNAME_CATEGORY } from "../user-report-constants";
import * as mutations from "./user-report-mutations";

const DESCRIPTION = "Throws matches on purpose";
const NONEXISTENT_ID = 999_999;

type Answer = Response & { fieldErrors?: Record<string, string> };

type ReportFields = Partial<Parameters<typeof mutations.reportUser>[0]>;

const users = UserFactory.pool();
const reporterId = () => users.id(1);
const reportedId = () => users.id(2);

describe("reportUser", () => {
	const report = (actorId: number | undefined, fields: ReportFields = {}) =>
		callMutationAnswer(
			() =>
				mutations.reportUser({
					userId: reportedId(),
					category: "CHEATING",
					description: DESCRIPTION,
					matchId: null,
					...fields,
				}),
			{ user: actorId },
		) as Promise<Answer>;

	const reportsOf = async (userId: number) =>
		(await UserReportRepository.findAllByReportedUserId(userId)).map(
			({ reporterUserId, category, description }) => ({
				reporterUserId,
				category,
				description,
			}),
		);

	beforeEach(async () => {
		await UserFactory.createAdmin();
		await users.create(2);
	});

	test("files a report of another user", async () => {
		const response = await report(reporterId());

		expect(response.fieldErrors).toBeUndefined();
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
		expect(await report(undefined)).toMatchObject({ status: 401 });

		expect(await reportsOf(reportedId())).toEqual([]);
	});

	test("rejects reporting yourself", async () => {
		const response = await report(reporterId(), { userId: reporterId() });

		assertResponseErrored(response, "Can't report yourself");
		expect(await reportsOf(reporterId())).toEqual([]);
	});

	test("rejects reporting a user who does not exist", async () => {
		expect(
			await report(reporterId(), { userId: NONEXISTENT_ID }),
		).toMatchObject({ status: 404 });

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

			expect(response.fieldErrors?.[erroredField]).toBeTruthy();
			expect(await reportsOf(reportedId())).toEqual([]);
		},
	);
});
