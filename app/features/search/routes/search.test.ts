import { beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { wrappedLoader } from "~/utils/Test";
import { searchSearchParams } from "../search-search-params";
import { loader } from "./search";

const searchLoader = wrappedLoader<Awaited<ReturnType<typeof loader>>>({
	loader,
});

const users = UserFactory.pool();

const searcherId = () => users.id(1);
const idTargetId = () => users.id(2);

const searchUserIds = async (query: string) => {
	const data = await searchLoader({
		user: searcherId(),
		url: searchSearchParams.href("/search", { q: query, type: "users" }),
	});

	return data!.results.map((result) => result.id);
};

describe("search loader: users", () => {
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
