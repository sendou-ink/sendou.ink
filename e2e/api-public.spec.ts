import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { addHours, getISOWeek, getISOWeekYear, subHours } from "date-fns";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import type { GetTournamentTeamsResponse } from "~/features/api-public/schema";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import { FULL_GROUP_SIZE } from "~/features/sendouq/q-constants";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import type { Factories } from "./helpers/factories";
import { expect, impersonate, test } from "./helpers/playwright";
import { createRosters } from "./helpers/rosters";
import { ROSTER_SIZE, TWO_STARTING_BRACKETS } from "./helpers/tournament";
import { ApiPage } from "./pages/api/api-page";
import { TournamentTeamPage } from "./pages/tournament/tournament-team-page";

const TEAM_COUNT = 4;
const TOKEN_LENGTH = 20;

/** The read endpoints as the response types of the docs name them, e.g. `/api/tournament/{tournamentId}/teams`. */
const DOCUMENTED_READ_ENDPOINTS = [
	...fs
		.readFileSync(
			path.join(import.meta.dirname, "../app/features/api-public/schema.ts"),
			"utf-8",
		)
		.matchAll(/^\/\*\* GET (\/api\/\S+) \*\/$/gm),
].map(([, endpoint]) => endpoint);

const authorized = (token: string) => ({
	Authorization: `Bearer ${token}`,
	"Content-Type": "application/json",
});

