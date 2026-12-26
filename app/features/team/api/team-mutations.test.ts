import { beforeEach, describe, expect, test } from "vitest";
import { REGULAR_USER_TEST_ID } from "~/db/seed/constants";
import * as TeamFactory from "~/db/seed/factories/TeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as friendsQueries from "~/features/friends/api/friends-queries";
import * as rootQueries from "~/features/layout/api/root-queries";
import * as sqQueries from "~/features/sendouq/api/q-queries";
import { invariant } from "~/utils/invariant";
import {
	assertResponseErrored,
	callMutationAnswer,
	type TestUser,
} from "~/utils/Test";
import * as TeamRepository from "../TeamRepository.server";
import {
	createTeamOwnedByRegular,
	createTeamWithRegularMember,
} from "../tests/fixtures";
import * as mutations from "./team-mutations";

type Answer = Response & { fieldErrors?: Record<string, string> };

/** Calls the mutation as `user`, an error toast, 403 or redirect it answers with returned as the `Response` it is. */
const as = (user: TestUser, call: () => Promise<unknown>) =>
	callMutationAnswer(call, { user }) as Promise<Answer>;

const createTeam = (name: string, user: TestUser = "regular") =>
	as(user, () => mutations.createTeam({ name }));

async function loadTeams() {
	const teams =
		await TeamRepository.findAllByMemberUserId(REGULAR_USER_TEST_ID);

	const mainTeam = teams.find((t) => t.isMainTeam);
	const secondaryTeams = teams.filter((t) => !t.isMainTeam);

	return { team: mainTeam, secondaryTeams };
}

describe("createTeam", () => {
	beforeEach(async () => {
		await UserFactory.createRegular();
	});

	test("prevents creating a team with a duplicate name", async () => {
		await createTeam("Team 1");
		const res = await createTeam("Team 1");

		expect(res.fieldErrors?.name).toBe("forms:errors.duplicateName");
	});

	test("prevents creating a team whose name is only special characters", async () => {
		const res = await createTeam("★★★");

		expect(res.fieldErrors?.name).toBe("forms:errors.noOnlySpecialCharacters");
	});

	test("creates a team whose name has no Latin letters", async () => {
		const res = await createTeam("イカ墨侍");

		expect(res.headers.get("Location")).toBe(
			`/t/${encodeURIComponent("イカ墨侍")}`,
		);
	});

	test("prevents creating a team with a duplicate name that has no Latin letters", async () => {
		await createTeam("イカ墨侍");
		const res = await createTeam("イカ墨侍");

		expect(res.fieldErrors?.name).toBe("forms:errors.duplicateName");
	});
});

describe("Secondary teams", () => {
	beforeEach(async () => {
		await UserFactory.createAdmin();
		await UserFactory.createRegular();
	});

	test("first team created becomes main team", async () => {
		await createTeam("Team 1");

		const { team, secondaryTeams } = await loadTeams();

		expect(team!.name).toBe("Team 1");
		expect(secondaryTeams).toHaveLength(0);
	});

	test("second team created becomes secondary", async () => {
		await createTeam("Team 1");
		await createTeam("Team 2");

		const { team, secondaryTeams } = await loadTeams();

		expect(team!.name).toBe("Team 1");
		expect(secondaryTeams[0].name).toBe("Team 2");
	});

	test("sets main team (2 team)", async () => {
		await createTeamOwnedByRegular("Team 1");
		const secondary = await createTeamOwnedByRegular("Team 2", false);

		await as("regular", () =>
			mutations.makeMainTeam({ customUrl: secondary.customUrl }),
		);

		const { team } = await loadTeams();

		expect(team!.name).toBe("Team 2");
	});

	test("when deleting the main team, the secondary team becomes main", async () => {
		const main = await createTeamOwnedByRegular("Team 1");
		await createTeamOwnedByRegular("Team 2", false);

		await as("regular", () =>
			mutations.deleteTeam({ customUrl: main.customUrl }),
		);

		const { team, secondaryTeams } = await loadTeams();

		expect(team!.name).toBe("Team 2");
		expect(secondaryTeams).toHaveLength(0);
	});

	test("only the team owner (or admin) can delete a team", async () => {
		const { customUrl } = await createTeamWithRegularMember({ name: "Team 1" });

		const response = await as("regular", () =>
			mutations.deleteTeam({ customUrl }),
		);

		expect(response.status).toBe(403);
		expect(await TeamRepository.findByCustomUrl(customUrl)).toBeTruthy();
	});

	test("when leaving the main team, the secondary team becomes main", async () => {
		// owned by the admin because you can't leave a team you own
		const main = await createTeamWithRegularMember({ name: "Team 1" });
		await createTeamWithRegularMember({ name: "Team 2", isMainTeam: false });

		const { team, secondaryTeams } = await loadTeams();

		expect(team!.name).toBe("Team 1");
		expect(secondaryTeams[0].name).toBe("Team 2");

		await as("regular", () =>
			mutations.leaveTeam({ customUrl: main.customUrl }),
		);

		const { team: newTeam, secondaryTeams: newSecondaryTeams } =
			await loadTeams();

		expect(newTeam!.name).toBe("Team 2");
		expect(newSecondaryTeams).toHaveLength(0);
	});

	test("creates max 2 teams as non-patron", async () => {
		await createTeam("Team 1");
		await createTeam("Team 2");

		const response = await createTeam("Team 3");

		assertResponseErrored(response);
	});
});

