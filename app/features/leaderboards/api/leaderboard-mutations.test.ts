import { beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as Seasons from "~/features/mmr/core/Seasons";
import { callMutationAnswer } from "~/utils/Test";
import * as mutations from "./leaderboard-mutations";

const users = UserFactory.pool();

describe("skipTeam and unskipTeam", () => {
	beforeEach(async () => {
		await UserFactory.createAdmin();
		await users.create(4);
	});

	test.each([
		{ why: "skipping", mutation: mutations.skipTeam },
		{ why: "unskipping", mutation: mutations.unskipTeam },
	])(
		"rejects a user without the staff role $why a team",
		async ({ mutation }) => {
			const answer = await callMutationAnswer(
				() =>
					mutation({
						season: Seasons.currentOrPrevious()!.nth,
						identifier: users.ids().join("-"),
					}),
				{ user: users.id(1) },
			);

			expect((answer as Response).status).toBe(403);
		},
	);
});
