import { beforeEach, describe, expect, test } from "vitest";
import * as SQMatchFactory from "~/db/seed/factories/SQMatchFactory";
import * as TeamFactory from "~/db/seed/factories/TeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as leaderboardMutations from "~/features/leaderboards/api/leaderboard-mutations";
import { MATCHES_COUNT_NEEDED_FOR_LEADERBOARD } from "~/features/leaderboards/leaderboards-constants";
import * as Seasons from "~/features/mmr/core/Seasons";
import { userIdsToIdentifier } from "~/features/mmr/mmr-utils";
import { pinClockInsideSeason } from "~/features/sendouq/tests/season-clock";
import { callMutation, readQuery } from "~/utils/Test";
import * as queries from "./front-page-queries";

const users = UserFactory.pool();
const winnerIds = () => users.ids(4);
const loserIds = () => users.ids().slice(4);

describe("topLeaderboards", () => {
	pinClockInsideSeason();

	beforeEach(async () => {
		await users.create(8);
		await TeamFactory.create({ name: "Winners", memberUserIds: winnerIds() });
		await TeamFactory.create({ name: "Losers", memberUserIds: loserIds() });
		for (let i = 0; i < MATCHES_COUNT_NEEDED_FOR_LEADERBOARD; i++) {
			await SQMatchFactory.create(
				{ alphaUserIds: winnerIds(), bravoUserIds: loserIds() },
				{ isConcluded: true },
			);
		}
	});

	const topTeamNames = async () =>
		(await readQuery(() => queries.topLeaderboards())).team.map(
			(team) => team.name,
		);

	test("leaves out a team staff just skipped", async () => {
		const staff = await UserFactory.createStaff();
		expect(await topTeamNames()).toEqual(["Winners", "Losers"]);

		await callMutation(
			() =>
				leaderboardMutations.skipTeam({
					season: Seasons.currentOrPrevious()!.nth,
					identifier: userIdsToIdentifier(winnerIds()),
				}),
			{ user: staff.id },
		);

		expect(await topTeamNames()).toEqual(["Losers"]);
	});
});
