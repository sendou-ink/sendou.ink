import { addDays, addHours, subDays } from "date-fns";
import { beforeEach, describe, expect, test } from "vitest";
import * as BadgeFactory from "~/db/seed/factories/BadgeFactory";
import * as ScrimPostFactory from "~/db/seed/factories/ScrimPostFactory";
import * as SQMatchFactory from "~/db/seed/factories/SQMatchFactory";
import * as TeamFactory from "~/db/seed/factories/TeamFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentOrganizationFactory from "~/db/seed/factories/TournamentOrganizationFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { type TestUser, wrappedLoader } from "~/utils/Test";
import type { LinkEmbedData } from "../chat-types";
import { loader } from "./link-embed.$";

const users = UserFactory.pool();

const organizerId = () => users.id(1);
const viewerId = () => users.id(2);

const embedLoader = wrappedLoader<{ embed: LinkEmbedData | null }>({
	loader,
});

/** `user` `null` for a logged out viewer. */
const embedOf = async (path: string, user: TestUser | null = viewerId()) => {
	const [pathname] = path.split("?");
	const { embed } = await embedLoader({
		user: user ?? undefined,
		params: { "*": pathname.replace(/^\//, "") },
		url: `/link-embed${path}`,
	});

	return embed;
};

beforeEach(async () => {
	await users.create(4);
});

describe("link embed loader", () => {
	test("a user link gets their card", async () => {
		const embed = await embedOf(`/u/${organizerId()}/builds`);

		expect(embed?.type === "user" && embed.card.id).toBe(organizerId());
	});

	test("a team link gets its name and members", async () => {
		const team = await TeamFactory.create({
			name: "Team Olive",
			memberUserIds: [organizerId(), viewerId()],
		});

		const embed = await embedOf(`/t/${team.customUrl}`);

		expect(embed).toMatchObject({ type: "team", name: "Team Olive" });
		expect(embed?.type === "team" && embed.members).toHaveLength(2);
	});

	test("a tournament link gets its name and team count", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			name: "In The Zone 1",
		});
		await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [viewerId()],
		});

		const embed = await embedOf(`/to/${tournament.id}/info`);

		expect(embed).toMatchObject({
			type: "tournament",
			name: "In The Zone 1",
			teamsCount: 1,
			status: "UPCOMING",
		});
	});

	test("a tournament team link gets its name and roster", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
		});
		const team = await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [viewerId(), users.id(3)],
			team: { name: "Moonlit Tide", prefersNotToHost: 0, teamId: null },
		});

		const embed = await embedOf(`/to/${tournament.id}/teams/${team.id}`);

		expect(embed).toMatchObject({
			type: "tournamentTeam",
			name: "Moonlit Tide",
		});
		expect(embed?.type === "tournamentTeam" && embed.members).toHaveLength(2);
	});

	test("a tournament match link gets its teams and score", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			minMembersPerTeam: 1,
		});
		for (const userId of users.ids()) {
			await TournamentTeamFactory.create(
				{ tournamentId: tournament.id, memberUserIds: [userId] },
				{ isCheckedIn: true },
			);
		}
		const [firstMatch] = await TournamentFactory.startBracket(tournament.id);
		await TournamentFactory.playMatches(tournament.id, {
			matchIds: [firstMatch.id],
		});

		const embed = await embedOf(
			`/to/${tournament.id}/matches/${firstMatch.id}`,
		);

		expect(embed?.type).toBe("tournamentMatch");
		if (embed?.type !== "tournamentMatch") return;
		expect(embed.teams.map((team) => team.score).sort()).toEqual([0, 2]);
		expect(embed.teams.filter((team) => team.isWinner)).toHaveLength(1);
		expect(embed.status).toBe("FINISHED");
		expect(embed.roundName).not.toBeNull();
	});

	test("a draft tournament gets a card only for its organizers", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			isDraft: true,
		});

		expect(await embedOf(`/to/${tournament.id}`, viewerId())).toBeNull();
		expect(await embedOf(`/to/${tournament.id}`, organizerId())).toMatchObject({
			type: "tournament",
		});
	});

	test.each([
		{ why: "an unknown user", path: "/u/nobody-here" },
		{ why: "an unknown team", path: "/t/nobody-here" },
		{ why: "an unknown tournament", path: "/to/999999" },
		{ why: "a page without a card", path: "/builds" },
		{ why: "an analyzer link, drawn client side", path: "/analyzer" },
	])("null for $why", async ({ path }) => {
		expect(await embedOf(path)).toBeNull();
	});

	test("a match of another tournament is null", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			minMembersPerTeam: 1,
		});
		for (const userId of users.ids()) {
			await TournamentTeamFactory.create(
				{ tournamentId: tournament.id, memberUserIds: [userId] },
				{ isCheckedIn: true },
			);
		}
		const [firstMatch] = await TournamentFactory.startBracket(tournament.id);
		const otherTournament = await TournamentFactory.create({
			authorId: organizerId(),
		});

		expect(
			await embedOf(`/to/${otherTournament.id}/matches/${firstMatch.id}`),
		).toBeNull();
	});
});