test.describe("Public API", () => {
	test("OPTIONS preflight request returns 204 with CORS headers", async ({
		page,
	}) => {
		const response = await page.request.fetch("/api/tournament/1", {
			method: "OPTIONS",
		});

		expect(response.status()).toBe(204);
		expect(response.headers()["access-control-allow-origin"]).toBe("*");
		expect(response.headers()["access-control-allow-methods"]).toContain("GET");
		expect(response.headers()["access-control-allow-headers"]).toContain(
			"Authorization",
		);
	});

	test("a request refused for having no token still carries the CORS headers", async ({
		page,
	}) => {
		const response = await page.request.fetch("/api/tournament/1");

		expect(response.status()).toBe(401);
		expect(response.headers()["access-control-allow-origin"]).toBe("*");
	});

	test("GET user IDs endpoint works without authentication", async ({
		page,
	}) => {
		const response = await page.request.fetch(`/api/user/${ADMIN_ID}/ids`);

		expect(response.status()).toBe(200);
		const data = await response.json();
		expect(data.id).toBe(ADMIN_ID);
		expect(data.discordId).toBeTruthy();
	});

	test("creates read API token and calls public endpoint", async ({
		page,
		factories,
	}) => {
		await factories.UserFactory.grant(ADMIN_ID, { roles: ["API_ACCESSER"] });

		await impersonate(page);

		const api = new ApiPage(page);
		await api.goto();

		const token = await api.generateToken("read");
		expect(token).toHaveLength(TOKEN_LENGTH);
		// toasts render hidden in e2e runs
		await expect(api.locators.readTokenGeneratedToast).toBeAttached();

		const response = await getApi(page, token, `/api/user/${ADMIN_ID}`);

		expect(response.status()).toBe(200);
		const data = await response.json();
		expect(data.id).toBe(ADMIN_ID);
		expect(data.name).toBe("Sendou");
	});

	test("returns active SendouQ match for user", async ({ page, factories }) => {
		const alpha = await factories.UserFactory.createMany(FULL_GROUP_SIZE);
		const bravo = await factories.UserFactory.createMany(FULL_GROUP_SIZE);
		const match = await factories.SQMatchFactory.create({
			alphaUserIds: alpha.map((user) => user.id),
			bravoUserIds: bravo.map((user) => user.id),
		});
		const token = await readToken(factories, ADMIN_ID);

		await impersonate(page);

		const response = await getApi(
			page,
			token,
			`/api/user/${alpha[0].id}/active-match`,
		);

		expect(response.status()).toBe(200);
		const data = await response.json();
		expect(data.matchId).toBe(match.id);
		expect(data.lobby).toBe("sendouq");
		expect(data.tournamentId).toBeNull();
		expect(data.bracketIdx).toBeNull();
	});

	/** Its requests are where the docs' example response of each endpoint comes from. */
	test("every read endpoint responds to a read token", async ({
		page,
		factories,
	}) => {
		const teamRosters = await createRosters(factories, {
			teamCount: TEAM_COUNT,
		});
		const startedAt = subHours(new Date(), 2);
		const tournament = await factories.TournamentFactory.createPlayed(
			{
				authorId: ADMIN_ID,
				startTimes: [dateToDatabaseTimestamp(startedAt)],
			},
			{ teamRosters },
		);
		const tournamentMatchId = tournament.matches[0].id;
		await factories.TournamentFactory.castMatch({
			tournamentId: tournament.id,
			matchId: tournamentMatchId,
			twitchAccount: "sendouq",
		});
		const team = await factories.TeamFactory.create({
			memberUserIds: teamRosters[0],
		});
		const organization = await factories.TournamentOrganizationFactory.create({
			ownerId: ADMIN_ID,
		});
		const alpha = await factories.UserFactory.createMany(FULL_GROUP_SIZE);
		const bravo = await factories.UserFactory.createMany(FULL_GROUP_SIZE);
		const sqMatch = await factories.SQMatchFactory.create({
			alphaUserIds: alpha.map((user) => user.id),
			bravoUserIds: bravo.map((user) => user.id),
		});
		const token = await readToken(factories, ADMIN_ID);

		await impersonate(page);

		const paths = [
			`/api/user/${ADMIN_ID}`,
			`/api/user/${ADMIN_ID}/ids`,
			`/api/user/${alpha[0].id}/active-match`,
			`/api/tournament/${tournament.id}`,
			`/api/tournament/${tournament.id}/teams`,
			`/api/tournament/${tournament.id}/players`,
			`/api/tournament/${tournament.id}/casted`,
			`/api/tournament/${tournament.id}/streams`,
			`/api/tournament/${tournament.id}/matches`,
			`/api/tournament/${tournament.id}/brackets/0`,
			`/api/tournament/${tournament.id}/brackets/0/standings`,
			`/api/tournament-match/${tournamentMatchId}`,
			`/api/calendar/${getISOWeekYear(startedAt)}/${getISOWeek(startedAt)}`,
			`/api/team/${team.id}`,
			`/api/org/${organization.id}`,
			`/api/sendouq/active-match/${alpha[0].id}`,
			`/api/sendouq/match/${sqMatch.id}`,
		];
		for (const apiPath of paths) {
			const response = await getApi(page, token, apiPath);

			expect(response.status(), apiPath).toBe(200);
		}

		expect(DOCUMENTED_READ_ENDPOINTS.length).toBeGreaterThan(0);
		for (const endpoint of DOCUMENTED_READ_ENDPOINTS) {
			const pattern = new RegExp(
				`^${endpoint.replace(/\{[^}]+\}/g, "[^/]+")}$`,
			);

			expect(
				paths.some((apiPath) => pattern.test(apiPath)),
				`${endpoint} is documented but not requested here`,
			).toBe(true);
		}
	});

	test("hides private team fields from a read token that does not organize the tournament", async ({
		page,
		factories,
	}) => {
		const { tournamentId, token } = await organizedTournament(factories, {
			withPrivateTeamInfo: true,
		});
		const outsider = await factories.UserFactory.create();
		const outsiderToken = await readToken(factories, outsider.id);

		// signed in as the outsider, so the fields organizers see can only come from the token
		await impersonate(page, outsider.id);

		const asOrganizer = await fetchTeams(page, token, tournamentId);
		const asOutsider = await fetchTeams(page, outsiderToken, tournamentId);

		expect(asOrganizer[0].mapPool).toHaveLength(2);
		expect(asOrganizer[0].logoUrl).toEqual(expect.any(String));
		expect(asOrganizer[0].members[0].friendCode).toEqual(expect.any(String));

		expect(asOutsider[0].mapPool).toBeNull();
		expect(asOutsider[0].logoUrl).toBeNull();
		expect(asOutsider[0].members[0].friendCode).toBeNull();
	});
});

