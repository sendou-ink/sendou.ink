import { beforeEach, describe, expect, test } from "vitest";
import * as ArtFactory from "~/db/seed/factories/ArtFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { readQuery } from "~/utils/Test";
import { ART_PER_PAGE } from "../art-constants";
import { artSearchParams } from "../art-search-params";
import * as queries from "./art-queries";

const users = UserFactory.pool();

const artListing = (
	values: Partial<Parameters<typeof queries.artListing>[0]> = {},
) =>
	readQuery(() =>
		queries.artListing({
			...artSearchParams.parse(new URLSearchParams()),
			...values,
		}),
	);

describe("artListing", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	test("sends one page of the latest uploads with the page count", async () => {
		await createArts(users.id(1), ART_PER_PAGE + 2);

		const firstPage = await artListing();
		const secondPage = await artListing({ page: 2 });

		expect(firstPage.arts).toHaveLength(ART_PER_PAGE);
		expect(firstPage.pagesCount).toBe(2);
		expect(secondPage.arts).toHaveLength(2);
		expect(secondPage.currentPage).toBe(2);
		expect(
			new Set([...firstPage.arts, ...secondPage.arts].map((art) => art.id))
				.size,
		).toBe(ART_PER_PAGE + 2);
	});

	test("redirects a page past the last to the last one", async () => {
		await createArts(users.id(1), 1);

		await expect(artListing({ page: 3 })).rejects.toMatchObject({
			status: 302,
		});
	});

	test("the showcase tab sends one art per artist", async () => {
		await createArts(users.id(1), 3);
		await createArts(users.id(2), 2);

		const data = await artListing({ tab: "showcase" });

		expect(data.arts.map((art) => art.author?.id)).toHaveLength(2);
		expect(new Set(data.arts.map((art) => art.author?.id))).toEqual(
			new Set([users.id(1), users.id(2)]),
		);
	});

	test("the commissions filter counts pages from the artists taking commissions only", async () => {
		await UserFactory.updateProfile(users.id(1), { commissionsOpen: 1 });
		await createArts(users.id(1), 2);
		await createArts(users.id(2), ART_PER_PAGE);

		const data = await artListing({ open: true });

		expect(data.arts).toHaveLength(2);
		expect(data.arts.every((art) => art.author?.id === users.id(1))).toBe(true);
		expect(data.pagesCount).toBe(1);
	});

	test.each([
		{
			why: "a tag narrows the showcase to the art having it",
			tag: "cat",
			count: 1,
		},
		{ why: "an unknown tag shows no art", tag: "unknown", count: 0 },
	])("$why", async ({ tag, count }) => {
		await ArtFactory.create({ authorId: users.id(1), tags: [{ name: "cat" }] });
		await ArtFactory.create({ authorId: users.id(2), tags: [{ name: "dog" }] });

		const data = await artListing({ tab: "showcase", tag });

		expect(data.arts).toHaveLength(count);
	});
});

async function createArts(authorId: number, count: number) {
	for (let i = 0; i < count; i++) {
		await ArtFactory.create({ authorId });
	}
}
