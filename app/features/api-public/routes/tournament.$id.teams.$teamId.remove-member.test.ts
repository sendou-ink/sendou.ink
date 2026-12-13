import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import { wrappedAction } from "~/utils/Test";
import { action } from "./tournament.$id.teams.$teamId.remove-member";

const removeMemberAction = wrappedAction({ action, isJsonSubmission: true });

const users = UserFactory.pool();
const captainId = () => users.id(1);
const outsiderId = () => users.id(6);

describe("POST /api/tournament/:id/teams/:teamId/remove-member", () => {
	beforeEach(async () => {
		await UserFactory.createAdmin();
		await users.create(6);
	});

	const fiveMemberTeam = async () => {
		const tournament = await TournamentFactory.create({ authorId: ADMIN_ID });
		const team = await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: users.ids(5),
		});

		return {
			params: { id: String(tournament.id), teamId: String(team.id) },
			memberUserIds: async () =>
				(await tournamentFromDB(tournament.id)).teamById(team.id)
					?.memberUserIds,
		};
	};

	test("removes a member", async () => {
		const team = await fiveMemberTeam();

		await removeMemberAction(
			{ userId: users.id(5) },
			{ user: "admin", params: team.params },
		);

		expect(await team.memberUserIds()).not.toContain(users.id(5));
	});

	test.each([
		{
			why: "a user who isn't on the team",
			userId: outsiderId,
			error: "User is not in this team",
		},
		{
			why: "the team's captain",
			userId: captainId,
			error: "Cannot remove team owner",
		},
	])("refuses $why", async ({ userId, error }) => {
		const team = await fiveMemberTeam();

		const response = await removeMemberAction(
			{ userId: userId() },
			{ user: "admin", params: team.params },
		);

		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({ error });
	});
});
