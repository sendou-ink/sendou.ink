import type * as v from "valibot";
import { beforeEach, describe, expect, test } from "vitest";
import * as BuildFactory from "~/db/seed/factories/BuildFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as BuildRepository from "~/features/builds/BuildRepository.server";
import { BUILD } from "~/features/builds/builds-constants";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import {
	assertResponseErrored,
	callMutation,
	callMutationAnswer,
} from "~/utils/Test";
import * as UserRepository from "../UserRepository.server";
import type { newBuildBaseSchema } from "../user-page-schemas";
import * as mutations from "./user-build-mutations";
import * as queries from "./user-build-queries";

const users = UserFactory.pool();
const authorId = () => users.id(1);
const otherUserId = () => users.id(2);

const buildFields: v.InferOutput<typeof newBuildBaseSchema> = {
	weapons: [{ id: 0 as MainWeaponId, isFavorite: false }],
	head: null,
	clothes: null,
	shoes: null,
	abilities: [
		["ISM", "ISM", "ISM", "ISM"],
		["ISM", "ISM", "ISM", "ISM"],
		["ISM", "ISM", "ISM", "ISM"],
	],
	title: "My build",
	description: null,
	modes: [],
	isPrivate: false,
};

describe("saveBuild", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	test("saves a build and goes to the author's builds", async () => {
		const response = await callMutation(
			() => mutations.saveBuild(buildFields),
			{ user: authorId() },
		);

		expect((response as unknown as Response).status).toBe(302);
		expect(await buildCount(authorId())).toBe(1);
	});

	test("returns an error instead of saving a build past the limit", async () => {
		await BuildFactory.createMany(BUILD.MAX_COUNT, { ownerId: authorId() });

		const response = await callMutation(
			() => mutations.saveBuild(buildFields),
			{ user: authorId() },
		);

		expect(response).toEqual({
			fieldErrors: { title: "builds:reachBuildMaxCount" },
		});
		expect(await buildCount(authorId())).toBe(BUILD.MAX_COUNT);
	});

	test("returns field errors for invalid values", async () => {
		const response = await callMutation(
			() => mutations.saveBuild({ ...buildFields, weapons: [] }),
			{ user: authorId() },
		);

		expect(response).toEqual({
			fieldErrors: { weapons: expect.any(String) },
		});
		expect(await buildCount(authorId())).toBe(0);
	});

	test("refuses to edit another user's build", async () => {
		const build = await BuildFactory.create({ ownerId: otherUserId() });

		const response = await callMutation(
			() =>
				mutations.saveBuild({
					...buildFields,
					buildToEditId: build.id,
					title: "Taken over",
				}),
			{ user: authorId() },
		);

		expect(response).toEqual({
			fieldErrors: { buildToEditId: "Not a build you own" },
		});
	});
});

describe("deleteBuild", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	test("deletes the viewer's build", async () => {
		const build = await BuildFactory.create({ ownerId: authorId() });

		await callMutation(() => mutations.deleteBuild(build.id), {
			user: authorId(),
		});

		expect(await buildCount(authorId())).toBe(0);
	});

	test("refuses to delete another user's build", async () => {
		const build = await BuildFactory.create({ ownerId: otherUserId() });

		const thrown = await callMutation(() => mutations.deleteBuild(build.id), {
			user: authorId(),
		}).catch((error: unknown) => error);

		assertResponseErrored(thrown);
		expect(await buildCount(otherUserId())).toBe(1);
	});

	test("refreshes the builds when the build is already gone", async () => {
		const answer = await callMutationAnswer(() => mutations.deleteBuild(1), {
			user: authorId(),
		});

		assertResponseErrored(answer, "Build to delete not found");
		expect((answer as Response).headers.get("X-Revalidate")).toContain(
			queries.userBuilds.key,
		);
	});
});

describe("updateBuildSorting", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test("saves the order without duplicates", async () => {
		await callMutation(
			() =>
				mutations.updateBuildSorting(["MODE", "ALPHABETICAL_TITLE", "MODE"]),
			{ user: authorId() },
		);

		const { buildSorting } = (await UserRepository.findBuildFieldsByUserId(
			authorId(),
		))!;
		expect(buildSorting).toEqual(["MODE", "ALPHABETICAL_TITLE"]);
	});

	test("an empty order resets to the default", async () => {
		await callMutation(() => mutations.updateBuildSorting(["MODE"]), {
			user: authorId(),
		});
		await callMutation(() => mutations.updateBuildSorting([]), {
			user: authorId(),
		});

		const { buildSorting } = (await UserRepository.findBuildFieldsByUserId(
			authorId(),
		))!;
		expect(buildSorting).toBeNull();
	});
});

async function buildCount(userId: number) {
	const { total } = await BuildRepository.countsByUserId(userId, {
		showPrivate: true,
	});

	return total;
}
