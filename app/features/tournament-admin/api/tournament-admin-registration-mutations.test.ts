import { addDays } from "date-fns";
import sharp from "sharp";
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as CalendarEventVenueFactory from "~/db/seed/factories/CalendarEventVenueFactory";
import * as SavedCalendarEventFactory from "~/db/seed/factories/SavedCalendarEventFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentLFGTeamFactory from "~/db/seed/factories/TournamentLFGTeamFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import * as SavedCalendarEventRepository from "~/features/tournament/SavedCalendarEventRepository.server";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import * as TournamentLFGRepository from "~/features/tournament-lfg/TournamentLFGRepository.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { callMutationAnswer } from "~/utils/Test";
import { newPlaceholderOwnerId } from "../tournament-admin-registration-schemas";
import * as mutations from "./tournament-admin-mutations";

vi.mock("~/features/chat/ChatSystemMessage.server", async (importOriginal) => ({
	...(await importOriginal()),
	send: vi.fn(),
	notifyRoomsChanged: vi.fn(),
}));

vi.mock("~/features/img-upload/s3.server", () => ({
	uploadStreamToS3: vi.fn(
		async (_data: unknown, filename: string) =>
			`https://storage.example.com/${filename}`,
	),
}));

const upsertRegistration = (
	values: Omit<
		Parameters<typeof mutations.upsertRegistration>[0],
		"tournamentId"
	>,
	{ user, tournamentId }: { user: number; tournamentId: number },
) =>
	callMutationAnswer(
		() => mutations.upsertRegistration({ ...values, tournamentId }),
		{ user },
	);

const fieldErrorsOf = (answer: unknown) =>
	(answer as { fieldErrors: Record<string, string> }).fieldErrors;

const locationOf = (answer: unknown) =>
	(answer as Response).headers.get("Location");

const users = UserFactory.pool();
const organizerId = () => users.id(1);
const playerId = () => users.id(2);
const teamOwnerId = () => users.id(2);
const teamMemberId = () => users.id(3);
const soloPlayerId = () => users.id(4);

const createTournament = async ({
	isLan,
	requireInGameNames = false,
}: {
	isLan: boolean;
	requireInGameNames?: boolean;
}) => {
	const tournament = await TournamentFactory.create({
		authorId: organizerId(),
		requireInGameNames,
	});
	if (isLan) {
		await CalendarEventVenueFactory.create({ eventId: tournament.eventId });
	}

	return tournament;
};

const userMember = (userId: number) => ({
	isPlaceholder: false,
	userId,
	placeholderName: null,
	inGameName: null,
	tournamentName: null,
});

const placeholderMember = (placeholderName: string) => ({
	isPlaceholder: true,
	userId: null,
	placeholderName,
	inGameName: null,
	tournamentName: null,
});

const registration = (
	members: Array<{
		isPlaceholder: boolean;
		userId: number | null;
		placeholderName: string | null;
		inGameName: string | null;
		tournamentName: string | null;
	}>,
	ownerId: string,
) => ({
	linkedTeam: false,
	pickUpName: "Walk-ins",
	logo: null,
	teamId: null,
	ownerId,
	members,
	mapPool: [],
});

const membersOf = (tournamentId: number) =>
	db
		.selectFrom("TournamentTeamMember")
		.innerJoin(
			"TournamentTeam",
			"TournamentTeam.id",
			"TournamentTeamMember.tournamentTeamId",
		)
		.innerJoin("User", "User.id", "TournamentTeamMember.userId")
		.select([
			"User.id",
			"User.username",
			"User.isPlaceholder",
			"TournamentTeamMember.role",
		])
		.where("TournamentTeam.tournamentId", "=", tournamentId)
		.orderBy("User.username", "asc")
		.execute();

