import * as v from "valibot";
import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentOrganizationFactory from "~/db/seed/factories/TournamentOrganizationFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as Bans from "~/features/ban/core/Bans.server";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import { adminRegistrationFormSchemaServer } from "./tournament-admin-registration-schemas.server";

const BAN = { banned: 1, bannedReason: null, bannedByUserId: null } as const;

const users = UserFactory.pool();
const organizerId = () => users.id(1);
const captainId = () => users.id(2);

const createTournament = async (
	args: Partial<Parameters<typeof TournamentFactory.create>[0]> = {},
) => {
	const { id } = await TournamentFactory.create({
		authorId: organizerId(),
		...args,
	});

	return tournamentFromDB(id);
};

const memberIssues = async ({
	tournamentId,
	tournamentTeamId,
	members,
}: {
	tournamentId: number;
	tournamentTeamId?: number;
	members: Array<{ userId: number; inGameName?: string }>;
}) => {
	const tournament = await tournamentFromDB(tournamentId);
	const result = await v.safeParseAsync(
		adminRegistrationFormSchemaServer({ tournament }),
		{
			_action: "UPSERT_REGISTRATION",
			tournamentTeamId,
			linkedTeam: false,
			pickUpName: "Team Olive",
			logo: null,
			ownerId: String(members[0].userId),
			members: members.map((member) => ({
				userId: member.userId,
				inGameName: member.inGameName ?? null,
				tournamentName: null,
			})),
			mapPool: [],
		},
	);

	return (result.issues ?? [])
		.filter((issue) => issue.path?.[0]?.key === "members")
		.map((issue) => ({
			index: issue.path?.[1]?.key,
			message: issue.message,
		}));
};

describe("adminRegistrationFormSchemaServer", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	test("reports an unknown user as invalid", async () => {
		const tournament = await createTournament();

		expect(
			await memberIssues({
				tournamentId: tournament.ctx.id,
				members: [{ userId: captainId() }, { userId: 999_999 }],
			}),
		).toEqual([{ index: 1, message: "forms:errors.regMemberInvalid" }]);
	});

	test("reports a member without a friend code", async () => {
		const tournament = await createTournament();
		const withoutFriendCode = await UserFactory.create({ friendCode: null });

		expect(
			await memberIssues({
				tournamentId: tournament.ctx.id,
				members: [{ userId: captainId() }, { userId: withoutFriendCode.id }],
			}),
		).toEqual([{ index: 1, message: "forms:errors.regMemberNoFriendCode" }]);
	});

	test("accepts the in-game name given in the form in place of the profile's", async () => {
		const tournament = await createTournament({ requireInGameNames: true });
		const captain = await UserFactory.create({
			profile: { inGameName: "Captain#1234" },
		});
		const withoutInGameName = await UserFactory.create({ profile: null });

		expect(
			await memberIssues({
				tournamentId: tournament.ctx.id,
				members: [{ userId: captain.id }, { userId: withoutInGameName.id }],
			}),
		).toEqual([{ index: 1, message: "forms:errors.regMemberNoInGameName" }]);
		expect(
			await memberIssues({
				tournamentId: tournament.ctx.id,
				members: [
					{ userId: captain.id },
					{ userId: withoutInGameName.id, inGameName: "Player#1234" },
				],
			}),
		).toEqual([]);
	});

	test("reports a site-banned user being added but not one already on the team", async () => {
		const tournament = await createTournament();
		const bannedMember = await UserFactory.create();
		const team = await TournamentTeamFactory.create({
			tournamentId: tournament.ctx.id,
			memberUserIds: [captainId(), bannedMember.id],
		});
		const bannedNewcomer = await UserFactory.create();
		await UserFactory.grant(bannedMember.id, { ban: BAN });
		await UserFactory.grant(bannedNewcomer.id, { ban: BAN });
		await Bans.refresh();

		expect(
			await memberIssues({
				tournamentId: tournament.ctx.id,
				tournamentTeamId: team.id,
				members: [
					{ userId: captainId() },
					{ userId: bannedMember.id },
					{ userId: bannedNewcomer.id },
				],
			}),
		).toEqual([{ index: 2, message: "forms:errors.regMemberBanned" }]);
	});

	test("lets organizers add a user their organization has banned", async () => {
		const bannedByOrganization = await UserFactory.create();
		const organization = await TournamentOrganizationFactory.create(
			{ ownerId: organizerId() },
			{ bannedUserIds: [bannedByOrganization.id] },
		);
		const tournament = await createTournament({
			organizationId: organization.id,
		});

		expect(
			await memberIssues({
				tournamentId: tournament.ctx.id,
				members: [{ userId: captainId() }, { userId: bannedByOrganization.id }],
			}),
		).toEqual([]);
	});
	test("reports a player already on another team before the start", async () => {
		const tournament = await createTournament();
		const otherTeamMember = await UserFactory.create();
		await TournamentTeamFactory.create({
			tournamentId: tournament.ctx.id,
			memberUserIds: [otherTeamMember.id],
		});

		expect(
			await memberIssues({
				tournamentId: tournament.ctx.id,
				members: [{ userId: captainId() }, { userId: otherTeamMember.id }],
			}),
		).toEqual([{ index: 1, message: "forms:errors.regMemberOnAnotherTeam" }]);
	});

	test("reports a checked-in team dropping below the minimum roster", async () => {
		const tournament = await createTournament();
		const rest = await UserFactory.createMany(3);
		const team = await TournamentTeamFactory.create(
			{
				tournamentId: tournament.ctx.id,
				memberUserIds: [captainId(), ...rest.map((user) => user.id)],
			},
			{ isCheckedIn: true },
		);

		expect(
			await memberIssues({
				tournamentId: tournament.ctx.id,
				tournamentTeamId: team.id,
				members: [captainId(), rest[0].id, rest[1].id].map((userId) => ({
					userId,
				})),
			}),
		).toEqual([
			{ index: undefined, message: "forms:errors.regCheckedInBelowMinRoster" },
		]);
	});
	test("reports dropping a player who already played once the tournament started", async () => {
		const created = (await UserFactory.createMany(8)).map((user) => user.id);
		// the team's first four by id play, the fifth sits out
		const starters = created.slice(0, 3);
		const sub = created[3];
		const tournament = await TournamentFactory.createPlayed(
			{ authorId: organizerId() },
			{ teamRosters: [[captainId(), ...starters, sub], created.slice(4)] },
		);

		expect(
			await memberIssues({
				tournamentId: tournament.id,
				tournamentTeamId: tournament.teams[0].id,
				members: [captainId(), starters[0], starters[1], sub].map((userId) => ({
					userId,
				})),
			}),
		).toEqual([
			{
				index: undefined,
				message: "forms:errors.regCannotRemoveParticipatedPlayer",
			},
		]);
	});
});
