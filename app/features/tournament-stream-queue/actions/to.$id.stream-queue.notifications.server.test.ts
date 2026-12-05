import * as R from "remeda";
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { updateCastAccounts } from "~/features/broadcast-cast/broadcast-cast-utils.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import { tournamentMatchChannel } from "~/features/tournament-match/tournament-match-utils";
import { wrappedAction } from "~/utils/Test";
import { CAST_ACCOUNT, createStartedTournament } from "../tests/fixtures";
import type { streamQueueActionSchema } from "../tournament-stream-queue-schemas";
import { action } from "./to.$id.stream-queue.server";

vi.mock("~/features/chat/ChatSystemMessage.server", async (importOriginal) => ({
	...(await importOriginal()),
	send: vi.fn(),
}));

const streamQueueAction = wrappedAction<typeof streamQueueActionSchema>({
	action,
	isJsonSubmission: true,
});

const users = UserFactory.pool();
const organizerId = () => users.id(1);

const channel = { platform: "TWITCH" as const, account: CAST_ACCOUNT };

const createTournament = async () => {
	const tournament = await createStartedTournament({
		authorId: organizerId(),
		teamRosters: R.chunk(users.ids(17).slice(1), 4),
	});

	return { ...tournament, params: { id: String(tournament.tournamentId) } };
};

const notifiedChannels = () =>
	vi
		.mocked(ChatSystemMessage.send)
		.mock.calls.flatMap(([broadcast]) => broadcast)
		.map((broadcast) => broadcast.channel);

describe("Stream queue changes reaching the match pages", () => {
	beforeEach(async () => {
		await users.create(17);
		vi.mocked(ChatSystemMessage.send).mockClear();
	});

	test("queueing a playable match updates its match page", async () => {
		const {
			semifinalIds: [semifinalId],
			params,
		} = await createTournament();

		await streamQueueAction(
			{ _action: "ADD_TO_QUEUE", matchId: semifinalId, channel },
			{ user: organizerId(), params },
		);

		expect(notifiedChannels()).toContain(tournamentMatchChannel(semifinalId));
	});

	test("Next match updates the match pages of the match gone on stream and the one it replaced", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId, secondId],
			params,
		} = await createTournament();
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: firstId,
			twitchAccount: CAST_ACCOUNT,
		});
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: secondId,
			twitchAccount: CAST_ACCOUNT,
		});
		vi.mocked(ChatSystemMessage.send).mockClear();

		await streamQueueAction(
			{ _action: "NEXT_MATCH", channel, matchId: secondId },
			{ user: organizerId(), params },
		);

		expect(notifiedChannels()).toEqual(
			expect.arrayContaining([
				tournamentMatchChannel(firstId),
				tournamentMatchChannel(secondId),
			]),
		);
	});

	test("removing a cast channel updates the match pages of the matches it held", async () => {
		const { tournamentId, finalId } = await createTournament();
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: finalId,
			twitchAccount: CAST_ACCOUNT,
			isHeld: true,
		});
		vi.mocked(ChatSystemMessage.send).mockClear();

		await updateCastAccounts({
			tournament: await tournamentFromDB(tournamentId),
			castAccounts: [],
		});

		expect(notifiedChannels()).toContain(tournamentMatchChannel(finalId));
	});
});
