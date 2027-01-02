import { describe, expect, test } from "vitest";
import * as SiteLogoSeason from "./SiteLogoSeason";

const HELSINKI = "Europe/Helsinki";
const CHRISTMAS_RED = "#F0283C";
const SPLATOON_1_ORANGE = "#EB7D1C";
const SPLATOON_2_PINK = "#FD1C94";
const SPLATOON_3_YELLOW = "#F7EB28";

describe("SiteLogoSeason.at", () => {
	test.each([
		{
			why: "first minute of December 18",
			now: "2026-12-17T22:00:00Z",
			timezone: HELSINKI,
			topInk: CHRISTMAS_RED,
		},
		{
			why: "last minute of December 17",
			now: "2026-12-17T21:59:00Z",
			timezone: HELSINKI,
			topInk: null,
		},
		{
			why: "last minute of Christmas Day",
			now: "2026-12-25T21:59:00Z",
			timezone: HELSINKI,
			topInk: CHRISTMAS_RED,
		},
		{
			why: "first minute of December 26",
			now: "2026-12-25T22:00:00Z",
			timezone: HELSINKI,
			topInk: null,
		},
		{
			why: "still December 17 where the viewer is",
			now: "2026-12-18T05:00:00Z",
			timezone: "America/Los_Angeles",
			topInk: null,
		},
		{
			why: "UTC's calendar without a time zone",
			now: "2026-12-18T05:00:00Z",
			timezone: null,
			topInk: CHRISTMAS_RED,
		},
		{
			why: "an ordinary day",
			now: "2026-07-15T12:00:00Z",
			timezone: HELSINKI,
			topInk: null,
		},
		{
			why: "the day before a launch day",
			now: "2027-07-20T12:00:00Z",
			timezone: HELSINKI,
			topInk: null,
		},
	])("$why -> $topInk", ({ now, timezone, topInk }) => {
		expect(
			SiteLogoSeason.at(Temporal.Instant.from(now), timezone)?.dress.inks.a ??
				null,
		).toBe(topInk);
	});

	test.each([
		{
			why: "Splatoon turning 12",
			now: "2027-05-28T12:00:00Z",
			topInk: SPLATOON_1_ORANGE,
			badge: "12th",
		},
		{
			why: "Splatoon 2 turning 10",
			now: "2027-07-21T12:00:00Z",
			topInk: SPLATOON_2_PINK,
			badge: "10th",
		},
		{
			why: "Splatoon 3 turning 5",
			now: "2027-09-09T12:00:00Z",
			topInk: SPLATOON_3_YELLOW,
			badge: "5th",
		},
		{
			why: "Splatoon turning 21",
			now: "2036-05-28T12:00:00Z",
			topInk: SPLATOON_1_ORANGE,
			badge: "21st",
		},
		{
			why: "Splatoon turning 22",
			now: "2037-05-28T12:00:00Z",
			topInk: SPLATOON_1_ORANGE,
			badge: "22nd",
		},
		{
			why: "Splatoon turning 23",
			now: "2038-05-28T12:00:00Z",
			topInk: SPLATOON_1_ORANGE,
			badge: "23rd",
		},
		{
			why: "Splatoon 3 turning 11",
			now: "2033-09-09T12:00:00Z",
			topInk: SPLATOON_3_YELLOW,
			badge: "11th",
		},
	])("$why -> $badge", ({ now, topInk, badge }) => {
		const logo = SiteLogoSeason.at(Temporal.Instant.from(now), HELSINKI);

		expect(logo?.dress.inks.a).toBe(topInk);
		expect(logo?.badge).toBe(badge);
	});

	test("shows no badge and lets it snow at Christmas", () => {
		const logo = SiteLogoSeason.at(
			Temporal.Instant.from("2026-12-24T12:00:00Z"),
			HELSINKI,
		);

		expect(logo?.badge).toBeNull();
		expect(logo?.dress.hasSnowfall).toBe(true);
	});

	test("does not snow on a launch day", () => {
		const logo = SiteLogoSeason.at(
			Temporal.Instant.from("2027-07-21T12:00:00Z"),
			HELSINKI,
		);

		expect(logo?.dress.hasSnowfall).toBe(false);
	});
});
