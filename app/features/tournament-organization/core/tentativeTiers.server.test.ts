import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentOrganizationFactory from "~/db/seed/factories/TournamentOrganizationFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import {
	getTentativeTier,
	refreshTentativeTiersCache,
} from "./tentativeTiers.server";

const users = UserFactory.pool();

describe("getTentativeTier", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	test("gives no tier to an event of a series without tier history whose name contains another series' name", async () => {
		const org = await TournamentOrganizationFactory.create(
			{ ownerId: users.id(1) },
			{
				series: ["Teacup", "Teacup Specials"].map((name) => ({
					name,
					description: null,
					showLeaderboard: false,
				})),
			},
		);
		await TournamentFactory.createPlayed(
			{
				name: "Teacup #47",
				authorId: users.id(1),
				organizationId: org.id,
				startTimes: [1_700_000_000],
				minMembersPerTeam: 1,
			},
			{
				teamRosters: [[users.id(2)], [users.id(3)]],
				playedOut: "all",
				tier: 3,
			},
		);

		await refreshTentativeTiersCache();

		expect(getTentativeTier(org.id, "Teacup #48")).toBe(3);
		expect(getTentativeTier(org.id, "Teacup Specials #3")).toBeNull();
	});
});