describe("Secondary teams as patron", () => {
	beforeEach(async () => {
		await UserFactory.createRegular(null, { patronTier: 2 });
	});

	test("creates more than 2 teams as patron", async () => {
		await createTeam("Team 1");
		await createTeam("Team 2");
		await createTeam("Team 3");

		const { secondaryTeams } = await loadTeams();
		expect(secondaryTeams).toHaveLength(2);
	});
});

const users = UserFactory.pool();

describe("transferOwnership", () => {
	const ownerId = () => users.id(1);
	const managerId = () => users.id(2);
	const memberId = () => users.id(3);
	const outsiderId = () => users.id(4);

	let customUrl: string;

	const ownerOfTeam = async () => {
		const team = await TeamRepository.findByCustomUrl(customUrl);
		invariant(team, `No team with the custom url ${customUrl}`);

		return team.members.find((member) => member.isOwner)?.id;
	};

	const transfer = (actorId: number, newOwnerUserId: number) =>
		as(actorId, () =>
			mutations.transferOwnership({ customUrl, newOwnerUserId }),
		);

	beforeEach(async () => {
		await users.create(4);

		const team = await TeamFactory.create(
			{ memberUserIds: [ownerId(), managerId(), memberId()] },
			{ managerUserIds: [managerId()] },
		);
		customUrl = team.customUrl;
	});

	test("the owner can hand the team to another member", async () => {
		await transfer(ownerId(), memberId());

		expect(await ownerOfTeam()).toBe(memberId());
	});

	test.each([
		{ why: "a manager", actor: managerId, target: memberId },
		{ why: "the owner to themselves", actor: ownerId, target: ownerId },
		{ why: "the owner to a non-member", actor: ownerId, target: outsiderId },
	])("rejects a transfer by $why", async ({ actor, target }) => {
		const response = await transfer(actor(), target());

		assertResponseErrored(response);
		expect(await ownerOfTeam()).toBe(ownerId());
	});
});

