import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentStaffFactory from "~/db/seed/factories/TournamentStaffFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import { clearTournamentDataCache } from "~/features/tournament-bracket/core/Tournament.server";
import { createStartedLanTournament } from "~/features/tournament-stations/tests/fixtures";
import { readQuery } from "~/utils/Test";
import * as queries from "./tournament-admin-queries";

const users = UserFactory.pool();
const organizerId = () => users.id(1);

describe("tournamentImportableTeams", () => {
	const mixedTeamPlayerId = () => users.id(2);
	const realTeamPlayerId = () => users.id(3);

	beforeEach(async () => {
		await users.create(3);
		await UserFactory.createFakePlayerPool();
	});

	test("leaves out fake players, and the teams with nobody else", async () => {
		const source = await TournamentFactory.create({
			authorId: organizerId(),
			isTest: true,
			minMembersPerTeam: 2,
		});
		const target = await TournamentFactory.create({
			authorId: organizerId(),
		});
		await TournamentTeamFactory.createFakeTeams({
			tournamentId: source.id,
			count: 2,
		});
		const lastFakePlayer = await db
			.selectFrom("User")
			.select("User.id")
			.where("User.isFakePlayer", "=", 1)
			.orderBy("User.id", "desc")
			.executeTakeFirstOrThrow();
		const mixedTeam = await TournamentTeamFactory.create({
			tournamentId: source.id,
			memberUserIds: [mixedTeamPlayerId(), lastFakePlayer.id],
		});
		const realTeam = await TournamentTeamFactory.create({
			tournamentId: source.id,
			memberUserIds: [realTeamPlayerId()],
		});

		const data = await readQuery(
			() => queries.tournamentImportableTeams(String(target.id), source.id),
			{ user: organizerId() },
		);

		expect(
			data.teams.map((team) => ({
				id: team.id,
				memberUserIds: team.members.map((member) => member.userId),
			})),
		).toEqual(
			expect.arrayContaining([
				{ id: mixedTeam.id, memberUserIds: [mixedTeamPlayerId()] },
				{ id: realTeam.id, memberUserIds: [realTeamPlayerId()] },
			]),
		);
		expect(data.teams).toHaveLength(2);
	});
});

describe("tournamentAdminSeeds", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	test("leaves the players' user cards out, a pressed one loads on its own", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
		});
		await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [users.id(2)],
		});

		const data = await readQuery(
			() => queries.tournamentAdminSeeds(String(tournament.id)),
			{ user: organizerId() },
		);

		expect(data.teams).toHaveLength(1);
		expect(data).not.toHaveProperty("userCards");
	});
});

describe("tournamentStationsBoard", () => {
	const otherUserId = () => users.id(18);

	const createTournament = async () => {
		const { tournamentId } = await createStartedLanTournament({
			authorId: organizerId(),
			teamRosters: R.chunk(users.ids(17).slice(1), 4),
		});

		return tournamentId;
	};

	beforeEach(async () => {
		await users.create(18);
	});

	test.each([
		{ role: "STREAMER" as const, canEdit: true },
		{ role: "POOL_CAPTAIN" as const, canEdit: false },
	])(
		"shows the board to a $role, editable: $canEdit",
		async ({ role, canEdit }) => {
			const tournamentId = await createTournament();
			await TournamentStaffFactory.create({
				tournamentId,
				userId: otherUserId(),
				role,
			});
			clearTournamentDataCache(tournamentId);

			const data = await readQuery(
				() => queries.tournamentStationsBoard(String(tournamentId)),
				{ user: otherUserId() },
			);

			expect(data.canEdit).toBe(canEdit);
			expect(data.stations).toHaveLength(2);
			expect(data.waiting).toHaveLength(2);
		},
	);

	test("redirects a user who isn't on staff", async () => {
		const tournamentId = await createTournament();

		await expect(
			readQuery(() => queries.tournamentStationsBoard(String(tournamentId)), {
				user: otherUserId(),
			}),
		).rejects.toMatchObject({ status: 302 });
	});
});
