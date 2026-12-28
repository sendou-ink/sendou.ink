import { beforeEach, describe, expect, test } from "vitest";
import * as AssociationFactory from "~/db/seed/factories/AssociationFactory";
import * as ScrimPostFactory from "~/db/seed/factories/ScrimPostFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { readQuery } from "~/utils/Test";
import { scrimsFiltersSearchParams } from "../scrims-search-params";
import * as queries from "./scrim-post-queries";

const users = UserFactory.pool();

const viewerId = () => users.id(1);
const otherUserId = () => users.id(2);
const requesterId = () => users.id(3);

describe("scrimPosts", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	const createAssociation = () =>
		AssociationFactory.create(
			{ userId: otherUserId() },
			{ memberUserIds: [viewerId()] },
		);

	const postsFilteredByAssociation = (associationId: number) =>
		readQuery(() => queries.scrimPosts(associationId), { user: viewerId() });

	test("only lists posts of the association filtered by", async () => {
		const association = await createAssociation();

		const { id: associationPostId } = await ScrimPostFactory.create({
			users: [{ userId: otherUserId(), isOwner: 1 }],
			visibility: { forAssociation: association.id },
		});
		await ScrimPostFactory.create({
			users: [{ userId: otherUserId(), isOwner: 1 }],
		});

		const data = await postsFilteredByAssociation(association.id);

		expect(data.posts.neutral.map((post) => post.id)).toEqual([
			associationPostId,
		]);
	});

	test("keeps the viewer's own public post listed while filtering by association", async () => {
		const association = await createAssociation();

		const { id: ownPostId } = await ScrimPostFactory.create({
			users: [{ userId: viewerId(), isOwner: 1 }],
		});

		const data = await postsFilteredByAssociation(association.id);

		expect(data.posts.owned.map((post) => post.id)).toEqual([ownPostId]);
	});

	test("keeps a booked scrim listed while filtering by association", async () => {
		const association = await createAssociation();

		const { id: bookedPostId } = await ScrimPostFactory.create(
			{
				users: [{ userId: viewerId(), isOwner: 1 }],
			},
			{
				requests: [
					{
						users: [{ userId: requesterId(), isOwner: 1 }],
						isAccepted: true,
					},
				],
			},
		);

		const data = await postsFilteredByAssociation(association.id);

		expect(data.posts.booked.map((post) => post.id)).toEqual([bookedPostId]);
	});

	test("ignores a filter for an association the viewer is not in", async () => {
		const otherAssociation = await AssociationFactory.create({
			userId: otherUserId(),
		});

		const { id: postId } = await ScrimPostFactory.create({
			users: [{ userId: otherUserId(), isOwner: 1 }],
		});

		const data = await postsFilteredByAssociation(otherAssociation.id);

		expect(data.posts.neutral.map((post) => post.id)).toEqual([postId]);
	});
});

describe("scrimFilters", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	test("leaves out a filter for an association the viewer is not in", async () => {
		const otherAssociation = await AssociationFactory.create({
			userId: otherUserId(),
		});

		const data = await readQuery(
			() =>
				queries.scrimFilters({
					...scrimsFiltersSearchParams.parse(new URLSearchParams()),
					associationId: otherAssociation.id,
				}),
			{ user: viewerId() },
		);

		expect(data.associationFilter).toBeNull();
	});

	test("throws a 404 for a filter the page can't have", async () => {
		const thrown = await readQuery(() =>
			queries.scrimFilters({
				...scrimsFiltersSearchParams.parse(new URLSearchParams()),
				weekdayTimes: { start: "x".repeat(1000), end: "22:00" },
			}),
		).catch((error: unknown) => error);

		expect((thrown as Response).status).toBe(404);
	});
});
