import { describe, expect, test } from "vitest";
import * as MessageLinks from "./MessageLinks";

const SITE = "https://sendou.ink";

describe("MessageLinks.isSplatnetRoomUrl", () => {
	test.each([
		"https://s.nintendo.com/av5ja-lp1/znca/game/4834290508791808?p=%2Froom_creator%2Finvitation%2F1f14e24b-3c9e-6352-8a80-b7993ffad0d0",
		"https://s.nintendo.com/av5ja-lp1/abc123",
		"https://s.nintendo.com/abcdef",
	])("accepts %s", (url) => {
		expect(MessageLinks.isSplatnetRoomUrl(url)).toBe(true);
	});

	test.each([
		["http://s.nintendo.com/abc", "http, not https"],
		["https://sanintendoacom.evil.tld/lobby", "unescaped-dot lookalike host"],
		["https://s-nintendo-com.evil.tld/lobby", "dash variant host"],
		["https://s.nintendo.com@evil.com/abc", "userinfo in the URL"],
		["https://s.nintendo.com:8080/abc", "custom port"],
		["https://s.nintendo.com/abc?redirect=evil.com", "query string"],
		["https://s.nintendo.com/abc#@evil.com", "fragment"],
		["https://s.nintendo.com./abc", "trailing dot in the hostname"],
		["https://s.nintendo.com/", "empty path"],
		["https://s.nintendo.com/abc!def", "disallowed characters in the path"],
		["not a url", "malformed URL"],
	])("rejects %s (%s)", (url) => {
		expect(MessageLinks.isSplatnetRoomUrl(url)).toBe(false);
	});
});

describe("MessageLinks.find", () => {
	test("returns empty array when no links", () => {
		expect(MessageLinks.find("just chatting here", SITE)).toEqual([]);
	});

	test("finds every kind of link with its index, in order", () => {
		const text =
			"join https://s.nintendo.com/abc123 then https://sendou.ink/q or https://example.com/x";
		expect(MessageLinks.find(text, SITE)).toEqual([
			{
				type: "splatnetRoom",
				url: "https://s.nintendo.com/abc123",
				index: 5,
			},
			{
				type: "site",
				url: "https://sendou.ink/q",
				index: 40,
				path: "/q",
			},
			{ type: "external", url: "https://example.com/x", index: 64 },
		]);
	});

	test.each([
		{
			why: "ending a sentence",
			text: "see https://example.com/a.",
			url: "https://example.com/a",
		},
		{
			why: "several marks",
			text: "see https://example.com/a?!",
			url: "https://example.com/a",
		},
		{
			why: "a comma",
			text: "https://example.com/a, then",
			url: "https://example.com/a",
		},
		{
			why: "inside parentheses",
			text: "(https://example.com/a)",
			url: "https://example.com/a",
		},
		{
			why: "parentheses that belong to the URL",
			text: "https://en.wikipedia.org/wiki/Ink_(disambiguation)",
			url: "https://en.wikipedia.org/wiki/Ink_(disambiguation)",
		},
		{
			why: "in quotes",
			text: '"https://example.com/a"',
			url: "https://example.com/a",
		},
		{
			why: "a query string kept",
			text: "https://example.com/a?b=1&c=2",
			url: "https://example.com/a?b=1&c=2",
		},
		{
			why: "a hash kept",
			text: "https://example.com/a#top",
			url: "https://example.com/a#top",
		},
		{
			why: "next to a mention token",
			text: "https://example.com/a<mention-1>",
			url: "https://example.com/a",
		},
		{
			why: "upper case scheme",
			text: "HTTPS://example.com/a",
			url: "HTTPS://example.com/a",
		},
	])("finds the URL $why", ({ text, url }) => {
		expect(MessageLinks.find(text, SITE).map((link) => link.url)).toEqual([
			url,
		]);
	});

	test.each([
		{ why: "no scheme", text: "example.com/a" },
		{ why: "another scheme", text: "ftp://example.com/a javascript:alert(1)" },
		{ why: "no host", text: "https:// and http://" },
		{ why: "only punctuation after the scheme", text: "https://..." },
	])("finds nothing with $why", ({ text }) => {
		expect(MessageLinks.find(text, SITE)).toEqual([]);
	});

	test.each([
		{ why: "the site itself", url: "https://sendou.ink/builds", type: "site" },
		{ why: "http to the site", url: "http://sendou.ink/builds", type: "site" },
		{
			why: "a subdomain",
			url: "https://docs.sendou.ink/builds",
			type: "external",
		},
		{
			why: "a lookalike host",
			url: "https://sendou.ink.evil.com/builds",
			type: "external",
		},
		{
			why: "userinfo pointing elsewhere",
			url: "https://sendou.ink@evil.com/builds",
			type: "external",
		},
	])("treats $why as $type", ({ url, type }) => {
		expect(MessageLinks.find(url, SITE)[0].type).toBe(type);
	});

	test.each([
		{
			why: "a page",
			url: "https://sendou.ink/builds/splattershot",
			path: "/builds/splattershot",
		},
		{ why: "the front page", url: "https://sendou.ink", path: "/" },
		{
			why: "search and hash",
			url: "https://sendou.ink/q?x=1#a",
			path: "/q?x=1#a",
		},
		{
			why: "doubled leading slashes",
			url: "https://sendou.ink//evil.com/a",
			path: "/evil.com/a",
		},
		{
			why: "a backslash",
			url: "https://sendou.ink/\\evil.com",
			path: "/evil.com",
		},
	])("keeps the path of $why", ({ url, path }) => {
		expect(MessageLinks.find(url, SITE)).toEqual([
			{ type: "site", url, index: 0, path },
		]);
	});

	test("a SplatNet link with a query string is an external link", () => {
		const text = "https://s.nintendo.com/abc?redirect=https://evil.com";
		expect(MessageLinks.find(text, SITE)).toEqual([
			{ type: "external", url: text, index: 0 },
		]);
	});

	test("matches the site by host, port included", () => {
		expect(
			MessageLinks.find("http://localhost:5173/q", "http://localhost:5173")[0]
				.type,
		).toBe("site");
		expect(
			MessageLinks.find("http://localhost:5174/q", "http://localhost:5173")[0]
				.type,
		).toBe("external");
	});
});

