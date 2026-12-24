import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import type { TournamentSettings } from "~/db/tables-json";
import { resolveLinkEmbed } from "./link-embeds.server";

const users = UserFactory.pool();

const TEAM_COUNT = 4;

const createTournament = async (
	bracket: Pick<
		TournamentSettings["bracketProgression"][number],
		"type" | "settings"
	>,
) => {
	const { id } = await TournamentFactory.create({
		authorId: users.id(1),
		minMembersPerTeam: 1,
		bracketProgression: [
			{ ...bracket, name: "Main Bracket", requiresCheckIn: false },
		],
	});

	for (const memberUserId of users.ids(TEAM_COUNT)) {
		await TournamentTeamFactory.create(
			{ tournamentId: id, memberUserIds: [memberUserId] },
			{ isCheckedIn: true },
		);
	}

	return id;
};

const resolveBracket = (tournamentId: number) =>
	resolveLinkEmbed({
		target: { type: "tournamentBracket", tournamentId, bracketIdx: 0 },
		user: undefined,
	});

describe("resolveLinkEmbed of a tournament bracket", () => {
	beforeEach(async () => {
		await users.create(TEAM_COUNT);
	});

	test("double elimination is finished without the bracket reset", async () => {
		const tournamentId = await createTournament({
			type: "double_elimination",
			settings: {},
		});
		await TournamentFactory.playOut(tournamentId);

		expect(await resolveBracket(tournamentId)).toMatchObject({
			setsDone: 6,
			setsTotal: 6,
			status: "FINISHED",
		});
	});

	test("swiss is ongoing between two rounds", async () => {
		const tournamentId = await createTournament({
			type: "swiss",
			settings: { groupCount: 1, roundCount: 3 },
		});
		await TournamentFactory.startBracket(tournamentId, { bracketIdx: 0 });
		await TournamentFactory.playMatches(tournamentId);

		expect(await resolveBracket(tournamentId)).toMatchObject({
			setsDone: 2,
			status: "ONGOING",
		});
	});
});
