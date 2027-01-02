import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { timeAgo, timeFromNow } from "~/utils/dates";
import * as TournamentRepository from "./TournamentRepository.server";

const QUERY = "In The Zone";

const users = UserFactory.pool();

const createTournament = (name: string, startsAt: Temporal.Instant) =>
	TournamentFactory.create({
		authorId: users.id(1),
		name,
		startTimes: [startsAt],
	});

// fixed length: calendar weeks across a DST change are an hour off, enough to flip the order
const weeksInHours = (weeks: number) => weeks * 7 * 24;

const search = async (limit = 10) =>
	(await TournamentRepository.searchByName({ query: QUERY, limit })).map(
		(tournament) => tournament.name,
	);

describe("TournamentRepository.searchByName", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test("sorts a tournament that is happening right now first", async () => {
		await createTournament(`${QUERY} Tomorrow`, timeFromNow({ days: 1 }));
		await createTournament(`${QUERY} Started`, timeAgo({ hours: 3 }));

		expect(await search()).toEqual([`${QUERY} Started`, `${QUERY} Tomorrow`]);
	});

	test("sorts the next tournament up before ones that already happened", async () => {
		await createTournament(`${QUERY} Yesterday`, timeAgo({ days: 2 }));
		await createTournament(`${QUERY} Next Month`, timeFromNow({ days: 30 }));

		expect(await search()).toEqual([
			`${QUERY} Next Month`,
			`${QUERY} Yesterday`,
		]);
	});

	test("sorts the rest by their distance from now", async () => {
		await createTournament(
			`${QUERY} In 3 Weeks`,
			Temporal.Now.instant().add({ hours: weeksInHours(3) }),
		);
		await createTournament(
			`${QUERY} 2 Weeks Ago`,
			Temporal.Now.instant().subtract({ hours: weeksInHours(2) }),
		);
		await createTournament(
			`${QUERY} In 2 Weeks`,
			Temporal.Now.instant().add({ hours: weeksInHours(2) }),
		);
		await createTournament(
			`${QUERY} 3 Weeks Ago`,
			Temporal.Now.instant().subtract({ hours: weeksInHours(3) }),
		);

		expect(await search()).toEqual([
			`${QUERY} In 2 Weeks`,
			`${QUERY} 2 Weeks Ago`,
			`${QUERY} In 3 Weeks`,
			`${QUERY} 3 Weeks Ago`,
		]);
	});

	test("keeps the next tournament up in a result set the limit cuts short", async () => {
		await createTournament(`${QUERY} Next Year`, timeFromNow({ years: 1 }));
		await createTournament(`${QUERY} Last Week`, timeAgo({ weeks: 1 }));
		await createTournament(`${QUERY} Last Month`, timeAgo({ days: 30 }));

		expect(await search(2)).toEqual([
			`${QUERY} Next Year`,
			`${QUERY} Last Week`,
		]);
	});

	test("tells whether a tournament is upcoming, ongoing or finished", async () => {
		await users.create(8);
		const startsAt = Temporal.Now.instant();
		const played = {
			authorId: users.id(1),
			startTimes: [startsAt],
		};
		const teamRosters = [
			[1, 2, 3, 4].map((n) => users.id(n)),
			[5, 6, 7, 8].map((n) => users.id(n)),
		];
		await createTournament(`${QUERY} Upcoming`, Temporal.Now.instant());
		const ongoing = await TournamentFactory.createPlayed(
			{ ...played, name: `${QUERY} Ongoing` },
			{ teamRosters },
		);
		const finished = await TournamentFactory.createPlayed(
			{ ...played, name: `${QUERY} Finished` },
			{ teamRosters, playedOut: "all" },
		);

		const statuses = (
			await TournamentRepository.searchByName({ query: QUERY, limit: 10 })
		).map(({ id, tournamentStatus }) => ({ id, tournamentStatus }));

		expect(statuses).toContainEqual({
			id: ongoing.id,
			tournamentStatus: "ONGOING",
		});
		expect(statuses).toContainEqual({
			id: finished.id,
			tournamentStatus: "FINISHED",
		});
		expect(
			statuses.filter((row) => row.tournamentStatus === "UPCOMING"),
		).toHaveLength(1);
	});
});
