import { addDays } from "date-fns";
import { beforeEach, describe, expect, test } from "vitest";
import * as HelpdeskPostFactory from "~/db/seed/factories/HelpdeskPostFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentOrganizationFactory from "~/db/seed/factories/TournamentOrganizationFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import type { TournamentHelpdeskSettings } from "~/db/tables-json";
import * as EventBus from "~/features/events/core/EventBus.server";
import { userChannel } from "~/features/events/events-types";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import { progressions } from "~/features/tournament-bracket/core/tests/test-utils";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import {
	assertResponseErrored,
	callMutationAnswer,
	readQuery,
	type TestUser,
} from "~/utils/Test";
import * as HelpdeskRepository from "../HelpdeskRepository.server";
import * as mutations from "./helpdesk-mutations";
import { tournamentHelpdeskPost } from "./tournament-helpdesk-queries";

type NewPost = Parameters<typeof mutations.createTournamentPost>[0];

type WithoutTournamentId<T> = T extends unknown
	? Omit<T, "tournamentId">
	: never;

const submitPost = (
	values: WithoutTournamentId<NewPost>,
	{ user, id = tournamentId }: { user: TestUser; id?: number },
) =>
	callMutationAnswer(
		() =>
			mutations.createTournamentPost({
				...values,
				tournamentId: id,
			} as NewPost),
		{ user },
	);
const readPost = (postId: number, user: TestUser) =>
	readQuery(
		() => tournamentHelpdeskPost(String(tournamentId), String(postId)),
		{ user },
	);

const users = UserFactory.pool();
// ADMIN_ID is 1 under NODE_ENV=test, so the first pool user is left out
const organizerId = () => users.id(2);
const captainId = () => users.id(3);
const teammateId = () => users.id(4);
const outsiderId = () => users.id(5);
const subId = () => users.id(6);
const otherTeamIds = () => [users.id(7), users.id(8)];
const orgBannedId = () => users.id(9);

let tournamentId: number;
let teamId: number;
let organizationId: number;

/** A tournament of the organizer's organization, its helpdesk off unless `helpdesk` is given. */
const createTournament = (helpdesk?: TournamentHelpdeskSettings) =>
	TournamentFactory.create({
		authorId: organizerId(),
		organizationId,
		minMembersPerTeam: 4,
		maxMembersPerTeam: 6,
		helpdesk,
	});

beforeEach(async () => {
	await users.create(9);
	organizationId = (
		await TournamentOrganizationFactory.create(
			{ ownerId: organizerId() },
			{ bannedUserIds: [orgBannedId()] },
		)
	).id;
	const tournament = await createTournament({
		enabled: true,
		readBeforeAsking: null,
	});
	tournamentId = tournament.id;
	const team = await TournamentTeamFactory.create({
		tournamentId,
		memberUserIds: [captainId(), teammateId()],
	});
	teamId = team.id;
	await TournamentTeamFactory.create({
		tournamentId,
		memberUserIds: otherTeamIds(),
	});
});

const rulesQuestion = {
	category: "RULES_QUESTION" as const,
	message: "Can we swap weapons after a restart?",
	images: [],
};

const addPlayerRequest = (playerId: number) => ({
	category: "ADD_PLAYER" as const,
	player: playerId,
	message: null,
	images: [],
});

const postsOf = (userId: number) =>
	HelpdeskRepository.findAllByTournamentIdForRequester({
		tournamentId,
		userId,
		tournamentTeamId: null,
	});

