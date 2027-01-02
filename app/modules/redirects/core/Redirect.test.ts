import { describe, expect, test } from "vitest";
import * as Redirect from "./Redirect";

describe("Redirect.resolve", () => {
	test.each([
		{
			why: "exact match",
			pathname: "/luti",
			expected: "/to/3192",
		},
		{
			why: "trailing slash",
			pathname: "/luti/",
			expected: "/to/3192",
		},
		{
			why: "wildcard root",
			pathname: "/to/3325",
			expected: "/to/3192",
		},
		{
			why: "wildcard suffix preserved",
			pathname: "/to/3325/teams/58397",
			expected: "/to/3192/teams/58397",
		},
		{
			why: "last division of a season",
			pathname: "/to/1253/results",
			expected: "/to/1066/results",
		},
		{
			why: "page that lost its route",
			pathname: "/play",
			expected: "/q",
		},
		{
			why: "target with a query string of its own",
			pathname: "/t",
			expected: "/?search=open&type=teams",
		},
		{
			why: "path with a param",
			pathname: "/u/sendou/edit-widgets",
			expected: "/settings?tab=widgets",
		},
		{
			why: "more than one segment in place of a param",
			pathname: "/u/sendou/builds/edit",
			expected: null,
		},
		{
			why: "no matching redirect",
			pathname: "/to/3192/teams/58397",
			expected: null,
		},
		{
			why: "id only a prefix of a redirected id",
			pathname: "/to/33250",
			expected: null,
		},
	])("$why", ({ pathname, expected }) => {
		expect(Redirect.resolve({ pathname })).toBe(expected);
	});

	test("keeps the query string", () => {
		expect(
			Redirect.resolve({ pathname: "/to/3330/teams", search: "?foo=bar" }),
		).toBe("/to/3192/teams?foo=bar");
	});

	test.each([
		{
			why: "division's playoffs",
			pathname: "/to/3330/brackets",
			search: "?idx=1",
			expected: "/to/3192/brackets?idx=11",
		},
		{
			why: "division's group stage with a group",
			pathname: "/to/1243/brackets",
			search: "?idx=0&group=123",
			expected: "/to/1066/brackets?idx=4&group=123",
		},
		{
			why: "first division's playoffs",
			pathname: "/to/3325/brackets",
			search: "?idx=1",
			expected: "/to/3192/brackets?idx=1",
		},
		{
			why: "no bracket picked",
			pathname: "/to/3337/brackets",
			search: "",
			expected: "/to/3192/brackets?division=24",
		},
		{
			why: "bracket the division tournament didn't have",
			pathname: "/to/3330/brackets",
			search: "?idx=5&group=123",
			expected: "/to/3192/brackets?division=10",
		},
	])(
		"old division bracket link opens the same bracket of the season: $why",
		({ pathname, search, expected }) => {
			expect(Redirect.resolve({ pathname, search })).toBe(expected);
		},
	);

	test("merges the query string into a target that has one", () => {
		expect(Redirect.resolve({ pathname: "/u", search: "?foo=bar" })).toBe(
			"/?search=open&type=users&foo=bar",
		);
	});

	test("resolved target is not itself redirected", () => {
		const target = Redirect.resolve({ pathname: "/to/3325/teams/58397" });

		expect(Redirect.resolve({ pathname: target! })).toBeNull();
	});
});
