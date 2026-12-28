import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentStaffFactory from "~/db/seed/factories/TournamentStaffFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { clearTournamentDataCache } from "~/features/tournament-bracket/core/Tournament.server";
import { tournamentBracketsPage } from "~/features/tournament-bracket/tournament-bracket-urls";
import { tournamentChannel } from "~/features/tournament-bracket/tournament-bracket-utils";
import { tournamentStationsChannel } from "~/features/tournament-stations/tournament-stations-utils";
import { readQuery } from "~/utils/Test";
import {
	CAST_ACCOUNT,
	createStartedTournament,
	OTHER_CAST_ACCOUNT,
} from "../tests/fixtures";
import * as queries from "./tournament-stream-queue-queries";

const users = UserFactory.pool();
const organizerId = () => users.id(1);
const otherUserId = () => users.id(18);

const createTournament = async ({ isLan = false } = {}) => {
	const { tournamentId } = await createStartedTournament({
		authorId: organizerId(),
		teamRosters: R.chunk(users.ids(17).slice(1), 4),
		isLan,
	});

	return { tournamentId, id: String(tournamentId) };
};

describe("streamQueueBoard", () => {
	beforeEach(async () => {
		await users.create(18);
	});

	test("gives a streamer every channel's queue, the upcoming matches and the topics to follow", async () => {
		const { tournamentId, id } = await createTournament();
		await TournamentStaffFactory.create({
			tournamentId,
			userId: otherUserId(),
			role: "STREAMER",
		});
		clearTournamentDataCache(tournamentId);

		const data = await readQuery(() => queries.streamQueueBoard(id), {
			user: otherUserId(),
		});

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
		const { tournamentId, id } = await createTournament({ isLan });

		const data = await readQuery(() => queries.streamQueueBoard(id), {
			user: organizerId(),
		});

		expect(data.topics.includes(tournamentStationsChannel(tournamentId))).toBe(
			isLan,
		);
	});

	test("forbids a user who isn't an organizer or streamer", async () => {
		const { id } = await createTournament();

		await expect(
			readQuery(() => queries.streamQueueBoard(id), { user: otherUserId() }),
		).rejects.toMatchObject({ status: 403 });
	});
});

describe("tournamentAdminStream", () => {
	beforeEach(async () => {
		await users.create(18);
	});

	test.each([
		{ role: "STREAMER" as const, canEditChannels: false },
		{ role: "ORGANIZER" as const, canEditChannels: true },
	])(
		"gives a $role the queues, channels editable: $canEditChannels",
		async ({ role, canEditChannels }) => {
			const { tournamentId, id } = await createTournament();
			await TournamentStaffFactory.create({
				tournamentId,
				userId: otherUserId(),
				role,
			});
			clearTournamentDataCache(tournamentId);

			const data = await readQuery(() => queries.tournamentAdminStream(id), {
				user: otherUserId(),
			});

			expect(data.channels).toHaveLength(2);
			expect(data.canEditChannels).toBe(canEditChannels);
		},
	);

	test("redirects a user who isn't an organizer or streamer to the tournament", async () => {
		const { tournamentId, id } = await createTournament();

		const thrown = await readQuery(() => queries.tournamentAdminStream(id), {
			user: otherUserId(),
		}).catch((error: unknown) => error);

		expect(thrown).toBeInstanceOf(Response);
		expect((thrown as Response).headers.get("Location")).toBe(
			tournamentBracketsPage({ tournamentId }),
		);
	});
});
