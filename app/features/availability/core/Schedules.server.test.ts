import { beforeEach, describe, expect, test } from "vitest";
import * as AvailabilityWeekFactory from "~/db/seed/factories/AvailabilityWeekFactory";
import * as ScrimPostFactory from "~/db/seed/factories/ScrimPostFactory";
import * as TeamEventFactory from "~/db/seed/factories/TeamEventFactory";
import * as TeamFactory from "~/db/seed/factories/TeamFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentMatchScheduleFactory from "~/db/seed/factories/TournamentMatchScheduleFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import type { TournamentSettings } from "~/db/tables-json";
import * as TournamentTeamRepository from "~/features/tournament/TournamentTeamRepository.server";
import { withUserId } from "~/utils/Test";
import * as Schedules from "./Schedules.server";

const users = UserFactory.pool();
const memberId = () => users.id(1);
const teammateId = () => users.id(2);
const outsiderId = () => users.id(3);
const opponentId = () => users.id(4);
const organizerId = () => users.id(5);
const viewerId = () => users.id(6);

const DAY_HOURS = 24;

/** A Monday; any fixed point works, the queries take explicit windows. */
const WEEK_STARTS_AT = Temporal.Instant.from("2027-01-25T00:00Z");

const WINDOW = {
	startsAt: WEEK_STARTS_AT,
	endsAt: WEEK_STARTS_AT.add({ hours: 7 * DAY_HOURS }),
};

const ROUND_ROBIN: TournamentSettings["bracketProgression"] = [
	{
		name: "Groups",
		type: "round_robin",
		requiresCheckIn: false,
		settings: {},
	},
];

const DOUBLE_ELIMINATION: TournamentSettings["bracketProgression"] = [
	{
		name: "Bracket",
		type: "double_elimination",
		requiresCheckIn: false,
		settings: {},
	},
];

const blocksOf = async (userId: number, window = WINDOW) =>
	(
		await Schedules.busyBlocksByUserIds({
			userIds: [userId, outsiderId()],
			...window,
		})
	).get(userId);

describe("Schedules.findVisibleByUserIds", () => {
	beforeEach(async () => {
		await users.create(6);

		await AvailabilityWeekFactory.create({
			userId: memberId(),
			weekStartsAt: WEEK_STARTS_AT,
			timezone: "UTC",
			slots: [
				{
					startsAt: WEEK_STARTS_AT.add({ hours: DAY_HOURS + 18 }),
					endsAt: WEEK_STARTS_AT.add({ hours: DAY_HOURS + 22 }),
				},
			],
		});
		const team = await TeamFactory.create({ memberUserIds: [memberId()] });
		await TeamEventFactory.create({
			teamId: team.id,
			authorId: memberId(),
			name: "VoD review",
			startsAt: WEEK_STARTS_AT.add({ hours: DAY_HOURS + 20 }),
			endsAt: WEEK_STARTS_AT.add({ hours: DAY_HOURS + 21 }),
		});
	});

	const schedulesSeenByViewer = (bypassVisibility?: boolean) =>
		Schedules.findVisibleByUserIds({
			userIds: [memberId()],
			viewerId: viewerId(),
			bypassVisibility,
			...WINDOW,
		});

	const stopSharing = () =>
		UserFactory.grant(memberId(), {
			preferences: { scheduleVisibility: { friends: false, teamIds: [] } },
		});

	test("returns the reported weeks and the commitments of a user sharing their schedule", async () => {
		const { reportedWeeks, busyByUserId } = await schedulesSeenByViewer();

		expect(reportedWeeks).toHaveLength(1);
		expect(busyByUserId.get(memberId())).toMatchObject([
			{ type: "teamEvent", name: "VoD review" },
		]);
	});

	test("leaves out both for a user not sharing their schedule, as if they never filled it in", async () => {
		await stopSharing();

		const { reportedWeeks, busyByUserId } = await schedulesSeenByViewer();

		expect(reportedWeeks).toEqual([]);
		expect(busyByUserId.get(memberId())).toBeUndefined();
	});

	test("reads every schedule when bypassing the visibility", async () => {
		await stopSharing();

		const { reportedWeeks } = await schedulesSeenByViewer(true);

		expect(reportedWeeks).toHaveLength(1);
	});
});

