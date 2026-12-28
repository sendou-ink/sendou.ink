import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentMatchStationFactory from "~/db/seed/factories/TournamentMatchStationFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { createStartedLanTournament } from "~/features/tournament-stations/tests/fixtures";
import { readQuery } from "~/utils/Test";
import { tournamentDivisionsPage } from "~/utils/urls";
import { createTwoDivisionLeague } from "../tests/fixtures";
import { tournamentBracketsPage } from "../tournament-bracket-urls";
import * as queries from "./tournament-bracket-queries";

/** The brackets page as it opens without search params: the first bracket, its first group. */
const DEFAULT_VIEW = { idx: null, group: null, division: null };

const tournamentBracketOf = (tournamentId: number) =>
	readQuery(() =>
		queries.tournamentBracketView(String(tournamentId), DEFAULT_VIEW),
	);

/** Where the query redirected to, `null` when it answered. */
const redirectOf = (read: Promise<unknown>) =>
	read.then(
		() => null,
		(error: unknown) => {
			if (!(error instanceof Response)) throw error;

			return error.headers.get("Location");
		},
	);

const users = UserFactory.pool();

describe("tournamentBracket matchStations", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("gives the matches queued on a station their station", async () => {
		const {
			tournamentId,
			stationIds: [stationId],
			semifinalIds,
		} = await createStartedLanTournament({
			authorId: users.id(1),
			teamRosters: R.chunk(users.ids().slice(1), 4),
			stationNames: ["Station 1", "Station 2"],
			autoAssign: false,
		});
		await TournamentMatchStationFactory.create({
			matchId: semifinalIds[0],
			stationId,
		});

		const data = await tournamentBracketOf(tournamentId);

		expect(data.matchStations).toEqual({
			[semifinalIds[0]]: {
				id: stationId,
				name: "Station 1",
				shortName: "1",
				locationNote: null,
				isNow: true,
			},
		});
	});

	test("is empty for an online tournament", async () => {
		const tournament = await TournamentFactory.create({
			authorId: users.id(1),
		});
		for (const memberUserIds of R.chunk(users.ids().slice(1), 4)) {
			await TournamentTeamFactory.create(
				{ tournamentId: tournament.id, memberUserIds },
				{ isCheckedIn: true },
			);
		}
		await TournamentFactory.startBracket(tournament.id);

		const data = await tournamentBracketOf(tournament.id);

		expect(data.matchStations).toEqual({});
	});
});

describe("tournamentBracketView", () => {
	beforeEach(async () => {
		await users.create(5);
	});

	test("sends a league with several divisions and none picked to its divisions page", async () => {
		const league = await createTwoDivisionLeague({
			authorId: users.id(1),
			teamUserIds: users.ids().slice(1),
		});

		expect(await redirectOf(tournamentBracketOf(league.id))).toBe(
			tournamentDivisionsPage(league.id),
		);
	});

	test("shows the division picked of a league", async () => {
		const league = await createTwoDivisionLeague({
			authorId: users.id(1),
			teamUserIds: users.ids().slice(1),
		});

		const data = await readQuery(() =>
			queries.tournamentBracketView(String(league.id), {
				...DEFAULT_VIEW,
				division: 1,
			}),
		);

		expect(data.bracketIdx).toBe(1);
	});
});

describe("tournamentFinalize", () => {
	beforeEach(async () => {
		await users.create(5);
	});

	test("sends the organizer to the brackets while matches are still to be played", async () => {
		const tournament = await TournamentFactory.create({
			authorId: users.id(1),
		});
		for (const memberUserIds of R.chunk(users.ids().slice(1), 2)) {
			await TournamentTeamFactory.create(
				{ tournamentId: tournament.id, memberUserIds },
				{ isCheckedIn: true },
			);
		}
		await TournamentFactory.startBracket(tournament.id);

		const finalizePage = readQuery(
			() => queries.tournamentFinalize(String(tournament.id)),
			{ user: users.id(1) },
		);

		expect(await redirectOf(finalizePage)).toBe(
			tournamentBracketsPage({ tournamentId: tournament.id }),
		);
	});
});
