import { beforeEach, describe, expect, test } from "vitest";
import * as BuildFactory from "~/db/seed/factories/BuildFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { readQuery } from "~/utils/Test";
import {
	userBuildsListSearchParams,
	userBuildsNewSearchParams,
} from "../user-page-search-params";
import * as queries from "./user-build-queries";

const SPLATTERSHOT: MainWeaponId = 40;

const NO_FILTERS = userBuildsListSearchParams.parse(new URLSearchParams());
const NEW_BUILD = userBuildsNewSearchParams.parse(new URLSearchParams());

const users = UserFactory.pool();
const authorId = () => users.id(1);
const viewerId = () => users.id(2);

describe("userBuilds", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	test("lists the private builds only to their author", async () => {
		await BuildFactory.create({ ownerId: authorId(), isPrivate: 0 });
		await BuildFactory.create({ ownerId: authorId(), isPrivate: 1 });

		const asAuthor = await readQuery(
			() => queries.userBuilds(String(authorId()), NO_FILTERS),
			{ user: authorId() },
		);
		const asViewer = await readQuery(
			() => queries.userBuilds(String(authorId()), NO_FILTERS),
			{ user: viewerId() },
		);

		expect(asAuthor.builds).toHaveLength(2);
		expect(asViewer.builds).toHaveLength(1);
	});

	test("throws a 404 to others for a user with no builds to show", async () => {
		await BuildFactory.create({ ownerId: authorId(), isPrivate: 1 });

		const thrown = await readQuery(
			() => queries.userBuilds(String(authorId()), NO_FILTERS),
			{ user: viewerId() },
		).catch((error: unknown) => error);

		expect((thrown as Response).status).toBe(404);
	});

	test("redirects a page past the last to the last", async () => {
		await BuildFactory.create({
			ownerId: authorId(),
			weaponSplIds: [SPLATTERSHOT],
		});

		const thrown = await readQuery(
			() =>
				queries.userBuilds(String(authorId()), {
					...NO_FILTERS,
					page: 5,
					weapon: SPLATTERSHOT,
				}),
			{ user: authorId() },
		).catch((error: unknown) => error);

		expect((thrown as Response).headers.get("Location")).toBe(
			`/u/${authorId()}/builds?weapon=${SPLATTERSHOT}`,
		);
	});

	test("throws a 404 for more ability filters than the page can have", async () => {
		await BuildFactory.create({ ownerId: authorId() });

		const thrown = await readQuery(() =>
			queries.userBuilds(String(authorId()), {
				...NO_FILTERS,
				abilities: (
					["ISM", "ISS", "QR", "RSU", "SSU", "SCU", "SS"] as const
				).map((ability) => ({ type: "HAS", ability })),
			}),
		).catch((error: unknown) => error);

		expect((thrown as Response).status).toBe(404);
	});
});

describe("buildForm", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	test("starts from the build the viewer edits", async () => {
		const build = await BuildFactory.create({
			ownerId: authorId(),
			title: "Edited",
		});

		const form = await readQuery(
			() => queries.buildForm({ ...NEW_BUILD, buildId: build.id }),
			{ user: authorId() },
		);

		expect(form.defaultValues?.buildToEditId).toBe(build.id);
		expect(form.defaultValues?.title).toBe("Edited");
	});

	test("starts a new build for another user's build", async () => {
		const build = await BuildFactory.create({ ownerId: viewerId() });

		const form = await readQuery(
			() => queries.buildForm({ ...NEW_BUILD, buildId: build.id }),
			{ user: authorId() },
		);

		expect(form.defaultValues?.buildToEditId).toBeUndefined();
		expect(form.defaultValues?.title).toBeUndefined();
	});
});
