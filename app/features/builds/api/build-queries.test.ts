import { beforeEach, describe, expect, test } from "vitest";
import * as BuildFactory from "~/db/seed/factories/BuildFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { readQuery } from "~/utils/Test";
import { buildsSearchParams } from "../builds-search-params";
import * as queries from "./build-queries";

const SPLATTERSHOT: MainWeaponId = 40;

const NO_FILTERS = buildsSearchParams.parse(new URLSearchParams());

const users = UserFactory.pool();

describe("weaponBuilds", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test("lists the weapon's builds", async () => {
		await BuildFactory.create({
			ownerId: users.id(1),
			weaponSplIds: [SPLATTERSHOT],
		});

		const data = await readQuery(() =>
			queries.weaponBuilds("splattershot", NO_FILTERS),
		);

		expect(data.builds).toHaveLength(1);
		expect(data.weaponId).toBe(SPLATTERSHOT);
	});

	test("redirects a page past the last to the last", async () => {
		const thrown = await readQuery(() =>
			queries.weaponBuilds("splattershot", {
				...NO_FILTERS,
				page: 5,
				mode: "SZ",
			}),
		).catch((error: unknown) => error);

		expect(thrown).toBeInstanceOf(Response);
		expect((thrown as Response).headers.get("Location")).toBe(
			"/builds/splattershot?mode=SZ",
		);
	});

	test("throws a 404 for more ability filters than the page can have", async () => {
		const thrown = await readQuery(() =>
			queries.weaponBuilds("splattershot", {
				...NO_FILTERS,
				abilities: (
					["ISM", "ISS", "QR", "RSU", "SSU", "SCU", "SS"] as const
				).map((ability) => ({ type: "HAS", ability })),
			}),
		).catch((error: unknown) => error);

		expect((thrown as Response).status).toBe(404);
	});

	test.each([
		{ why: "an unknown slug", slug: "not-a-weapon" },
		{ why: "an alt skin", slug: "hero-shot-replica" },
	])("throws a 404 for $why", async ({ slug }) => {
		const thrown = await readQuery(() =>
			queries.weaponBuilds(slug, NO_FILTERS),
		).catch((error: unknown) => error);

		expect((thrown as Response).status).toBe(404);
	});
});
