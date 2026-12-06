import { describe, expect, test } from "vitest";
import * as LinkEmbeds from "./LinkEmbeds";

const SITE = "https://sendou.ink";
const BUILD = "CB,ISM,ISM,SSU,NS,SSU,SSU,ISM,SJ,QR,QR,RSU";

describe("LinkEmbeds.targetOf", () => {
	test.each([
		{
			why: "user page",
			path: "/u/sendou",
			expected: { type: "user", identifier: "sendou" },
		},
		{
			why: "user sub page",
			path: "/u/sendou/builds?weapon=40",
			expected: { type: "user", identifier: "sendou" },
		},
		{
			why: "team page",
			path: "/t/team-olive/results",
			expected: { type: "team", customUrl: "team-olive" },
		},
		{
			why: "tournament page",
			path: "/to/15",
			expected: { type: "tournament", tournamentId: 15 },
		},
		{
			why: "tournament sub page",
			path: "/to/15/info#top",
			expected: { type: "tournament", tournamentId: 15 },
		},
		{
			why: "tournament teams list",
			path: "/to/15/teams",
			expected: { type: "tournament", tournamentId: 15 },
		},
		{
			why: "tournament team id not a number",
			path: "/to/15/teams/abc",
			expected: { type: "tournament", tournamentId: 15 },
		},
		{
			why: "tournament team",
			path: "/to/15/teams/215",
			expected: {
				type: "tournamentTeam",
				tournamentId: 15,
				tournamentTeamId: 215,
			},
		},
		{
			why: "tournament match",
			path: "/to/15/matches/386",
			expected: { type: "tournamentMatch", tournamentId: 15, matchId: 386 },
		},
		{
			why: "user seasons",
			path: "/u/sendou/seasons?season=3",
			expected: { type: "userSeasons", identifier: "sendou" },
		},
		{
			why: "user results",
			path: "/u/sendou/results",
			expected: { type: "userResults", identifier: "sendou" },
		},
		{
			why: "tournament brackets with one picked",
			path: "/to/15/brackets?idx=1",
			expected: { type: "tournamentBracket", tournamentId: 15, bracketIdx: 1 },
		},
		{
			why: "tournament brackets without one picked",
			path: "/to/15/brackets",
			expected: {
				type: "tournamentBracket",
				tournamentId: 15,
				bracketIdx: null,
			},
		},
		{
			why: "organization",
			path: "/org/sendouink/series",
			expected: { type: "organization", slug: "sendouink" },
		},
		{
			why: "SendouQ match",
			path: "/q/match/521",
			expected: { type: "sendouqMatch", matchId: 521 },
		},
		{
			why: "scrim",
			path: "/scrims/21",
			expected: { type: "scrim", scrimId: 21 },
		},
		{
			why: "lobby",
			path: "/lobbies/3",
			expected: { type: "lobby", lobbyId: 3, shareKey: null },
		},
		{
			why: "link-only lobby with its share key",
			path: "/lobbies/3?key=abcdefghij",
			expected: { type: "lobby", lobbyId: 3, shareKey: "abcdefghij" },
		},
		{
			why: "article",
			path: "/a/20xx-series-6-recap",
			expected: { type: "article", slug: "20xx-series-6-recap" },
		},
		{ why: "VOD", path: "/vods/1", expected: { type: "vod", vodId: 1 } },
		{
			why: "badge",
			path: "/badges/1",
			expected: { type: "badge", badgeId: 1 },
		},
		{
			why: "trophy",
			path: "/trophies/1",
			expected: { type: "trophy", trophyId: 1 },
		},
		{
			why: "analyzer link",
			path: `/analyzer?weapon=40&build=${BUILD}`,
			expected: {
				type: "build",
				weaponId: 40,
				build: [
					["CB", "ISM", "ISM", "SSU"],
					["NS", "SSU", "SSU", "ISM"],
					["SJ", "QR", "QR", "RSU"],
				],
			},
		},
	])("$why", ({ path, expected }) => {
		expect(LinkEmbeds.targetOf(path)).toEqual(expected);
	});

	test.each([
		{ why: "page without a card", path: "/builds/splattershot" },
		{ why: "front page", path: "/" },
		{ why: "user section without a user", path: "/u" },
		{ why: "tournament search", path: "/to/search" },
		{ why: "tournament id with leading zero", path: "/to/015" },
		{ why: "analyzer without a weapon", path: `/analyzer?build=${BUILD}` },
		{ why: "analyzer sub path", path: "/analyzer/x?weapon=40" },
		{ why: "malformed escape", path: "/u/%E0%A4%A" },
		{ why: "SendouQ page that isn't a match", path: "/q/looking" },
		{ why: "scrims list", path: "/scrims" },
		{ why: "lobby id not a number", path: "/lobbies/new" },
		{ why: "article sub path", path: "/a/some-article/edit" },
	])("null for $why", ({ path }) => {
		expect(LinkEmbeds.targetOf(path)).toBeNull();
	});
});

describe("LinkEmbeds.countForText", () => {
	test("counts every distinct target, past the limit too", () => {
		expect(
			LinkEmbeds.countForText(
				"https://sendou.ink/u/a https://sendou.ink/u/a/builds https://sendou.ink/to/1 https://sendou.ink/badges/2 https://example.com/u/b",
				SITE,
			),
		).toBe(3);
	});
});

describe("LinkEmbeds.forText", () => {
	test("leaves out external links and site pages without a card", () => {
		expect(
			LinkEmbeds.forText(
				"https://example.com/u/sendou and https://sendou.ink/builds",
				SITE,
			),
		).toEqual([]);
	});

	test("one card per target, keeping the first link's path", () => {
		const embeds = LinkEmbeds.forText(
			"https://sendou.ink/to/1/info then https://sendou.ink/to/1/teams",
			SITE,
		);

		expect(embeds).toEqual([
			{
				target: { type: "tournament", tournamentId: 1 },
				path: "/to/1/info",
				key: "/to/1",
			},
		]);
	});

	test("at most two cards", () => {
		const embeds = LinkEmbeds.forText(
			"https://sendou.ink/u/a https://sendou.ink/u/b https://sendou.ink/u/c",
			SITE,
		);

		expect(embeds.map((embed) => embed.path)).toEqual(["/u/a", "/u/b"]);
	});
});

describe("LinkEmbeds.resourceUrl", () => {
	test.each([
		{
			target: { type: "user", identifier: "a b" } as const,
			expected: "/link-embed/u/a%20b",
		},
		{
			target: { type: "tournamentMatch", tournamentId: 1, matchId: 2 } as const,
			expected: "/link-embed/to/1/matches/2",
		},
	])("$expected", ({ target, expected }) => {
		expect(LinkEmbeds.resourceUrl(target)).toBe(expected);
	});
});
