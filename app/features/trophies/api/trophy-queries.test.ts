import { beforeEach, describe, expect, test } from "vitest";
import { DEV_TEST_ID } from "~/db/seed/constants";
import * as TournamentOrganizationFactory from "~/db/seed/factories/TournamentOrganizationFactory";
import * as TrophyFactory from "~/db/seed/factories/TrophyFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as XRankPlacementFactory from "~/db/seed/factories/XRankPlacementFactory";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import { readQuery, type TestUser } from "~/utils/Test";
import * as queries from "./trophy-queries";

const SPLATTERSHOT = 40;
const SPLAT_CHARGER = 2010;

const users = UserFactory.pool();
const managerId = () => users.id(1);
const otherManagerId = () => users.id(2);

describe("trophySubmissions and reviewedTrophySubmissions", () => {
	const submitterId = () => users.id(1);
	const otherSubmitterId = () => users.id(2);

	beforeEach(async () => {
		await UserFactory.createAdmin();
		await users.create(2);

		for (const submitterUserId of [submitterId(), otherSubmitterId()]) {
			const organizationId = (
				await TournamentOrganizationFactory.create({ ownerId: submitterUserId })
			).id;
			await TrophyFactory.createPending({
				name: `Awaiting ${submitterUserId}`,
				submitterUserId,
				organizationId,
			});
			await TrophyFactory.createPending(
				{
					name: `Declined ${submitterUserId}`,
					submitterUserId,
					organizationId,
				},
				{ declinedBy: { userId: ADMIN_ID, reason: "Too many polygons" } },
			);
		}
	});

	const load = async (user: TestUser) => ({
		awaiting: (await readQuery(() => queries.trophySubmissions(), { user }))
			.pendingTrophies,
		reviewed: await readQuery(() => queries.reviewedTrophySubmissions(), {
			user,
		}),
	});

	test("a submitter gets only their own, without who reviewed them", async () => {
		const { awaiting, reviewed } = await load(submitterId());

		expect(awaiting.map((trophy) => trophy.name)).toEqual([
			`Awaiting ${submitterId()}`,
		]);
		expect(reviewed).toEqual([
			expect.objectContaining({
				name: `Declined ${submitterId()}`,
				declineReason: "Too many polygons",
				declinedByUserId: null,
				declinedByUsername: null,
			}),
		]);
	});

	test("a reviewer gets everyone's, with who reviewed them", async () => {
		const { awaiting, reviewed } = await load("admin");

		expect(awaiting.map((trophy) => trophy.name).toSorted()).toEqual([
			`Awaiting ${submitterId()}`,
			`Awaiting ${otherSubmitterId()}`,
		]);
		expect(reviewed.map((trophy) => trophy.name).toSorted()).toEqual([
			`Declined ${submitterId()}`,
			`Declined ${otherSubmitterId()}`,
		]);
		expect(reviewed.map((trophy) => trophy.declinedByUserId)).toEqual([
			ADMIN_ID,
			ADMIN_ID,
		]);
	});
});

describe("manageableTrophies", () => {
	let managedTrophyId: number;
	let otherTrophyId: number;

	beforeEach(async () => {
		await UserFactory.createAdmin();
		await users.create(2);
		await UserFactory.createDev();

		managedTrophyId = (await TrophyFactory.create({ managerId: managerId() }))
			.id;
		otherTrophyId = (
			await TrophyFactory.create({ managerId: otherManagerId() })
		).id;
	});

	const trophyIds = async (
		user: TestUser,
		list: "editableTrophies" | "backfillTrophies",
	) =>
		(await readQuery(() => queries.manageableTrophies(), { user }))[list]
			.map((trophy) => trophy.id)
			.toSorted((a, b) => a - b);

	test("a manager can edit only the trophies they manage", async () => {
		expect(await trophyIds(managerId(), "editableTrophies")).toEqual([
			managedTrophyId,
		]);
	});

	test("a dev can edit every trophy", async () => {
		expect(await trophyIds(DEV_TEST_ID, "editableTrophies")).toEqual([
			managedTrophyId,
			otherTrophyId,
		]);
	});

	// the admin's override of per-object permissions only applies in production
	test("doesn't offer the admin trophies the server would refuse them", async () => {
		expect(await trophyIds("admin", "editableTrophies")).toEqual([]);
	});

	test.each([
		{ why: "an admin", user: "admin" as const },
		{ why: "a dev", user: DEV_TEST_ID },
	])("$why can backfill every trophy", async ({ user }) => {
		expect(await trophyIds(user, "backfillTrophies")).toEqual([
			managedTrophyId,
			otherTrophyId,
		]);
	});

	test("leaves the models out of both lists", async () => {
		const { editableTrophies, backfillTrophies } = await readQuery(
			() => queries.manageableTrophies(),
			{ user: DEV_TEST_ID },
		);

		for (const trophy of [...editableTrophies, ...backfillTrophies]) {
			expect(trophy).not.toHaveProperty("model");
		}
	});

	test("a manager can't backfill even their own trophy", async () => {
		expect(await trophyIds(managerId(), "backfillTrophies")).toEqual([]);
	});
});

describe("trophyPlacements", () => {
	let shootersTrophyId: number;

	beforeEach(async () => {
		await users.create(1);
		shootersTrophyId = (await TrophyFactory.createXpTrophies()).find(
			(trophy) => trophy.code === "xp-shooters-3000",
		)!.id;

		for (const [weaponSplId, power] of [
			[SPLATTERSHOT, 3050],
			[SPLAT_CHARGER, 3400],
			[SPLATTERSHOT, 3150],
		] as const) {
			await XRankPlacementFactory.create({
				playerUserId: users.id(1),
				weaponSplId,
				power,
			});
		}
	});

	const load = (trophyId: number) =>
		readQuery(() =>
			queries.trophyPlacements({ trophyId, userId: users.id(1) }),
		);

	test("lists the placements with the trophy's weapon category, highest first", async () => {
		const placements = await load(shootersTrophyId);

		expect(
			placements.map((placement) => [placement.weaponSplId, placement.power]),
		).toEqual([
			[SPLATTERSHOT, 3150],
			[SPLATTERSHOT, 3050],
		]);
	});

	test("is not found for a tournament trophy", async () => {
		const trophy = await TrophyFactory.create();

		await expect(load(trophy.id)).rejects.toMatchObject({ status: 404 });
	});
});
