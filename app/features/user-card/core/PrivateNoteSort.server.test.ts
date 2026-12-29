import { beforeEach, describe, expect, test } from "vitest";
import * as PrivateUserNoteFactory from "~/db/seed/factories/PrivateUserNoteFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { withNoUser, withUserId } from "~/utils/Test";
import * as PrivateNoteSort from "./PrivateNoteSort.server";

const users = UserFactory.pool();
const viewerId = () => users.id(1);
const likedId = () => users.id(2);
const dislikedId = () => users.id(3);
const neutralId = () => users.id(4);
const unknownId = () => users.id(5);

const group = (
	name: string,
	...memberIds: number[]
): { name: string; members?: Array<{ id: number }> } => ({
	name,
	members: memberIds.map((id) => ({ id })),
});

describe("PrivateNoteSort.groups", () => {
	beforeEach(async () => {
		await users.create(5);

		for (const [targetId, sentiment] of [
			[likedId(), "POSITIVE"],
			[dislikedId(), "NEGATIVE"],
			[neutralId(), "NEUTRAL"],
		] as const) {
			await PrivateUserNoteFactory.create({
				authorId: viewerId(),
				targetId,
				sentiment,
			});
		}
	});

	const shownGroups = () => [
		group("disliked", dislikedId()),
		group("liked and disliked", likedId(), dislikedId()),
		group("neutral", neutralId()),
		{ name: "hidden members" },
		group("unknown", unknownId()),
		group("liked", unknownId(), likedId()),
	];

	const sortedNames = async () =>
		(await PrivateNoteSort.groups(shownGroups())).map(({ name }) => name);

	test("floats liked groups up and disliked ones down, keeping the order otherwise", async () => {
		expect(await withUserId(viewerId(), sortedNames)).toEqual([
			"liked",
			"neutral",
			"hidden members",
			"unknown",
			"disliked",
			"liked and disliked",
		]);
	});

	test.each([
		{ why: "another viewer", run: () => withUserId(unknownId(), sortedNames) },
		{ why: "a logged out viewer", run: () => withNoUser(sortedNames) },
	])("keeps the order for $why", async ({ run }) => {
		expect(await run()).toEqual(shownGroups().map(({ name }) => name));
	});
});