describe("upsertRegistration with players without an account", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	test("registers a LAN team made only of them", async () => {
		const tournament = await createTournament({ isLan: true });

		await upsertRegistration(
			registration(
				[placeholderMember("Mika"), placeholderMember("Juno")],
				newPlaceholderOwnerId("Mika"),
			),
			{ user: organizerId(), tournamentId: tournament.id },
		);

		expect(await membersOf(tournament.id)).toEqual([
			{
				id: expect.any(Number),
				username: "Juno",
				isPlaceholder: 1,
				role: "REGULAR",
			},
			{
				id: expect.any(Number),
				username: "Mika",
				isPlaceholder: 1,
				role: "OWNER",
			},
		]);
	});

	test("rejects them in an online tournament", async () => {
		const tournament = await createTournament({ isLan: false });

		const res = await upsertRegistration(
			registration([placeholderMember("Mika")], newPlaceholderOwnerId("Mika")),
			{ user: organizerId(), tournamentId: tournament.id },
		);

		expect(fieldErrorsOf(res)["members[0].placeholderName"]).toBe(
			"forms:errors.regPlaceholderLanOnly",
		);
		expect(await membersOf(tournament.id)).toEqual([]);
	});

	test("never adds one to another team", async () => {
		const tournament = await createTournament({ isLan: true });
		const placeholder = await UserFactory.createPlaceholder();
		await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [placeholder.id],
		});
		const otherTournament = await createTournament({ isLan: true });

		const res = await upsertRegistration(
			registration(
				[
					{
						isPlaceholder: false,
						userId: placeholder.id,
						placeholderName: null,
						inGameName: null,
						tournamentName: null,
					},
				],
				String(placeholder.id),
			),
			{ user: organizerId(), tournamentId: otherTournament.id },
		);

		expect(fieldErrorsOf(res)["members[0].userId"]).toBe(
			"forms:errors.regMemberInvalid",
		);
	});

	test("renames one on the team", async () => {
		const tournament = await createTournament({ isLan: true });
		const placeholder = await UserFactory.createPlaceholder({ name: "Mika" });
		const team = await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [placeholder.id, playerId()],
			team: { name: "Walk-ins", prefersNotToHost: 0, teamId: null },
		});

		await upsertRegistration(
			{
				...registration(
					[
						{
							isPlaceholder: true,
							userId: placeholder.id,
							placeholderName: "Mikaela",
							inGameName: null,
							tournamentName: null,
						},
						{
							isPlaceholder: false,
							userId: playerId(),
							placeholderName: null,
							inGameName: null,
							tournamentName: null,
						},
					],
					String(placeholder.id),
				),
				tournamentTeamId: team.id,
			},
			{ user: organizerId(), tournamentId: tournament.id },
		);

		expect(
			(await membersOf(tournament.id)).map((member) => member.username),
		).toContain("Mikaela");
	});

	test("makes a new one captain of an existing team", async () => {
		const tournament = await createTournament({ isLan: true });
		const team = await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [playerId()],
			team: { name: "Walk-ins", prefersNotToHost: 0, teamId: null },
		});

		await upsertRegistration(
			{
				...registration(
					[userMember(playerId()), placeholderMember("Mika")],
					newPlaceholderOwnerId("Mika"),
				),
				tournamentTeamId: team.id,
			},
			{ user: organizerId(), tournamentId: tournament.id },
		);

		const members = await membersOf(tournament.id);
		expect(members.find((member) => member.role === "OWNER")?.username).toBe(
			"Mika",
		);
		expect(members.find((member) => member.id === playerId())?.role).toBe(
			"REGULAR",
		);
	});

	test("requires an in-game name from a new one when the tournament requires them", async () => {
		const tournament = await createTournament({
			isLan: true,
			requireInGameNames: true,
		});

		const res = await upsertRegistration(
			registration([placeholderMember("Mika")], newPlaceholderOwnerId("Mika")),
			{ user: organizerId(), tournamentId: tournament.id },
		);

		expect(fieldErrorsOf(res)["members[0].inGameName"]).toBe(
			"forms:errors.required",
		);
	});

	test("rejects a user with an account sent as one", async () => {
		const tournament = await createTournament({ isLan: true });

		const res = await upsertRegistration(
			registration(
				[
					{
						...userMember(playerId()),
						isPlaceholder: true,
						placeholderName: "Mika",
					},
				],
				String(playerId()),
			),
			{ user: organizerId(), tournamentId: tournament.id },
		);

		expect(fieldErrorsOf(res)["members[0].placeholderName"]).toBe(
			"forms:errors.regMemberInvalid",
		);
	});

	test("rejects a name a player without an account of another team has", async () => {
		const tournament = await createTournament({ isLan: true });
		const placeholder = await UserFactory.createPlaceholder({ name: "Mika" });
		await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [placeholder.id],
		});

		const res = await upsertRegistration(
			registration([placeholderMember("mika")], newPlaceholderOwnerId("mika")),
			{ user: organizerId(), tournamentId: tournament.id },
		);

		expect(fieldErrorsOf(res)["members[0].placeholderName"]).toBe(
			"forms:errors.regPlaceholderNameTaken",
		);
	});

	test("rejects two of them with the same name on one team", async () => {
		const tournament = await createTournament({ isLan: true });

		const res = await upsertRegistration(
			registration(
				[placeholderMember("Mika"), placeholderMember("Mika")],
				newPlaceholderOwnerId("Mika"),
			),
			{ user: organizerId(), tournamentId: tournament.id },
		);

		expect(fieldErrorsOf(res)["members[1].placeholderName"]).toBe(
			"forms:errors.regPlaceholderNameTaken",
		);
	});
});

