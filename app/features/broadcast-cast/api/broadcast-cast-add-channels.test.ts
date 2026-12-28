import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentStaffFactory from "~/db/seed/factories/TournamentStaffFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import {
	assertResponseErrored,
	callMutationAnswer,
	type TestUser,
} from "~/utils/Test";
import * as mutations from "./broadcast-cast-mutations";

/** Adds the cast channels as `user`, its redirect returned as the `Response` it is. */
const addChannel = (
	values: { castAccounts: string[] },
	{ user, tournamentId }: { user: TestUser; tournamentId: number },
) =>
	callMutationAnswer(
		() => mutations.addCastChannels({ ...values, tournamentId }),
		{ user },
	) as Promise<Response>;

const users = UserFactory.pool();
const organizerId = () => users.id(1);
const streamerId = () => users.id(2);

beforeEach(async () => {
	await users.create(2);
});

describe("addCastChannels", () => {
	test("adds the cast channels to the tournament's ones and opens the first one's dashboard", async () => {
		const { id } = await TournamentFactory.create(
			{ authorId: organizerId() },
			{
				castAccounts: [
					{ platform: "TWITCH", account: "sendouink", name: "sendouink" },
				],
			},
		);

		const response = await addChannel(
			{ castAccounts: ["SendouInk", "dappleproductions"] },
			{ user: organizerId(), tournamentId: id },
		);

		expect(response.headers.get("Location")).toBe(
			`/to/${id}/broadcast/sendouink`,
		);
		const tournament = await TournamentRepository.findById(id);
		expect(
			tournament?.castAccounts?.map((castAccount) => castAccount.account),
		).toEqual(["sendouink", "dappleproductions"]);
	});

	test("refuses channels that would take the tournament over its maximum", async () => {
		const { id } = await TournamentFactory.create(
			{ authorId: organizerId() },
			{
				castAccounts: ["one", "two", "three", "four"].map((account) => ({
					platform: "TWITCH" as const,
					account,
					name: account,
				})),
			},
		);

		const response = await addChannel(
			{ castAccounts: ["five", "six"] },
			{ user: organizerId(), tournamentId: id },
		);

		assertResponseErrored(response, "at most 5 cast channels");
		const tournament = await TournamentRepository.findById(id);
		expect(tournament?.castAccounts).toHaveLength(4);
	});

	test("is for organizers only, not streamers", async () => {
		const { id } = await TournamentFactory.create({ authorId: organizerId() });
		await TournamentStaffFactory.create({
			tournamentId: id,
			userId: streamerId(),
			role: "STREAMER",
		});

		const response = await addChannel(
			{ castAccounts: ["sendouink"] },
			{ user: streamerId(), tournamentId: id },
		);

		expect(response.headers.get("Location")).toBe(`/to/${id}/info`);

		const tournament = await TournamentRepository.findById(id);
		expect(tournament?.castAccounts ?? []).toEqual([]);
	});
});
