import { describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import { callMutationAnswer } from "~/utils/Test";
import * as mutations from "./tournament-admin-mutations";

const teamRow = (tournamentTeamId: number) =>
	db
		.selectFrom("TournamentTeam")
		.select(["id", "tournamentId", "seed", "startingBracketIdx"])
		.where("id", "=", tournamentTeamId)
		.executeTakeFirstOrThrow();

describe("updateSeeds", () => {
	test("does not touch the seeds of a team of another tournament", async () => {
		await UserFactory.createAdmin();
		const attacker = await UserFactory.createRegular();
		const victimTo = await UserFactory.create();
		const [player] = await UserFactory.createMany(1);

		// the attacker organizes a tournament of their own
		const ownTournament = await TournamentFactory.create({
			authorId: attacker.id,
		});

		// somebody else's tournament, with a team they seeded themselves
		const otherTournament = await TournamentFactory.create({
			authorId: victimTo.id,
		});
		const otherTeam = await TournamentTeamFactory.create({
			tournamentId: otherTournament.id,
			memberUserIds: [player.id],
		});

		await callMutationAnswer(
			() =>
				mutations.updateSeeds({
					tournamentId: ownTournament.id,
					seeds: [otherTeam.id],
				}),
			{ user: "regular" },
		);

		const after = await teamRow(otherTeam.id);
		expect(after.tournamentId).toBe(otherTournament.id);
		expect(after.seed, "another tournament's team got seeded").toBeNull();
	});
});

describe("updateStartingBrackets", () => {
	test("does not touch the starting bracket of a team of another tournament", async () => {
		await UserFactory.createAdmin();
		const attacker = await UserFactory.createRegular();
		const victimTo = await UserFactory.create();
		const [player] = await UserFactory.createMany(1);

		const ownTournament = await TournamentFactory.create({
			authorId: attacker.id,
		});

		const otherTournament = await TournamentFactory.create({
			authorId: victimTo.id,
		});
		const otherTeam = await TournamentTeamFactory.create({
			tournamentId: otherTournament.id,
			memberUserIds: [player.id],
		});

		await callMutationAnswer(
			() =>
				mutations.updateStartingBrackets({
					tournamentId: ownTournament.id,
					startingBrackets: [
						{ tournamentTeamId: otherTeam.id, startingBracketIdx: 0 },
					],
				}),
			{ user: "regular" },
		);

		const after = await teamRow(otherTeam.id);
		expect(
			after.startingBracketIdx,
			"another tournament's team got moved to a starting bracket",
		).toBeNull();
	});

	test("skips teams that unregistered after the page was loaded", async () => {
		await UserFactory.createAdmin();
		const organizer = await UserFactory.createRegular();
		const [player] = await UserFactory.createMany(1);

		const tournament = await TournamentFactory.create({
			authorId: organizer.id,
		});
		const team = await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [player.id],
		});
		const unregisteredTeamId = team.id + 1;

		await callMutationAnswer(
			() =>
				mutations.updateStartingBrackets({
					tournamentId: tournament.id,
					startingBrackets: [
						{ tournamentTeamId: team.id, startingBracketIdx: 0 },
						{ tournamentTeamId: unregisteredTeamId, startingBracketIdx: 0 },
					],
				}),
			{ user: "regular" },
		);

		const after = await teamRow(team.id);
		expect(after.startingBracketIdx).toBe(0);
	});
});
