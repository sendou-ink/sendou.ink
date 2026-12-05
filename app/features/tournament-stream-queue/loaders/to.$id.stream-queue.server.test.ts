import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentStaffFactory from "~/db/seed/factories/TournamentStaffFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { clearTournamentDataCache } from "~/features/tournament-bracket/core/Tournament.server";
import { tournamentChannel } from "~/features/tournament-bracket/tournament-bracket-utils";
import { tournamentStationsChannel } from "~/features/tournament-stations/tournament-stations-utils";
import { wrappedLoader } from "~/utils/Test";
import {
	CAST_ACCOUNT,
	createStartedTournament,
	OTHER_CAST_ACCOUNT,
} from "../tests/fixtures";
import {
	loader,
	type StreamQueueLoaderData,
} from "./to.$id.stream-queue.server";

const streamQueueLoader = wrappedLoader<StreamQueueLoaderData>({ loader });

const users = UserFactory.pool();
const organizerId = () => users.id(1);
const otherUserId = () => users.id(18);

const createTournament = async ({ isLan = false } = {}) => {
	const { tournamentId } = await createStartedTournament({
		authorId: organizerId(),
		teamRosters: R.chunk(users.ids(17).slice(1), 4),
		isLan,
	});

	return { tournamentId, params: { id: String(tournamentId) } };
};

describe("stream queue loader", () => {
	beforeEach(async () => {
		await users.create(18);
	});

	test("gives a streamer every channel's queue, the upcoming matches and the topics to follow", async () => {
		const { tournamentId, params } = await createTournament();
		await TournamentStaffFactory.create({
			tournamentId,
			userId: otherUserId(),
			role: "STREAMER",
		});
		clearTournamentDataCache(tournamentId);

		const data = await streamQueueLoader({ user: otherUserId(), params });

		expect(data.channels.map((channel) => channel.account)).toEqual([
			CAST_ACCOUNT,
			OTHER_CAST_ACCOUNT,
		]);
		expect(data.upcoming.length).toBeGreaterThan(0);
		expect(data.topics).toContain(tournamentChannel(tournamentId));
	});

	test.each([
		{ why: "follows the stations at a LAN", isLan: true },
		{ why: "has no stations to follow online", isLan: false },
	])("$why", async ({ isLan }) => {
		const { tournamentId, params } = await createTournament({ isLan });

		const data = await streamQueueLoader({ user: organizerId(), params });

		expect(data.topics.includes(tournamentStationsChannel(tournamentId))).toBe(
			isLan,
		);
	});

	test("forbids a user who isn't an organizer or streamer", async () => {
		const { params } = await createTournament();

		await expect(
			streamQueueLoader({ user: otherUserId(), params }),
		).rejects.toThrow("403");
	});
});