describe("MessageLinks.sitePage", () => {
	test.each([
		{
			path: "/builds",
			navItem: "builds",
			labelKey: "common:pages.builds",
			rest: "",
		},
		{
			path: "/builds/splattershot",
			navItem: "builds",
			labelKey: "common:pages.builds",
			rest: "splattershot",
		},
		{
			path: "/q/match/5",
			navItem: "sendouq",
			labelKey: "common:pages.sendouq",
			rest: "match/5",
		},
		{
			path: "/q?tab=a",
			navItem: "sendouq",
			labelKey: "common:pages.sendouq",
			rest: "?tab=a",
		},
		{
			path: "/plus/voting",
			navItem: "plus",
			labelKey: "common:pages.plus",
			rest: "voting",
		},
		{
			path: "/a/some-article",
			navItem: "articles",
			labelKey: "common:pages.articles",
			rest: "some-article",
		},
		{
			path: "/to/12/brackets",
			navItem: "medal",
			labelKey: "common:chat.link.tournament",
			rest: "12/brackets",
		},
		{
			path: "/u/sendou",
			navItem: "u",
			labelKey: "common:chat.link.user",
			rest: "sendou",
		},
		{ path: "/faq", navItem: null, labelKey: "common:pages.faq", rest: "" },
		{
			path: "/some-unknown/page",
			navItem: null,
			labelKey: null,
			rest: "some-unknown/page",
		},
		{
			path: "/constructor",
			navItem: null,
			labelKey: null,
			rest: "constructor",
		},
		{ path: "/", navItem: null, labelKey: null, rest: "" },
	])("$path", ({ path, ...expected }) => {
		expect(MessageLinks.sitePage(path)).toEqual(expected);
	});
});
