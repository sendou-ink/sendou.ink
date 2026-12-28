import { beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { readQuery } from "~/utils/Test";
import * as queries from "./search-queries";

const users = UserFactory.pool();

const searcherId = () => users.id(1);
const idTargetId = () => users.id(2);

const searchUserIds = async (query: string) => {
	const data = await readQuery(
		() => queries.search({ query, type: "users", limit: 10 }),
		{ user: searcherId() },
	);

	return data!.results.map((result) => result.id);
};

describe("search, users", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	test("an all-digit query finds the user with that id first, then users named so", async () => {
		const namedUser = await UserFactory.create({
			defaultName: String(idTargetId()),
		});

		expect(await searchUserIds(String(idTargetId()))).toEqual([
			idTargetId(),
			namedUser.id,
		]);
	});

	test("an all-digit query matching no id finds users named so", async () => {
		const namedUser = await UserFactory.create({ defaultName: "40404" });

		expect(await searchUserIds("40404")).toEqual([namedUser.id]);
	});
});
