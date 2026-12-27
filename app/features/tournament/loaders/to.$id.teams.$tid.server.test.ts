import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import type { TournamentSettings } from "~/db/tables-json";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import { wrappedLoader } from "~/utils/Test";
import {
	loader,
	type TournamentTeamLoaderData,
} from "./to.$id.teams.$tid.server";

const teamLoader = wrappedLoader<TournamentTeamLoaderData>({ loader });

const users = UserFactory.pool();

const TEAM_COUNT = 8;

const placementBracket = (name: string, placements: number[]) => ({
	type: "single_elimination" as const,
	name,
	requiresCheckIn: false,
	settings: {},
	sources: [{ bracketIdx: 0, placements }],
});

/** The bracket for the group winners is the main one, the other two are underground brackets. */
const GROUPS_INTO_THREE_BRACKETS: TournamentSettings["bracketProgression"] = [
	{
		type: "round_robin",
		name: "Groups",
		requiresCheckIn: false,
		settings: { teamsPerGroup: 4 },
	},
	placementBracket("Alpha", [1, 2]),
	placementBracket("Beta", [3]),
	placementBracket("Gamma", [4]),
];

describe("tournament team page loader underground placement", () => {
	beforeEach(async () => {
		await users.create(TEAM_COUNT);
	});

	const createPlayedTournament = async () => {
		const { id } = await TournamentFactory.createPlayed(
			{
				authorId: users.id(1),
				bracketProgression: GROUPS_INTO_THREE_BRACKETS,
				minMembersPerTeam: 1,
			},
			{
				teamRosters: users.ids(TEAM_COUNT).map((userId) => [userId]),
				playedOut: [0, 1, 2, 3],
			},
		);

		return tournamentFromDB(id);
	};

	test.each([
		{ name: "Beta", bracketIdx: 2 },
		{ name: "Gamma", bracketIdx: 3 },
	])("is shown for the teams of $name", async ({ bracketIdx }) => {
		const tournament = await createPlayedTournament();
		const { standings } = tournament.bracketByIdx(bracketIdx)!;

		const placements: (number | undefined)[] = [];
		for (const { team } of standings) {
			const data = await teamLoader({
				params: { id: String(tournament.ctx.id), tid: String(team.id) },
			});
			placements.push(data.undergroundPlacement);
		}

		expect(placements).toEqual([1, 2]);
	});

	test("is left out for a team of the main bracket", async () => {
		const tournament = await createPlayedTournament();
		const [{ team: winner }] = tournament.bracketByIdx(1)!.standings;

		const data = await teamLoader({
			params: { id: String(tournament.ctx.id), tid: String(winner.id) },
		});

		expect(data.undergroundPlacement).toBeUndefined();
	});
});