describe("link embed loader, pages with their own rules", () => {
	test("a scrim gets a card only for its participants", async () => {
		const scrim = await ScrimPostFactory.create(
			{
				users: [{ userId: organizerId(), isOwner: 1 }],
				startsAt: dateToDatabaseTimestamp(addHours(new Date(), 1)),
			},
			{
				requests: [
					{ users: [{ userId: viewerId(), isOwner: 1 }], isAccepted: true },
				],
			},
		);

		expect(await embedOf(`/scrims/${scrim.id}`, viewerId())).toMatchObject({
			type: "scrim",
			status: "BOOKED",
		});
		expect(await embedOf(`/scrims/${scrim.id}`, users.id(3))).toBeNull();
		expect(await embedOf(`/scrims/${scrim.id}`, null)).toBeNull();
	});

	test("a scrim nobody has booked yet gets no card", async () => {
		const scrim = await ScrimPostFactory.create({
			users: [{ userId: organizerId(), isOwner: 1 }],
		});

		expect(await embedOf(`/scrims/${scrim.id}`, organizerId())).toBeNull();
	});

	test("a user's seasons need a logged in viewer, like the page", async () => {
		expect(await embedOf(`/u/${organizerId()}/seasons`, null)).toBeNull();
		expect(await embedOf(`/u/${organizerId()}/seasons`)).toMatchObject({
			type: "userSeasons",
			season: null,
			rank: null,
		});
	});

	test("a SendouQ match reported by one side waits for the other's confirmation", async () => {
		await users.create(8);
		const match = await SQMatchFactory.create(
			{ alphaUserIds: users.ids(4), bravoUserIds: users.ids(8).slice(4) },
			{ isReported: true },
		);

		const embed = await embedOf(`/q/match/${match.id}`);

		expect(embed).toMatchObject({ type: "sendouqMatch", status: "REPORTED" });
		if (embed?.type !== "sendouqMatch") return;
		expect(embed.groups[0].isWinner).toBe(true);
		expect(embed.groups[0].members).toHaveLength(4);
	});

	test("a tournament bracket counts its played sets", async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			minMembersPerTeam: 1,
		});
		for (const userId of users.ids()) {
			await TournamentTeamFactory.create(
				{ tournamentId: tournament.id, memberUserIds: [userId] },
				{ isCheckedIn: true },
			);
		}
		const [firstMatch] = await TournamentFactory.startBracket(tournament.id);
		await TournamentFactory.playMatches(tournament.id, {
			matchIds: [firstMatch.id],
		});

		expect(await embedOf(`/to/${tournament.id}/brackets?idx=0`)).toMatchObject({
			type: "tournamentBracket",
			setsDone: 1,
			// both semifinals and the final
			setsTotal: 3,
			status: "ONGOING",
		});
	});

	test("an organization shows its next event, not a hidden or a past one", async () => {
		const organization = await TournamentOrganizationFactory.create({
			ownerId: organizerId(),
		});
		await TournamentFactory.create({
			authorId: organizerId(),
			organizationId: organization.id,
			name: "Past Cup",
			startTimes: [dateToDatabaseTimestamp(subDays(new Date(), 1))],
		});
		await TournamentFactory.create({
			authorId: organizerId(),
			organizationId: organization.id,
			name: "Draft Cup",
			isDraft: true,
			startTimes: [dateToDatabaseTimestamp(addDays(new Date(), 1))],
		});
		await TournamentFactory.create({
			authorId: organizerId(),
			organizationId: organization.id,
			name: "Next Cup",
			startTimes: [dateToDatabaseTimestamp(addDays(new Date(), 2))],
		});

		const embed = await embedOf(`/org/${organization.slug}`);

		expect(embed).toMatchObject({ type: "organization" });
		expect(embed?.type === "organization" && embed.nextEvent?.name).toBe(
			"Next Cup",
		);
	});

	test("a badge gets its name and owner count", async () => {
		const badge = await BadgeFactory.create(
			{ displayName: "Sundae Champion" },
			{ ownerIds: [organizerId(), viewerId()] },
		);

		expect(await embedOf(`/badges/${badge.id}`)).toMatchObject({
			type: "badge",
			displayName: "Sundae Champion",
			ownerCount: 2,
		});
	});

	test("an article gets its title and date from its file", async () => {
		expect(await embedOf("/a/20xx-series-6-recap")).toMatchObject({
			type: "article",
			title: "20XX Series 6 Recap",
			date: "2026-03-17",
		});
	});

	test.each([
		{ why: "an unknown SendouQ match", path: "/q/match/999999" },
		{ why: "an unknown lobby", path: "/lobbies/999999" },
		{ why: "an unknown article", path: "/a/no-such-article" },
		{ why: "an unknown VOD", path: "/vods/999999" },
		{ why: "an unknown badge", path: "/badges/999999" },
		{ why: "an unknown trophy", path: "/trophies/999999" },
		{ why: "an unknown organization", path: "/org/no-such-org" },
	])("null for $why", async ({ path }) => {
		expect(await embedOf(path)).toBeNull();
	});
});