describe("Schedules.busyBlocksByUserIds", () => {
	beforeEach(async () => {
		await users.create(5);
	});

	test("a team event blocks every member for its span", async () => {
		const team = await TeamFactory.create({
			memberUserIds: [memberId(), teammateId()],
		});
		await TeamEventFactory.create({
			teamId: team.id,
			authorId: memberId(),
			name: "VoD review",
			startsAt: WEEK_STARTS_AT.add({ hours: DAY_HOURS }),
			endsAt: WEEK_STARTS_AT.add({ hours: DAY_HOURS + 2 }),
		});

		const byUserId = await Schedules.busyBlocksByUserIds({
			userIds: [memberId(), teammateId(), outsiderId()],
			...WINDOW,
		});

		for (const userId of [memberId(), teammateId()]) {
			expect(byUserId.get(userId)).toEqual([
				{
					type: "teamEvent",
					name: "VoD review",
					startsAt: WEEK_STARTS_AT.add({ hours: DAY_HOURS }),
					endsAt: WEEK_STARTS_AT.add({ hours: DAY_HOURS + 2 }),
				},
			]);
		}
		expect(byUserId.get(outsiderId())).toBeUndefined();
	});

	test("an accepted scrim blocks both sides for the assumed length", async () => {
		await ScrimPostFactory.create(
			{
				startsAt: WEEK_STARTS_AT.add({ hours: 2 * DAY_HOURS }),
				users: [{ userId: memberId(), isOwner: 1 }],
			},
			{
				requests: [
					{ users: [{ userId: opponentId(), isOwner: 1 }], isAccepted: true },
				],
			},
		);

		for (const userId of [memberId(), opponentId()]) {
			expect(await blocksOf(userId)).toEqual([
				{
					type: "scrim",
					name: null,
					startsAt: WEEK_STARTS_AT.add({ hours: 2 * DAY_HOURS }),
					endsAt: WEEK_STARTS_AT.add({ hours: 2 * DAY_HOURS + 1, minutes: 30 }),
				},
			]);
		}
	});

	test("a scrim that is only requested is not a block", async () => {
		await ScrimPostFactory.create(
			{
				startsAt: WEEK_STARTS_AT.add({ hours: 2 * DAY_HOURS }),
				users: [{ userId: memberId(), isOwner: 1 }],
			},
			{ requests: [{ users: [{ userId: opponentId(), isOwner: 1 }] }] },
		);

		expect(await blocksOf(memberId())).toBeUndefined();
		expect(await blocksOf(opponentId())).toBeUndefined();
	});

	test("a range scrim blocks at the accepted request's chosen time", async () => {
		await ScrimPostFactory.create(
			{
				startsAt: WEEK_STARTS_AT.add({ hours: DAY_HOURS }),
				rangeEndsAt: WEEK_STARTS_AT.add({ hours: DAY_HOURS + 3 }),
				users: [{ userId: memberId(), isOwner: 1 }],
			},
			{
				requests: [
					{
						users: [{ userId: opponentId(), isOwner: 1 }],
						startsAt: WEEK_STARTS_AT.add({ hours: DAY_HOURS + 1 }),
						isAccepted: true,
					},
				],
			},
		);

		expect(await blocksOf(memberId())).toEqual([
			{
				type: "scrim",
				name: null,
				startsAt: WEEK_STARTS_AT.add({ hours: DAY_HOURS + 1 }),
				endsAt: WEEK_STARTS_AT.add({ hours: DAY_HOURS + 2, minutes: 30 }),
			},
		]);
	});

	test("a tournament registration blocks from the event start for the estimated duration", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			name: "In The Zone 42",
			startTimes: [WEEK_STARTS_AT.add({ hours: 3 * DAY_HOURS })],
			bracketProgression: DOUBLE_ELIMINATION,
		});
		await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [memberId(), teammateId()],
		});

		expect(await blocksOf(memberId())).toEqual([
			{
				type: "tournament",
				name: "In The Zone 42",
				startsAt: WEEK_STARTS_AT.add({ hours: 3 * DAY_HOURS }),
				endsAt: WEEK_STARTS_AT.add({ hours: 3 * DAY_HOURS + 4 }),
			},
		]);
		expect(await blocksOf(outsiderId())).toBeUndefined();
	});

	test("excludeTournamentId leaves that tournament's registration out, others stay", async () => {
		const excluded = await TournamentFactory.create({
			authorId: organizerId(),
			startTimes: [WEEK_STARTS_AT.add({ hours: 3 * DAY_HOURS })],
		});
		await TournamentTeamFactory.create({
			tournamentId: excluded.id,
			memberUserIds: [memberId()],
		});
		const other = await TournamentFactory.create({
			authorId: organizerId(),
			name: "Elsewhere Open",
			startTimes: [WEEK_STARTS_AT.add({ hours: 4 * DAY_HOURS })],
			bracketProgression: DOUBLE_ELIMINATION,
		});
		await TournamentTeamFactory.create({
			tournamentId: other.id,
			memberUserIds: [memberId()],
		});

		const blocks = (
			await Schedules.busyBlocksByUserIds({
				userIds: [memberId()],
				...WINDOW,
				excludeTournamentId: excluded.id,
			})
		).get(memberId());

		expect(blocks?.map((block) => block.name)).toEqual(["Elsewhere Open"]);
	});

	test("test and league tournaments are not blocks", async () => {
		const testTournament = await TournamentFactory.create({
			authorId: organizerId(),
			startTimes: [WEEK_STARTS_AT.add({ hours: 3 * DAY_HOURS })],
			isTest: true,
		});
		await TournamentTeamFactory.create({
			tournamentId: testTournament.id,
			memberUserIds: [memberId()],
		});

		const leagueTournament = await TournamentFactory.create({
			authorId: organizerId(),
			startTimes: [WEEK_STARTS_AT.add({ hours: 4 * DAY_HOURS })],
		});
		await setTournamentSettings(leagueTournament.id, { isLeague: true });
		await TournamentTeamFactory.create({
			tournamentId: leagueTournament.id,
			memberUserIds: [memberId()],
		});

		expect(await blocksOf(memberId())).toBeUndefined();
	});

	test("a league set agreed to be played blocks both rosters for an hour", async () => {
		const league = await TournamentFactory.create(
			{
				authorId: organizerId(),
				startTimes: [WEEK_STARTS_AT.subtract({ hours: 7 * DAY_HOURS })],
				bracketProgression: ROUND_ROBIN,
				minMembersPerTeam: 1,
			},
			{ isLeague: true },
		);
		for (const userId of [memberId(), opponentId()]) {
			await TournamentTeamFactory.create(
				{ tournamentId: league.id, memberUserIds: [userId] },
				{ isCheckedIn: true },
			);
		}
		const [match] = await TournamentFactory.startBracket(league.id);
		await TournamentMatchScheduleFactory.schedule({
			matchId: match.id,
			scheduledAt: WEEK_STARTS_AT.add({ hours: 2 * DAY_HOURS }),
		});

		for (const userId of [memberId(), opponentId()]) {
			expect(await blocksOf(userId)).toEqual([
				{
					type: "tournament",
					name: expect.any(String),
					startsAt: WEEK_STARTS_AT.add({ hours: 2 * DAY_HOURS }),
					endsAt: WEEK_STARTS_AT.add({ hours: 2 * DAY_HOURS + 1 }),
				},
			]);
		}

		expect(
			(
				await Schedules.busyBlocksByUserIds({
					userIds: [memberId()],
					...WINDOW,
					excludeTournamentId: league.id,
				})
			).get(memberId()),
		).toBeUndefined();
	});

	test("a dropped-out team's registration is not a block", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			startTimes: [WEEK_STARTS_AT.add({ hours: 3 * DAY_HOURS })],
		});
		const tournamentTeam = await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [memberId()],
		});
		await withUserId(memberId(), () =>
			TournamentTeamRepository.dropOut(tournamentTeam.id),
		);

		expect(await blocksOf(memberId())).toBeUndefined();
	});

	test("only blocks overlapping the window are returned, sorted by start", async () => {
		const team = await TeamFactory.create({ memberUserIds: [memberId()] });
		await TeamEventFactory.create({
			teamId: team.id,
			authorId: memberId(),
			name: "Before the window",
			startsAt: WEEK_STARTS_AT.subtract({ hours: 3 }),
			endsAt: WEEK_STARTS_AT,
		});
		await TeamEventFactory.create({
			teamId: team.id,
			authorId: memberId(),
			name: "Straddles the start",
			startsAt: WEEK_STARTS_AT.subtract({ hours: 1 }),
			endsAt: WEEK_STARTS_AT.add({ hours: 1 }),
		});
		await ScrimPostFactory.create(
			{
				startsAt: WEEK_STARTS_AT.add({ hours: 2 * DAY_HOURS }),
				users: [{ userId: memberId(), isOwner: 1 }],
			},
			{
				requests: [
					{ users: [{ userId: opponentId(), isOwner: 1 }], isAccepted: true },
				],
			},
		);
		await TeamEventFactory.create({
			teamId: team.id,
			authorId: memberId(),
			name: "After the window",
			startsAt: WINDOW.endsAt.add({ hours: 1 }),
			endsAt: WINDOW.endsAt.add({ hours: 2 }),
		});

		expect(
			(await blocksOf(memberId()))?.map((block) => block.startsAt),
		).toEqual([
			WEEK_STARTS_AT.subtract({ hours: 1 }),
			WEEK_STARTS_AT.add({ hours: 2 * DAY_HOURS }),
		]);
	});
});

async function setTournamentSettings(
	tournamentId: number,
	patch: Partial<TournamentSettings>,
) {
	const { settings } = await db
		.selectFrom("Tournament")
		.select("settings")
		.where("id", "=", tournamentId)
		.executeTakeFirstOrThrow();

	// biome-ignore lint/plugin: leagues are not created through app code, so no production write reaches isLeague
	await db
		.updateTable("Tournament")
		.set({ settings: { ...settings, ...patch } })
		.where("id", "=", tournamentId)
		.execute();
}
