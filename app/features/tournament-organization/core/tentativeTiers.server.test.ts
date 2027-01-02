import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentOrganizationFactory from "~/db/seed/factories/TournamentOrganizationFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import type { TournamentTierNumber } from "~/features/tournament/core/tiering";
import * as TournamentOrganizationRepository from "../TournamentOrganizationRepository.server";
import {
	getSeriesTentativeTier,
	getTentativeTier,
	refreshTentativeTiersCache,
} from "./tentativeTiers.server";

const users = UserFactory.pool();

const FIRST_STARTS_AT = Temporal.Instant.from("2023-11-14T22:13:20Z");
const WEEK_IN_HOURS = 7 * 24;

beforeEach(async () => {
	await users.create(3);
});

describe("getTentativeTier", () => {
	test("gives no tier to an event of a series without tiered tournaments whose name contains another series' name", async () => {
		const org = await createOrganization(["Teacup", "Teacup Specials"]);
		await playTournament({ organizationId: org.id, name: "Teacup #47" });

		await refreshTentativeTiersCache();

		expect(getTentativeTier(org.id, "Teacup #48")).toBe(3);
		expect(getTentativeTier(org.id, "Teacup Specials #3")).toBeNull();
	});

	test("takes the tier from the latest five tournaments of the series by start time", async () => {
		const org = await createOrganization(["Teacup"]);
		// the oldest ones are finalized last
		for (const [week, tier] of [
			[2, 5],
			[3, 5],
			[4, 5],
			[5, 2],
			[6, 2],
			[0, 2],
			[1, 2],
		] as const) {
			await playTournament({
				organizationId: org.id,
				name: `Teacup #${week}`,
				tier,
				week,
			});
		}

		await refreshTentativeTiersCache();

		expect(getTentativeTier(org.id, "Teacup #7")).toBe(5);
	});

	test("is up to date after a tournament of the series is finalized", async () => {
		const org = await createOrganization(["Teacup"]);
		await refreshTentativeTiersCache();

		await playTournament({ organizationId: org.id, name: "Teacup #1" });

		expect(getTentativeTier(org.id, "Teacup #2")).toBe(3);
	});
});

describe("getSeriesTentativeTier", () => {
	test("leaves out the tournaments a new, more specific series takes", async () => {
		const org = await createOrganization(["Teacup"]);
		await playTournament({
			organizationId: org.id,
			name: "Teacup #47",
			tier: 3,
		});
		await playTournament({
			organizationId: org.id,
			name: "Teacup Specials #2",
			tier: 1,
			week: 1,
		});
		const [teacup] = await seriesOf(org.slug);

		await refreshTentativeTiersCache();
		const tierBefore = getSeriesTentativeTier({
			organizationId: org.id,
			seriesId: teacup.id,
		});

		await TournamentOrganizationRepository.update({
			id: org.id,
			name: "Sendou.ink",
			description: null,
			socials: null,
			helpdeskWebhookUrl: null,
			members: [{ userId: users.id(1), role: "ADMIN", roleDisplayName: null }],
			series: [
				{ ...seriesInput("Teacup"), id: teacup.id },
				seriesInput("Teacup Specials"),
			],
			badges: [],
		});
		await refreshTentativeTiersCache();

		const tiersAfter = (await seriesOf(org.slug)).map((series) => [
			series.name,
			getSeriesTentativeTier({ organizationId: org.id, seriesId: series.id }),
		]);
		expect(tierBefore).toBe(2);
		expect(tiersAfter).toEqual([
			["Teacup", 3],
			["Teacup Specials", 1],
		]);
	});
});

function createOrganization(seriesNames: string[]) {
	return TournamentOrganizationFactory.create(
		{ ownerId: users.id(1), name: "Sendou.ink" },
		{ series: seriesNames.map(seriesInput) },
	);
}

function seriesInput(name: string) {
	return {
		name,
		description: null,
		showLeaderboard: false,
		helpdeskWebhookUrl: null,
	};
}

async function seriesOf(slug: string) {
	const organization = await TournamentOrganizationRepository.findBySlug(slug);

	return organization?.series ?? [];
}

function playTournament({
	organizationId,
	name,
	tier = 3,
	week = 0,
}: {
	organizationId: number;
	name: string;
	tier?: TournamentTierNumber;
	week?: number;
}) {
	return TournamentFactory.createPlayed(
		{
			name,
			authorId: users.id(1),
			organizationId,
			startTimes: [FIRST_STARTS_AT.add({ hours: week * WEEK_IN_HOURS })],
			minMembersPerTeam: 1,
		},
		{
			teamRosters: [[users.id(2)], [users.id(3)]],
			playedOut: "all",
			tier,
		},
	);
}
