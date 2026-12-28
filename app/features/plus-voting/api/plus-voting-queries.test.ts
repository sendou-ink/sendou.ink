import { beforeEach, describe, expect, test } from "vitest";
import * as PlusVoteFactory from "~/db/seed/factories/PlusVoteFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { readQuery } from "~/utils/Test";
import * as queries from "./plus-voting-queries";

const users = UserFactory.pool();
const voterId = () => users.id(1);
const votedId = () => users.id(2);

describe("plusVotingResults", () => {
	beforeEach(async () => {
		await users.create(2);
		await PlusVoteFactory.create({ authorId: voterId(), votedId: votedId() });
	});

	test("lists the voted players without their scores", async () => {
		const { results } = await readQuery(() => queries.plusVotingResults(), {
			user: voterId(),
		});

		expect(results).toEqual([
			{
				tier: 1,
				passed: [
					{
						id: votedId(),
						username: expect.any(String),
						customUrl: null,
						wasSuggested: expect.anything(),
					},
				],
				failed: [],
			},
		]);
	});
});