describe("updateRoster and resetInviteCode", () => {
	const memberId = () => users.id(1);
	const lateJoinerId = () => users.id(2);

	let customUrl: string;

	const teamRow = async () => {
		const team = await TeamRepository.findByCustomUrl(customUrl, {
			includeInviteCode: true,
		});
		invariant(team, `No team with the custom url ${customUrl}`);

		return team;
	};

	const memberIds = async () =>
		(await teamRow()).members.map((member) => member.id).sort();

	const rosterAsLoaded = async () => {
		const { members } = await teamRow();

		return {
			customUrl,
			loadedMemberIds: members.map((member) => member.id),
			members: members.map((member) => ({
				userId: member.id,
				role: null,
				customRole: null,
				roleType: "PLAYER" as const,
				isManager: Boolean(member.isManager),
			})),
		};
	};

	const join = async (userId: number) => {
		const { inviteCode } = await teamRow();
		invariant(inviteCode, "The team has no invite code");

		await as(userId, () => mutations.joinTeam({ customUrl, inviteCode }));
	};

	beforeEach(async () => {
		await UserFactory.createRegular();
		await users.create(2);

		const team = await TeamFactory.create({
			name: "Team 1",
			memberUserIds: [REGULAR_USER_TEST_ID, memberId()],
		});
		customUrl = team.customUrl;
	});

	test("keeps a member who joined after the roster page was loaded", async () => {
		const loaded = await rosterAsLoaded();
		await join(lateJoinerId());

		await as("regular", () =>
			mutations.updateRoster({
				...loaded,
				members: loaded.members.map((member) =>
					member.userId === memberId()
						? { ...member, role: "FRONTLINE" }
						: member,
				),
			}),
		);

		expect(await memberIds()).toContain(lateJoinerId());
	});

	test("kicks a member removed from the submitted roster", async () => {
		const loaded = await rosterAsLoaded();

		await as("regular", () =>
			mutations.updateRoster({
				...loaded,
				members: loaded.members.filter(
					(member) => member.userId !== memberId(),
				),
			}),
		);

		expect(await memberIds()).not.toContain(memberId());
	});

	test("refreshes where the teammates are listed once one is kicked", async () => {
		const loaded = await rosterAsLoaded();
		const teammatesListed = [
			rootQueries.layoutData.key,
			friendsQueries.friendsPage.key,
			sqQueries.friendsForAdding.key,
		];
		const refreshedOnSave = async (members: typeof loaded.members) => {
			const response = await as("regular", () =>
				mutations.updateRoster({ ...loaded, members }),
			);
			const revalidated = response.headers.get("X-Revalidate")?.split(",");

			return teammatesListed.filter((key) => revalidated?.includes(key));
		};

		expect(await refreshedOnSave(loaded.members)).toEqual([]);
		expect(
			await refreshedOnSave(
				loaded.members.filter((member) => member.userId !== memberId()),
			),
		).toEqual(teammatesListed);
	});

	// lateJoinerId never joins here, so they stand in for a user outside the team
	test.each([
		{ why: "a member who is not a manager", actor: memberId },
		{ why: "a user outside the team", actor: lateJoinerId },
	])("rejects $why kicking the owner's teammates", async ({ actor }) => {
		const loaded = await rosterAsLoaded();

		const response = await as(actor(), () =>
			mutations.updateRoster({
				...loaded,
				members: loaded.members.filter(
					(member) => member.userId === REGULAR_USER_TEST_ID,
				),
			}),
		);

		expect(response.status).toBe(403);
		expect(new Set(await memberIds())).toEqual(
			new Set([REGULAR_USER_TEST_ID, memberId()]),
		);
	});

	test("the owner resets the invite link", async () => {
		const { inviteCode: oldInviteCode } = await teamRow();

		await as("regular", () => mutations.resetInviteCode({ customUrl }));

		expect((await teamRow()).inviteCode).not.toBe(oldInviteCode);
	});

	test.each([
		{ why: "a member who is not a manager", actor: memberId },
		{ why: "a user outside the team", actor: lateJoinerId },
	])("rejects $why resetting the invite link", async ({ actor }) => {
		const { inviteCode: oldInviteCode } = await teamRow();

		const response = await as(actor(), () =>
			mutations.resetInviteCode({ customUrl }),
		);

		expect(response.status).toBe(403);
		expect((await teamRow()).inviteCode).toBe(oldInviteCode);
	});

	test("rejects joining with a wrong invite code", async () => {
		const response = await as(lateJoinerId(), () =>
			mutations.joinTeam({ customUrl, inviteCode: "0123456789" }),
		);

		assertResponseErrored(response, "Invite code is invalid");
		expect(await memberIds()).not.toContain(lateJoinerId());
	});
});