test.describe("Public API - Write endpoints", () => {
	test("adds a member to a tournament team and removes them again", async ({
		page,
		factories,
	}) => {
		const { tournamentId, teamId, token } =
			await organizedTournament(factories);
		const newMember = await factories.UserFactory.create();
		const memberPath = (action: "add-member" | "remove-member") =>
			`/api/tournament/${tournamentId}/teams/${teamId}/${action}`;

		await impersonate(page, ADMIN_ID);
		const teamPage = new TournamentTeamPage(page);

		const addResponse = await postApi(page, token, memberPath("add-member"), {
			userId: newMember.id,
		});
		expect(addResponse.status()).toBe(200);

		await teamPage.goto(tournamentId, teamId);
		await expect(teamPage.locators.memberNames).toHaveCount(ROSTER_SIZE + 1);

		const removeResponse = await postApi(
			page,
			token,
			memberPath("remove-member"),
			{ userId: newMember.id },
		);
		expect(removeResponse.status()).toBe(200);

		await teamPage.goto(tournamentId, teamId);
		await expect(teamPage.locators.memberNames).toHaveCount(ROSTER_SIZE);
	});

	test("refuses an invalid token with 401 and a read token with 403", async ({
		page,
		factories,
	}) => {
		const { tournamentId, teamId } = await organizedTournament(factories);
		const newMember = await factories.UserFactory.create();
		const readOnlyToken = await readToken(factories, ADMIN_ID);
		const addMemberPath = `/api/tournament/${tournamentId}/teams/${teamId}/add-member`;

		await impersonate(page, ADMIN_ID);

		const withInvalidToken = await postApi(
			page,
			"invalid-token-12345",
			addMemberPath,
			{ userId: newMember.id },
		);
		expect(withInvalidToken.status()).toBe(401);
		expect((await withInvalidToken.json()).error).toBe("Invalid token");

		const withReadToken = await postApi(page, readOnlyToken, addMemberPath, {
			userId: newMember.id,
		});
		expect(withReadToken.status()).toBe(403);
		expect((await withReadToken.json()).error).toBe("Write token required");
	});

	test("updates tournament seeds via API", async ({ page, factories }) => {
		const { tournamentId, token } = await organizedTournament(factories, {
			teamCount: 3,
		});

		await impersonate(page, ADMIN_ID);

		const teams = await fetchTeams(page, token, tournamentId);
		const reversedSeeds = teams.map((team) => team.id).reverse();

		const response = await postApi(
			page,
			token,
			`/api/tournament/${tournamentId}/seeds`,
			{ tournamentTeamIds: reversedSeeds },
		);
		expect(response.status()).toBe(200);

		const updatedTeams = await fetchTeams(page, token, tournamentId);
		for (const [index, tournamentTeamId] of reversedSeeds.entries()) {
			const team = updatedTeams.find(
				(candidate) => candidate.id === tournamentTeamId,
			);
			expect(team?.seed).toBe(index + 1);
		}
	});

	test("moves a team to another starting bracket via API", async ({
		page,
		factories,
	}) => {
		const {
			tournamentId,
			teamIds: [movedTeamId, stayingTeamId],
			token,
		} = await organizedTournament(factories, {
			teamCount: 2,
			bracketProgression: TWO_STARTING_BRACKETS,
		});

		await impersonate(page, ADMIN_ID);

		const teamsBefore = await fetchTeams(page, token, tournamentId);
		expect(teamsBefore.map((team) => team.startingBracketIdx)).toEqual([0, 0]);

		const response = await postApi(
			page,
			token,
			`/api/tournament/${tournamentId}/starting-brackets`,
			{
				startingBrackets: [
					{ tournamentTeamId: movedTeamId, startingBracketIdx: 1 },
				],
			},
		);
		expect(response.status()).toBe(200);

		const teamsAfter = await fetchTeams(page, token, tournamentId);
		const startingBracketIdxOf = (tournamentTeamId: number) =>
			teamsAfter.find((team) => team.id === tournamentTeamId)
				?.startingBracketIdx;
		expect(startingBracketIdxOf(movedTeamId)).toBe(1);
		expect(startingBracketIdxOf(stayingTeamId)).toBe(0);
	});

	test("upserts tournament team registration via API", async ({
		page,
		factories,
	}) => {
		const { tournamentId, token } = await organizedTournament(factories);
		const roster = await factories.UserFactory.createMany(ROSTER_SIZE);
		const upsertPath = `/api/tournament/${tournamentId}/teams/upsert`;

		await impersonate(page, ADMIN_ID);

		const createResponse = await postApi(page, token, upsertPath, {
			name: "Api Pickup",
			ownerUserId: roster[0].id,
			members: roster.map((user) => ({ userId: user.id })),
		});
		expect(createResponse.status()).toBe(200);

		const createdTeam = await teamByName(page, token, {
			tournamentId,
			name: "Api Pickup",
		});
		expect(createdTeam.members).toHaveLength(ROSTER_SIZE);

		const editResponse = await postApi(page, token, upsertPath, {
			tournamentTeamId: createdTeam.id,
			name: "Api Pickup Edited",
			ownerUserId: roster[0].id,
			members: roster
				.slice(0, ROSTER_SIZE - 1)
				.map((user) => ({ userId: user.id })),
		});
		expect(editResponse.status()).toBe(200);

		const editedTeam = await teamByName(page, token, {
			tournamentId,
			name: "Api Pickup Edited",
		});
		expect(editedTeam.id).toBe(createdTeam.id);
		expect(editedTeam.members).toHaveLength(ROSTER_SIZE - 1);
	});

	test("returns 400 with field errors for invalid upsert registration body", async ({
		page,
		factories,
	}) => {
		const { tournamentId, token } = await organizedTournament(factories);
		const owner = await factories.UserFactory.create();

		await impersonate(page, ADMIN_ID);

		const response = await postApi(
			page,
			token,
			`/api/tournament/${tournamentId}/teams/upsert`,
			{ ownerUserId: owner.id, members: [{ userId: owner.id }] },
		);

		expect(response.status()).toBe(400);
		const data = await response.json();
		expect(data.fieldErrors.pickUpName).toBeTruthy();
	});

	test("updates a member's in-game name via API", async ({
		page,
		factories,
	}) => {
		const { tournamentId, teamId, memberUserIds, token } =
			await organizedTournament(factories);
		const [renamedUserId] = memberUserIds;

		await impersonate(page, ADMIN_ID);

		const response = await postApi(
			page,
			token,
			`/api/tournament/${tournamentId}/teams/${teamId}/update-member-ign`,
			{ userId: renamedUserId, inGameName: "NewName#9999" },
		);
		expect(response.status()).toBe(200);

		const [team] = await fetchTeams(page, token, tournamentId);
		expect(
			team.members.find((member) => member.userId === renamedUserId)
				?.inGameName,
		).toBe("NewName#9999");
	});

	test("returns 400 to a write token of a user who does not organize the tournament", async ({
		page,
		factories,
	}) => {
		const { tournamentId, teamId } = await organizedTournament(factories);
		const outsider = await factories.UserFactory.create(null, {
			roles: ["API_ACCESSER"],
		});
		const newMember = await factories.UserFactory.create();
		const { token } = await factories.ApiTokenFactory.create({
			userId: outsider.id,
			type: "write",
		});

		await impersonate(page, outsider.id);

		const refusals = [
			await postApi(
				page,
				token,
				`/api/tournament/${tournamentId}/teams/${teamId}/add-member`,
				{ userId: newMember.id },
			),
			await postApi(page, token, `/api/tournament/${tournamentId}/seeds`, {
				tournamentTeamIds: [teamId],
			}),
		];
		for (const response of refusals) {
			expect(response.status(), response.url()).toBe(400);
			expect((await response.json()).error).toBe("Not an organizer");
		}
	});
});

