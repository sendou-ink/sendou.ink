import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentBroadcastFactory from "~/db/seed/factories/TournamentBroadcastFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as BroadcastRepository from "~/features/broadcast/BroadcastRepository.server";
import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import { readQuery } from "~/utils/Test";
import * as queries from "./broadcast-cast-queries";

const broadcastLanding = (tournamentId: number) =>
	readQuery(() => queries.broadcastLanding(String(tournamentId)), {
		user: organizerId(),
	});

const users = UserFactory.pool();
const players = UserFactory.pool();
const organizerId = () => users.id(1);
const outsiderId = () => users.id(2);

const CAST_ACCOUNTS = [
	{ platform: "TWITCH" as const, account: "first", name: "first" },
	{ platform: "TWITCH" as const, account: "second", name: "second" },
];

beforeEach(async () => {
	await users.create(2);
});

describe("broadcastLanding", () => {
	test("redirects to the first channel's dashboard", async () => {
		const { id } = await TournamentFactory.create(
			{ authorId: organizerId() },
			{ castAccounts: CAST_ACCOUNTS },
		);

		expect(await redirectLocation(id)).toBe(`/to/${id}/broadcast/first`);
	});

	test("redirects to the channel the user's OBS URL shows a broadcast of the tournament on", async () => {
		const { id } = await TournamentFactory.create(
			{ authorId: organizerId() },
			{ castAccounts: CAST_ACCOUNTS },
		);
		await TournamentBroadcastFactory.pointProgram({
			userId: organizerId(),
			tournamentId: id,
			channel: CAST_ACCOUNTS[1],
		});

		expect(await redirectLocation(id)).toBe(`/to/${id}/broadcast/second`);
	});

	test("renders the page without cast channels", async () => {
		const { id } = await TournamentFactory.create({ authorId: organizerId() });

		expect(await broadcastLanding(id)).toBeNull();
	});
});

describe("broadcastDashboard and broadcastOwnProgram", () => {
	test("give a producer the channel's dashboard", async () => {
		const { id } = await TournamentFactory.create(
			{ authorId: organizerId() },
			{ castAccounts: CAST_ACCOUNTS },
		);

		const dashboard = await readQuery(
			() => queries.broadcastDashboard(String(id), "second"),
			{ user: organizerId() },
		);
		const ownProgram = await readQuery(
			() => queries.broadcastOwnProgram(String(id), "second"),
			{ user: organizerId() },
		);

		expect(dashboard.channel.slug).toBe("second");
		expect(ownProgram).toBeDefined();
	});

	test.each([
		{
			why: "for someone not producing the tournament's broadcasts",
			user: () => outsiderId(),
			channel: "first",
		},
		{
			why: "for a channel not of the tournament",
			user: () => organizerId(),
			channel: "unknown",
		},
	])("answer 404 $why", async ({ user, channel }) => {
		const { id } = await TournamentFactory.create(
			{ authorId: organizerId() },
			{ castAccounts: CAST_ACCOUNTS },
		);

		await expect(
			readQuery(() => queries.broadcastDashboard(String(id), channel), {
				user: user(),
			}),
		).rejects.toMatchObject({ status: 404 });
		await expect(
			readQuery(() => queries.broadcastOwnProgram(String(id), channel), {
				user: user(),
			}),
		).rejects.toMatchObject({ status: 404 });
	});
});

describe("broadcastChatRooms", () => {
	test("gives someone not producing the tournament's broadcasts no rooms", async () => {
		const { id } = await TournamentFactory.create(
			{ authorId: organizerId() },
			{ castAccounts: CAST_ACCOUNTS },
		);

		const rooms = await readQuery(
			() => queries.broadcastChatRooms(String(id), "first"),
			{ user: outsiderId() },
		);

		expect(rooms).toEqual([]);
	});

	test("gives a producer the rooms of the broadcast and of the match on stream", async () => {
		const { id } = await TournamentFactory.create(
			{ authorId: organizerId() },
			{ castAccounts: CAST_ACCOUNTS },
		);
		await players.create(8);
		for (const memberUserIds of [players.ids(4), players.ids(8).slice(4)]) {
			await TournamentTeamFactory.create(
				{ tournamentId: id, memberUserIds },
				{ isCheckedIn: true },
			);
		}
		const [{ id: matchId }] = await TournamentFactory.startBracket(id);
		await TournamentFactory.castMatch({
			tournamentId: id,
			matchId,
			twitchAccount: CAST_ACCOUNTS[0].account,
		});

		const rooms = await readQuery(
			() => queries.broadcastChatRooms(String(id), "first"),
			{ user: organizerId() },
		);

		const broadcast = await BroadcastRepository.findByChannel({
			tournamentId: id,
			channel: CAST_ACCOUNTS[0],
		});
		const match = await TournamentMatchRepository.findMatchById(matchId);
		expect(rooms.map((entry) => entry.room.id)).toEqual([
			broadcast?.chatRoomId,
			match?.chatRoomId,
		]);
	});
});

async function redirectLocation(tournamentId: number) {
	try {
		await broadcastLanding(tournamentId);
	} catch (error) {
		if (error instanceof Response) return error.headers.get("Location");
	}

	throw new Error("Expected a redirect");
}
