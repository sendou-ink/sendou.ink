import { beforeEach, describe, expect, test } from "vitest";
import * as HelpdeskPostFactory from "~/db/seed/factories/HelpdeskPostFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as ChatRepository from "~/features/chat/ChatRepository.server";
import { withUserId } from "~/utils/Test";
import * as HelpdeskRepository from "./HelpdeskRepository.server";
import * as HelpdeskThread from "./HelpdeskThread.server";

const users = UserFactory.pool();
// ADMIN_ID is 1 under NODE_ENV=test, so the first pool user is left out
const organizerId = () => users.id(2);
const requesterId = () => users.id(3);

beforeEach(async () => {
	await users.create(3);
});

describe("HelpdeskThread.closeAllOfFinalizedTournament", () => {
	const closeAll = (tournamentId: number) =>
		withUserId(organizerId(), () =>
			HelpdeskThread.closeAllOfFinalizedTournament(tournamentId),
		);

	const lastLineOf = async (roomId: number) =>
		(await ChatRepository.findAllMessagesByRoomId(roomId)).at(-1)?.type;

	test("resolves the tournament's open and assigned posts, telling why in their threads", async () => {
		const { id: tournamentId } = await TournamentFactory.create({
			authorId: organizerId(),
		});
		const open = await HelpdeskPostFactory.create({
			authorId: requesterId(),
			tournamentId,
		});
		const assigned = await HelpdeskPostFactory.create(
			{ authorId: requesterId(), tournamentId },
			{ assignedUserId: organizerId() },
		);

		await closeAll(tournamentId);

		for (const { id, chatRoomId } of [open, assigned]) {
			const post = await HelpdeskRepository.findById(id);
			expect(post?.outcome).toBe("RESOLVED");
			expect(post?.resolvedAt).not.toBeNull();
			expect(await lastLineOf(chatRoomId)).toBe("HELPDESK_TOURNAMENT_OVER");
		}
	});

	test("leaves the posts of other helpdesks and the already resolved ones as they were", async () => {
		const { id: tournamentId } = await TournamentFactory.create({
			authorId: organizerId(),
		});
		const { id: otherTournamentId } = await TournamentFactory.create({
			authorId: organizerId(),
		});
		const canceled = await HelpdeskPostFactory.create(
			{ authorId: requesterId(), tournamentId },
			{ resolved: { outcome: "CANCELED" } },
		);
		const ofSite = await HelpdeskPostFactory.create({
			authorId: requesterId(),
		});
		const ofOtherTournament = await HelpdeskPostFactory.create({
			authorId: requesterId(),
			tournamentId: otherTournamentId,
		});

		await closeAll(tournamentId);

		expect((await HelpdeskRepository.findById(canceled.id))?.outcome).toBe(
			"CANCELED",
		);
		expect(await lastLineOf(canceled.chatRoomId)).not.toBe(
			"HELPDESK_TOURNAMENT_OVER",
		);
		for (const { id } of [ofSite, ofOtherTournament]) {
			expect((await HelpdeskRepository.findById(id))?.resolvedAt).toBeNull();
		}
	});
});
