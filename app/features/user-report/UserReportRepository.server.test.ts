import { sub } from "date-fns";
import { beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as UserReportFactory from "~/db/seed/factories/UserReportFactory";
import * as Seasons from "~/features/mmr/core/Seasons";
import * as UserReportRepository from "./UserReportRepository.server";

const users = UserFactory.pool();
const mostReportedId = () => users.id(1);
const onceReportedId = () => users.id(2);
const reporterId = (nth: 1 | 2 | 3) => users.id(2 + nth);

describe("UserReportRepository.findTopReportedUsers", () => {
	beforeEach(async () => {
		await users.create(5);
	});

	test("ranks the season's reported users by report count with their latest report", async () => {
		const season = Seasons.currentOrPrevious()!;
		const inSeason = (days: number) => season.starts.add({ hours: 24 * days });

		await UserReportFactory.create(
			{
				reportedUserId: mostReportedId(),
				reporterUserId: reporterId(1),
				category: "ALTING",
				description: "Older report",
			},
			{ createdAt: inSeason(1) },
		);
		await UserReportFactory.create(
			{
				reportedUserId: mostReportedId(),
				reporterUserId: reporterId(2),
				category: "CHEATING",
				description: "Latest report",
			},
			{ createdAt: inSeason(2) },
		);
		await UserReportFactory.create(
			{
				reportedUserId: onceReportedId(),
				reporterUserId: reporterId(1),
				category: "HARASSMENT",
				description: "Only report",
			},
			{ createdAt: inSeason(3) },
		);
		// before the season started: left out
		await UserReportFactory.create(
			{
				reportedUserId: onceReportedId(),
				reporterUserId: reporterId(3),
			},
			{ createdAt: season.starts.subtract({ hours: 24 }) },
		);

		const topUsers = await UserReportRepository.findTopReportedUsers({
			season: season.nth,
			limit: 10,
		});

		expect(
			topUsers.map((user) => ({
				id: user.id,
				reportCount: user.reportCount,
				category: user.latestReport.category,
				description: user.latestReport.description,
			})),
		).toEqual([
			{
				id: mostReportedId(),
				reportCount: 2,
				category: "CHEATING",
				description: "Latest report",
			},
			{
				id: onceReportedId(),
				reportCount: 1,
				category: "HARASSMENT",
				description: "Only report",
			},
		]);
	});
});

describe("UserReportRepository.findRecent", () => {
	beforeEach(async () => {
		await users.create(5);
	});

	test("lists the latest reports first with reporter and reported user, up to the limit", async () => {
		await UserReportFactory.create(
			{ reportedUserId: mostReportedId(), reporterUserId: reporterId(1) },
			{ createdAt: sub(new Date(), { days: 3 }) },
		);
		await UserReportFactory.create(
			{ reportedUserId: onceReportedId(), reporterUserId: reporterId(2) },
			{ createdAt: sub(new Date(), { days: 1 }) },
		);
		await UserReportFactory.create(
			{ reportedUserId: mostReportedId(), reporterUserId: reporterId(3) },
			{ createdAt: sub(new Date(), { days: 2 }) },
		);

		const reports = await UserReportRepository.findRecent(2);

		expect(
			reports.map((report) => [report.reporter.id, report.reported.id]),
		).toEqual([
			[reporterId(2), onceReportedId()],
			[reporterId(3), mostReportedId()],
		]);
	});
});

describe("UserReportRepository.countSince", () => {
	beforeEach(async () => {
		await users.create(5);
	});

	test("counts the reports made since the given time", async () => {
		await UserReportFactory.create(
			{ reportedUserId: mostReportedId(), reporterUserId: reporterId(1) },
			{ createdAt: sub(new Date(), { hours: 30 }) },
		);
		await UserReportFactory.create(
			{ reportedUserId: mostReportedId(), reporterUserId: reporterId(2) },
			{ createdAt: sub(new Date(), { hours: 2 }) },
		);

		expect(
			await UserReportRepository.countSince(
				Temporal.Now.instant().subtract({ hours: 24 }),
			),
		).toBe(1);
	});
});