describe("filing a tournament helpdesk post", () => {
	test("a team member's post is filed for their team", async () => {
		const response = await submitPost(addPlayerRequest(subId()), {
			user: teammateId(),
		});

		const [post] = await postsOf(teammateId());
		expect((response as Response).headers.get("Location")).toBe(
			`/to/${tournamentId}/helpdesk/${post.id}`,
		);
		expect((await HelpdeskRepository.findById(post.id))?.tournamentTeamId).toBe(
			teamId,
		);
	});

	test("a team that can add the player with its invite link can't request them", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			startTimes: [dateToDatabaseTimestamp(addDays(new Date(), 7))],
			helpdesk: { enabled: true, readBeforeAsking: null },
		});
		await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [captainId(), teammateId()],
		});

		const response = await submitPost(addPlayerRequest(subId()), {
			user: teammateId(),
			id: tournament.id,
		});

		assertResponseErrored(
			response,
			"You can add players with your team's invite link",
		);
	});

	test("the new thread is announced to the chat list of a requester without a team", async () => {
		const events = EventBus.subscribe(
			[userChannel(outsiderId())],
			AbortSignal.timeout(5_000),
		);

		await submitPost(rulesQuestion, { user: outsiderId() });

		expect(await firstOf(events)).toMatchObject({ kind: "roomsChanged" });
	});

	test("anyone logged in can ask a rules question", async () => {
		await submitPost(rulesQuestion, { user: outsiderId() });

		expect(await postsOf(outsiderId())).toHaveLength(1);
	});

	test("a player banned by the organization can't be requested", async () => {
		const response = await submitPost(addPlayerRequest(orgBannedId()), {
			user: teammateId(),
		});

		expect(response).toHaveProperty("fieldErrors", {
			player: "forms:errors.helpdeskPlayerOrgBanned",
		});
		expect(await postsOf(teammateId())).toHaveLength(0);
	});

	test("a player already on the requester's team can't be requested", async () => {
		const response = await submitPost(addPlayerRequest(captainId()), {
			user: teammateId(),
		});

		expect(response).toHaveProperty("fieldErrors", {
			player: "forms:errors.helpdeskAlreadyOnTeam",
		});
		expect(await postsOf(teammateId())).toHaveLength(0);
	});

	test("a team category needs a team in the tournament", async () => {
		const response = await submitPost(addPlayerRequest(subId()), {
			user: outsiderId(),
		});

		assertResponseErrored(response, "This category isn't available");
	});

	test("nothing can be filed while the helpdesk is off", async () => {
		const tournament = await createTournament();

		const response = await submitPost(rulesQuestion, {
			user: outsiderId(),
			id: tournament.id,
		});

		assertResponseErrored(response, "The helpdesk is off");
	});

	test.each([
		{
			why: "a new captain from another team",
			request: () => ({
				category: "CHANGE_CAPTAIN" as const,
				newCaptain: String(otherTeamIds()[0]),
			}),
			field: "newCaptain",
			error: "forms:errors.helpdeskNotTeamMember",
		},
		{
			why: "the captain as the new captain",
			request: () => ({
				category: "CHANGE_CAPTAIN" as const,
				newCaptain: String(captainId()),
			}),
			field: "newCaptain",
			error: "forms:errors.helpdeskAlreadyCaptain",
		},
		{
			why: "a member of another team to remove",
			request: () => ({
				category: "REMOVE_PLAYER" as const,
				member: String(otherTeamIds()[0]),
			}),
			field: "member",
			error: "forms:errors.helpdeskNotTeamMember",
		},
	])("refuses $why with a field error", async ({ request, field, error }) => {
		const response = await submitPost(
			{ message: null, images: [], ...request() },
			{ user: teammateId() },
		);

		expect(response).toHaveProperty("fieldErrors", { [field]: error });
		expect(await postsOf(teammateId())).toHaveLength(0);
	});
});

describe("reading a tournament helpdesk post", () => {
	test("its requester, their team and the organizers can read it, others can't", async () => {
		const post = await HelpdeskPostFactory.create({
			authorId: captainId(),
			tournamentId,
			tournamentTeamId: teamId,
		});

		for (const user of [captainId(), teammateId(), organizerId()]) {
			const data = await readPost(post.id, user);
			expect(data.post.id).toBe(post.id);
		}
		for (const user of [outsiderId(), otherTeamIds()[0]]) {
			await expect(readPost(post.id, user)).rejects.toMatchObject({
				status: 404,
			});
		}
	});

	test("only the organizers handle it", async () => {
		const post = await HelpdeskPostFactory.create({
			authorId: captainId(),
			tournamentId,
			tournamentTeamId: teamId,
		});

		expect(
			await callMutationAnswer(() => mutations.assignPost(post.id), {
				user: teammateId(),
			}),
		).toMatchObject({ status: 403 });
		await callMutationAnswer(() => mutations.assignPost(post.id), {
			user: organizerId(),
		});

		expect((await HelpdeskRepository.findById(post.id))?.assignedUserId).toBe(
			organizerId(),
		);
	});
});