describe("upsertRegistration", () => {
	beforeEach(async () => {
		await users.create(4);
	});

	test("adding a queued solo player to a looking team removes the solo entry and keeps the team looking", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			startTimes: [dateToDatabaseTimestamp(addDays(new Date(), 7))],
		});
		const team = await TournamentTeamFactory.create(
			{
				tournamentId: tournament.id,
				memberUserIds: [teamOwnerId(), teamMemberId()],
				team: { name: "Looking Team", prefersNotToHost: 0, teamId: null },
			},
			{ isLooking: true },
		);
		await TournamentLFGTeamFactory.create({
			tournamentId: tournament.id,
			userId: soloPlayerId(),
		});
		const rosterIds = [teamOwnerId(), teamMemberId(), soloPlayerId()].sort(
			(a, b) => a - b,
		);

		const response = await upsertRegistration(
			{
				tournamentTeamId: team.id,
				linkedTeam: false,
				pickUpName: "Looking Team",
				logo: null,
				teamId: null,
				ownerId: String(teamOwnerId()),
				members: rosterIds.map(userMember),
				mapPool: [],
			},
			{ user: organizerId(), tournamentId: tournament.id },
		);
		expect((response as Response).status).toBe(302);
		expect(locationOf(response)).not.toContain("__error");

		const teams = await TournamentRepository.findTeamsFullByTournamentId(
			tournament.id,
		);
		expect(
			teams
				.find((candidate) => candidate.id === team.id)
				?.members.map((member) => member.userId)
				.sort((a, b) => a - b),
		).toEqual(rosterIds);

		const groups = (
			await TournamentLFGRepository.findLookingTeamsByTournamentId(
				tournament.id,
			)
		).map((group) => ({
			isPlaceholder: Boolean(group.isPlaceholder),
			memberIds: group.members.map((member) => member.id).sort((a, b) => a - b),
		}));
		expect(groups).toEqual([{ isPlaceholder: false, memberIds: rosterIds }]);
	});

	test("adding a member unsaves the tournament for them", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			startTimes: [dateToDatabaseTimestamp(addDays(new Date(), 7))],
		});
		const team = await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [teamOwnerId()],
			team: { name: "Team", prefersNotToHost: 0, teamId: null },
		});
		await SavedCalendarEventFactory.create({
			userId: soloPlayerId(),
			tournamentId: tournament.id,
		});

		const response = await upsertRegistration(
			{
				tournamentTeamId: team.id,
				linkedTeam: false,
				pickUpName: "Team",
				logo: null,
				teamId: null,
				ownerId: String(teamOwnerId()),
				members: [teamOwnerId(), soloPlayerId()].map(userMember),
				mapPool: [],
			},
			{ user: organizerId(), tournamentId: tournament.id },
		);
		expect(locationOf(response)).not.toContain("__error");

		expect(
			await SavedCalendarEventRepository.isSaved({
				userId: soloPlayerId(),
				tournamentId: tournament.id,
			}),
		).toBe(false);
	});

	test("shows a pickup team logo the organizer uploads", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			startTimes: [dateToDatabaseTimestamp(addDays(new Date(), 7))],
		});
		const team = await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [teamOwnerId(), teamMemberId()],
			team: { name: "Pickup Squad", prefersNotToHost: 0, teamId: null },
		});

		const response = await upsertRegistration(
			{
				tournamentTeamId: team.id,
				linkedTeam: false,
				pickUpName: "Pickup Squad",
				logo: { type: "NEW", dataUrl: await pngDataUrl() },
				teamId: null,
				ownerId: String(teamOwnerId()),
				members: [teamOwnerId(), teamMemberId()].map(userMember),
				mapPool: [],
			},
			{ user: organizerId(), tournamentId: tournament.id },
		);
		expect(locationOf(response)).not.toContain("__error");

		const saved = (
			await TournamentRepository.findTeamsFullByTournamentId(tournament.id)
		).find((candidate) => candidate.id === team.id);
		expect(saved?.avatarImgId).toEqual(expect.any(Number));
		expect(saved?.pickupAvatarUrl).toEqual(expect.any(String));
	});
});

async function pngDataUrl() {
	const png = await sharp({
		create: { width: 8, height: 8, channels: 3, background: "#ff0000" },
	})
		.png()
		.toBuffer();

	return `data:image/png;base64,${png.toString("base64")}`;
}
