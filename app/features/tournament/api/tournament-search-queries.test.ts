import { addDays, subDays } from "date-fns";
import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { readQuery } from "~/utils/Test";
import * as queries from "./tournament-search-queries";

const users = UserFactory.pool();

const searcherId = () => users.id(1);

const createCup = (name: string, startsAt: Date) =>
	TournamentFactory.create({
		authorId: searcherId(),
		name,
		startTimes: [dateToDatabaseTimestamp(startsAt)],
	});

const search = (
	window: "PAST" | "RECENT",
	{ query = "Cup", isLoggedIn = true } = {},
) =>
	readQuery(() => queries.tournamentSearch({ query, limit: 25, window }), {
		user: isLoggedIn ? searcherId() : undefined,
	});

const foundNames = async (window: "PAST" | "RECENT") => {
	const data = await search(window);

	return data!.tournaments.map((tournament) => tournament.name).sort();
};

describe("tournamentSearch", () => {
	beforeEach(async () => {
		await users.create(1);

		await createCup("Month Ago Cup", subDays(new Date(), 30));
		await createCup("Yesterday Cup", subDays(new Date(), 1));
		await createCup("Tomorrow Cup", addDays(new Date(), 1));
	});

	test("PAST finds the tournaments that have started", async () => {
		expect(await foundNames("PAST")).toEqual([
			"Month Ago Cup",
			"Yesterday Cup",
		]);
	});

	test("RECENT finds the tournaments of the past week and upcoming ones", async () => {
		expect(await foundNames("RECENT")).toEqual([
			"Tomorrow Cup",
			"Yesterday Cup",
		]);
	});

	test("returns null for a logged out viewer", async () => {
		expect(await search("PAST", { isLoggedIn: false })).toBeNull();
	});

	test("returns null for an empty query", async () => {
		expect(await search("PAST", { query: "" })).toBeNull();
	});
});