describe("one-click roster actions", () => {
	const runOneClick = (postId: number) =>
		callMutationAnswer(() => mutations.runOneClickAction(postId), {
			user: organizerId(),
		});

	test("adding the requested player puts them on the team and resolves the post", async () => {
		const post = await HelpdeskPostFactory.create({
			authorId: captainId(),
			tournamentId,
			tournamentTeamId: teamId,
			category: "ADD_PLAYER",
			fields: { player: subId() },
		});

		await runOneClick(post.id);

		const tournament = await tournamentFromDB(tournamentId);
		expect(tournament.teamById(teamId)?.memberUserIds).toContain(subId());
		expect((await HelpdeskRepository.findById(post.id))?.outcome).toBe(
			"RESOLVED",
		);
	});

	test("an organizer may still add a player their organization banned, warned by a check", async () => {
		const post = await HelpdeskPostFactory.create({
			authorId: captainId(),
			tournamentId,
			tournamentTeamId: teamId,
			category: "ADD_PLAYER",
			fields: { player: orgBannedId() },
		});

		const data = await readPost(post.id, organizerId());
		expect(data.tournament?.oneClickChecks).toContainEqual({
			key: "ORG_BANNED",
			status: "WARNING",
		});

		await runOneClick(post.id);

		const tournament = await tournamentFromDB(tournamentId);
		expect(tournament.teamById(teamId)?.memberUserIds).toContain(orgBannedId());
	});

	test("a player already on another team isn't added before the start", async () => {
		const post = await HelpdeskPostFactory.create({
			authorId: captainId(),
			tournamentId,
			tournamentTeamId: teamId,
			category: "ADD_PLAYER",
			fields: { player: otherTeamIds()[0] },
		});

		const response = await runOneClick(post.id);

		assertResponseErrored(response);
		expect((await HelpdeskRepository.findById(post.id))?.resolvedAt).toBeNull();
	});

	test("removing the requested player takes them off the team", async () => {
		const post = await HelpdeskPostFactory.create({
			authorId: captainId(),
			tournamentId,
			tournamentTeamId: teamId,
			category: "REMOVE_PLAYER",
			fields: { member: String(teammateId()) },
		});

		await runOneClick(post.id);

		const tournament = await tournamentFromDB(tournamentId);
		expect(tournament.teamById(teamId)?.memberUserIds).not.toContain(
			teammateId(),
		);
	});

	test("changing the captain hands the team to the requested member", async () => {
		const post = await HelpdeskPostFactory.create({
			authorId: captainId(),
			tournamentId,
			tournamentTeamId: teamId,
			category: "CHANGE_CAPTAIN",
			fields: { newCaptain: String(teammateId()) },
		});

		await runOneClick(post.id);

		const team = (await tournamentFromDB(tournamentId)).teamById(teamId);
		expect(team?.ownerUserId).toBe(teammateId());
		expect(team?.memberUserIds).toContain(captainId());
		expect((await HelpdeskRepository.findById(post.id))?.outcome).toBe(
			"RESOLVED",
		);
	});

	test.each([
		{ why: "of a single bracket", startingBracketIdx: undefined },
		{ why: "starting in the second bracket", startingBracketIdx: 1 },
	])(
		"checking the team $why in for its check-in problem",
		async ({ startingBracketIdx }) => {
			const tournament = await TournamentFactory.create({
				authorId: organizerId(),
				minMembersPerTeam: 1,
				helpdesk: { enabled: true, readBeforeAsking: null },
				...(startingBracketIdx === undefined
					? {}
					: { bracketProgression: progressions.manyStartBrackets }),
			});
			const team = await TournamentTeamFactory.create(
				{ tournamentId: tournament.id, memberUserIds: [subId()] },
				{ startingBracketIdx },
			);
			const post = await HelpdeskPostFactory.create({
				authorId: subId(),
				tournamentId: tournament.id,
				tournamentTeamId: team.id,
				category: "CHECK_IN_PROBLEM",
			});

			await runOneClick(post.id);

			expect(
				(await tournamentFromDB(tournament.id)).teamById(team.id)?.checkIns,
			).toEqual([expect.objectContaining({ bracketIdx: null })]);
			expect((await HelpdeskRepository.findById(post.id))?.outcome).toBe(
				"RESOLVED",
			);
		},
	);

	test("a removal its checks block isn't run", async () => {
		const checkedInTeam = await TournamentTeamFactory.create(
			{ tournamentId, memberUserIds: [subId(), orgBannedId()] },
			{ isCheckedIn: true },
		);
		const post = await HelpdeskPostFactory.create({
			authorId: subId(),
			tournamentId,
			tournamentTeamId: checkedInTeam.id,
			category: "REMOVE_PLAYER",
			fields: { member: String(orgBannedId()) },
		});

		const response = await runOneClick(post.id);

		assertResponseErrored(response, "The action can't be run, see its checks");
		expect(
			(await tournamentFromDB(tournamentId)).teamById(checkedInTeam.id)
				?.memberUserIds,
		).toContain(orgBannedId());
	});

	test("the team's owner isn't removed", async () => {
		const post = await HelpdeskPostFactory.create({
			authorId: teammateId(),
			tournamentId,
			tournamentTeamId: teamId,
			category: "REMOVE_PLAYER",
			fields: { member: String(captainId()) },
		});

		const response = await runOneClick(post.id);

		assertResponseErrored(response);
		const tournament = await tournamentFromDB(tournamentId);
		expect(tournament.teamById(teamId)?.memberUserIds).toContain(captainId());
	});
});

async function firstOf<T>(events: AsyncIterable<T>) {
	for await (const event of events) return event;

	return null;
}