/** A tournament the admin organizes, with teams registered and a write token to manage it with. */
async function organizedTournament(
	factories: Factories,
	{
		teamCount = 1,
		withPrivateTeamInfo = false,
		bracketProgression,
	}: {
		teamCount?: number;
		withPrivateTeamInfo?: boolean;
		bracketProgression?: typeof TWO_STARTING_BRACKETS;
	} = {},
) {
	await factories.UserFactory.grant(ADMIN_ID, { roles: ["API_ACCESSER"] });

	const tournament = await factories.TournamentFactory.create({
		authorId: ADMIN_ID,
		startTimes: [dateToDatabaseTimestamp(addHours(new Date(), 2))],
		...(bracketProgression ? { bracketProgression } : {}),
	});

	const teams: Awaited<
		ReturnType<typeof factories.TournamentTeamFactory.create>
	>[] = [];
	for (let teamNth = 0; teamNth < teamCount; teamNth++) {
		const roster = await factories.UserFactory.createMany(ROSTER_SIZE);
		teams.push(
			await factories.TournamentTeamFactory.create({
				tournamentId: tournament.id,
				memberUserIds: roster.map((user) => user.id),
				hasAvatar: withPrivateTeamInfo,
				mapPool: withPrivateTeamInfo
					? new MapPool({ TW: [], SZ: [1, 2], TC: [], RM: [], CB: [] })
					: undefined,
			}),
		);
	}

	const { token } = await factories.ApiTokenFactory.create({
		userId: ADMIN_ID,
		type: "write",
	});

	return {
		tournamentId: tournament.id,
		teamId: teams[0].id,
		teamIds: teams.map((team) => team.id),
		memberUserIds: teams[0].memberUserIds,
		token,
	};
}

function getApi(page: Page, token: string, apiPath: string) {
	return page.request.fetch(apiPath, { headers: authorized(token) });
}

function postApi(page: Page, token: string, apiPath: string, data: unknown) {
	return page.request.fetch(apiPath, {
		method: "POST",
		headers: authorized(token),
		data,
	});
}

async function fetchTeams(page: Page, token: string, tournamentId: number) {
	const response = await getApi(
		page,
		token,
		`/api/tournament/${tournamentId}/teams`,
	);
	expect(response.status()).toBe(200);

	return (await response.json()) as GetTournamentTeamsResponse;
}

async function teamByName(
	page: Page,
	token: string,
	{ tournamentId, name }: { tournamentId: number; name: string },
) {
	const teams = await fetchTeams(page, token, tournamentId);
	const team = teams.find((candidate) => candidate.name === name);
	invariant(team, `No team named ${name} in tournament ${tournamentId}`);

	return team;
}

async function readToken(factories: Factories, userId: number) {
	await factories.UserFactory.grant(userId, { roles: ["API_ACCESSER"] });

	const { token } = await factories.ApiTokenFactory.create({
		userId,
		type: "read",
	});

	return token;
}
