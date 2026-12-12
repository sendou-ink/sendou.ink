import { describe, expect, test } from "vitest";
import * as HelpdeskWebhook from "./HelpdeskWebhook";

const ORG_URL = "https://discord.com/api/webhooks/1/org";
const SERIES_URL = "https://discord.com/api/webhooks/2/series";

describe("HelpdeskWebhook.isValidUrl", () => {
	test.each([
		{ why: "a webhook link", url: SERIES_URL, expected: true },
		{
			why: "a token with dashes and underscores",
			url: "https://discord.com/api/webhooks/123456789/aB-c_D",
			expected: true,
		},
		{
			why: "http",
			url: "http://discord.com/api/webhooks/1/abc",
			expected: false,
		},
		{
			why: "another host",
			url: "https://example.com/api/webhooks/1/abc",
			expected: false,
		},
		{
			why: "a lookalike host",
			url: "https://discord.com.example.com/api/webhooks/1/abc",
			expected: false,
		},
		{
			why: "a Discord link that isn't a webhook",
			url: "https://discord.com/channels/1/2",
			expected: false,
		},
		{
			why: "no token",
			url: "https://discord.com/api/webhooks/1",
			expected: false,
		},
		{
			why: "a path after the token",
			url: "https://discord.com/api/webhooks/1/abc/../../users/@me",
			expected: false,
		},
	])("$why", ({ url, expected }) => {
		expect(HelpdeskWebhook.isValidUrl(url)).toBe(expected);
	});
});

describe("HelpdeskWebhook.urlForEvent", () => {
	const organization = ({
		orgUrl = ORG_URL,
		seriesUrl = SERIES_URL,
	}: {
		orgUrl?: string | null;
		seriesUrl?: string | null;
	} = {}) => ({
		helpdeskWebhookUrl: orgUrl,
		series: [
			{ substringMatches: ["other cup"], helpdeskWebhookUrl: "unused" },
			{ substringMatches: ["picnic"], helpdeskWebhookUrl: seriesUrl },
		],
	});

	test.each([
		{
			why: "the matching series' webhook",
			org: organization(),
			eventName: "PICNIC #12",
			expected: SERIES_URL,
		},
		{
			why: "the organization's when the series has none",
			org: organization({ seriesUrl: null }),
			eventName: "PICNIC #12",
			expected: ORG_URL,
		},
		{
			why: "the organization's when no series matches",
			org: organization(),
			eventName: "Some One-Off",
			expected: ORG_URL,
		},
		{
			why: "the series' when the organization has none",
			org: organization({ orgUrl: null }),
			eventName: "PICNIC #12",
			expected: SERIES_URL,
		},
		{
			why: "none when neither has one",
			org: organization({ orgUrl: null, seriesUrl: null }),
			eventName: "PICNIC #12",
			expected: null,
		},
	])("$why", ({ org, eventName, expected }) => {
		expect(HelpdeskWebhook.urlForEvent({ eventName, organization: org })).toBe(
			expected,
		);
	});
});
