import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import { wrappedAction } from "~/utils/Test";
import { action } from "./tournament.$id.teams.$teamId.add-member";

const addMemberAction = wrappedAction({ action, isJsonSubmission: true });

const users = UserFactory.pool();
const newcomerId = () => users.id(13);

/** A team of the first `size` users of the pool in a tournament the API token holder organizes. */
const teamOf = async (size: number) => {
	const tournament = await TournamentFactory.create({ authorId: ADMIN_ID });
	const team = await TournamentTeamFactory.create({
		tournamentId: tournament.id,
		memberUserIds: users.ids(size),
	});

	return {
		params: { id: String(tournament.id), teamId: String(team.id) },
		memberUserIds: async () =>
			(await tournamentFromDB(tournament.id)).teamById(team.id)?.memberUserIds,
	};
};

describe("POST /api/tournament/:id/teams/:teamId/add-member", () => {
	beforeEach(async () => {
		await UserFactory.createAdmin();
		await users.create(13);
	});

	test("adds a player above the tournament's max roster", async () => {
		const team = await teamOf(6);

		await addMemberAction(
			{ userId: newcomerId() },
			{ user: "admin", params: team.params },
		);

		expect(await team.memberUserIds()).toContain(newcomerId());
	});

	test("refuses a team at the organizer ceiling of 12 members", async () => {
		const team = await teamOf(12);

		const response = await addMemberAction(
			{ userId: newcomerId() },
			{ user: "admin", params: team.params },
		);

		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({
			error: "Team can't have more than 12 members",
		});
		expect(await team.memberUserIds()).not.toContain(newcomerId());
	});
});
