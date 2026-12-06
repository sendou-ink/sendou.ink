import { beforeEach, describe, expect, test } from "vitest";
import * as TeamFactory from "~/db/seed/factories/TeamFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import { invariant } from "~/utils/invariant";
import * as TournamentRepository from "./TournamentRepository.server";
import * as TournamentTeamRepository from "./TournamentTeamRepository.server";

const users = UserFactory.pool();

const authorId = () => users.id(1);
const firstTeamUserIds = () => [users.id(2), users.id(3), users.id(4)];
const secondTeamUserIds = () => [users.id(5), users.id(6)];

const createTournament = () =>
	TournamentFactory.create({ authorId: authorId() });

const teamsFullOf = async (tournamentId: number) => {
	const teams =
		await TournamentRepository.findTeamsFullByTournamentId(tournamentId);

	return {
		teamById: (teamId: number) => {
			const found = teams.find((team) => team.id === teamId);
			invariant(found, `Team ${teamId} not returned`);
			return found;
		},
	};
};

const sortedIds = (ids: number[]) => ids.toSorted((a, b) => a - b);

const memberIdsOf = (team: { members: Array<{ userId: number }> }) =>
	sortedIds(team.members.map((member) => member.userId));

describe("TournamentRepository.findTeamsFullByTournamentId", () => {
	beforeEach(async () => {
		await users.create(6);
	});

	test("lists the owner first even when they joined the roster after another member", async () => {
		const { id: tournamentId } = await createTournament();
		const [originalOwnerId, , newOwnerId] = firstTeamUserIds();
		const team = await TournamentTeamFactory.create({
			tournamentId,
			memberUserIds: firstTeamUserIds(),
		});
		await TournamentTeamRepository.upsertRegistration({
			tournamentTeamId: team.id,
			tournamentId,
			name: "Transferred",
			teamId: null,
			avatarImgId: null,
			ownerUserId: newOwnerId,
			ownerChange: { oldOwnerId: originalOwnerId, newOwnerId },
			membersToAdd: [],
			membersToRemove: [],
			inGameNameUpdates: [],
			tournamentNameUpdates: [],
		});

		const { teamById } = await teamsFullOf(tournamentId);
		const members = teamById(team.id).members;

		expect(members[0]).toMatchObject({ userId: newOwnerId, role: "OWNER" });
		expect(memberIdsOf(teamById(team.id))).toEqual(
			sortedIds(firstTeamUserIds()),
		);
	});

	test("keeps each team's members, check-ins and map pool on that team", async () => {
		const { id: tournamentId } = await createTournament();
		const firstTeam = await TournamentTeamFactory.create(
			{
				tournamentId,
				memberUserIds: firstTeamUserIds(),
				mapPool: new MapPool([
					{ mode: "SZ", stageId: 1 },
					{ mode: "TC", stageId: 2 },
				]),
			},
			{ isCheckedIn: true },
		);
		const secondTeam = await TournamentTeamFactory.create({
			tournamentId,
			memberUserIds: secondTeamUserIds(),
		});

		const { teamById } = await teamsFullOf(tournamentId);

		expect(memberIdsOf(teamById(firstTeam.id))).toEqual(
			sortedIds(firstTeamUserIds()),
		);
		expect(teamById(firstTeam.id).checkIns).toHaveLength(1);
		expect(teamById(firstTeam.id).mapPool).toEqual([
			{ mode: "SZ", stageId: 1 },
			{ mode: "TC", stageId: 2 },
		]);

		expect(memberIdsOf(teamById(secondTeam.id))).toEqual(
			sortedIds(secondTeamUserIds()),
		);
		expect(teamById(secondTeam.id).checkIns).toEqual([]);
		expect(teamById(secondTeam.id).mapPool).toEqual([]);
	});

	test("returns the linked team with its logo, and null for a pickup team", async () => {
		const { id: tournamentId } = await createTournament();
		const linkedTeam = await TeamFactory.create(
			{ memberUserIds: firstTeamUserIds() },
			{ hasAvatar: true },
		);
		const linkedTournamentTeam = await TournamentTeamFactory.create({
			tournamentId,
			memberUserIds: firstTeamUserIds(),
			team: {
				name: linkedTeam.name,
				prefersNotToHost: 0,
				teamId: linkedTeam.id,
			},
		});
		const pickupTeam = await TournamentTeamFactory.create({
			tournamentId,
			memberUserIds: secondTeamUserIds(),
		});

		const { teamById } = await teamsFullOf(tournamentId);

		expect(teamById(linkedTournamentTeam.id).team).toEqual({
			id: linkedTeam.id,
			customUrl: linkedTeam.customUrl,
			logoUrl: expect.stringContaining("/"),
			deletedAt: null,
		});
		expect(teamById(pickupTeam.id).team).toBeNull();
	});

	test("averages the seeding skill of the members who have one, null when none do", async () => {
		const [seededId, otherSeededId, unseededId] = firstTeamUserIds();
		const { id: priorTournamentId } = await createTournament();
		await TournamentRepository.finalize({
			tournamentId: priorTournamentId,
			summary: {
				skills: [],
				seedingSkills: [
					{ userId: seededId, type: "UNRANKED", mu: 25, sigma: 5, ordinal: 10 },
					{
						userId: otherSeededId,
						type: "UNRANKED",
						mu: 25,
						sigma: 5,
						ordinal: 20,
					},
					{ userId: unseededId, type: "RANKED", mu: 25, sigma: 5, ordinal: 99 },
				],
				mapResultDeltas: [],
				playerResultDeltas: [],
				tournamentResults: [],
				setResults: new Map(),
			},
		});
		const { id: tournamentId } = await createTournament();
		const seededTeam = await TournamentTeamFactory.create({
			tournamentId,
			memberUserIds: firstTeamUserIds(),
		});
		const unseededTeam = await TournamentTeamFactory.create({
			tournamentId,
			memberUserIds: secondTeamUserIds(),
		});

		const { teamById } = await teamsFullOf(tournamentId);

		expect(teamById(seededTeam.id).avgSeedingSkillOrdinal).toBe(15);
		expect(teamById(unseededTeam.id).avgSeedingSkillOrdinal).toBeNull();
	});
});
