import { beforeEach, describe, expect, test } from "vitest";
import * as BadgeFactory from "~/db/seed/factories/BadgeFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { invariant } from "~/utils/invariant";
import { callMutationAnswer } from "~/utils/Test";
import * as BadgeRepository from "../BadgeRepository.server";
import * as BadgeOwners from "../core/BadgeOwners";
import * as mutations from "./badge-mutations";

const users = UserFactory.pool();
const managerId = () => users.id(1);
const ownerId = () => users.id(2);
const outsiderId = () => users.id(3);

describe("badge mutations", () => {
	let badgeId: number;

	const editOwners = (actorId: number, ownerIds: number[]) =>
		callMutationAnswer<unknown>(
			() => mutations.replaceOwners({ badgeId, ownerIds }),
			{
				user: actorId,
			},
		);

	const editManagers = (actor: "admin" | number, managerIds: number[]) =>
		callMutationAnswer<unknown>(
			() => mutations.replaceManagers({ badgeId, managerIds }),
			{
				user: actor,
			},
		);

	const badgeNow = async () => {
		const badge = await BadgeRepository.findById(badgeId);
		invariant(badge, "The badge is gone");

		return {
			ownerIds: BadgeOwners.toOwnerIds(badge.owners),
			managerIds: badge.managers.map((manager) => manager.id),
		};
	};

	beforeEach(async () => {
		await UserFactory.createAdmin();
		await users.create(3);

		const badge = await BadgeFactory.create(null, {
			managerIds: [managerId()],
			ownerIds: [ownerId()],
		});
		badgeId = badge.id;
	});

	test("a manager of the badge replaces its owners", async () => {
		const response = await editOwners(managerId(), [
			outsiderId(),
			outsiderId(),
		]);

		expect(response).toMatchObject({ status: 302 });
		expect((await badgeNow()).ownerIds).toEqual([outsiderId(), outsiderId()]);
	});

	test.each([
		{ why: "a user with nothing to do with the badge", actor: outsiderId },
		{ why: "an owner of the badge", actor: ownerId },
	])("rejects $why editing the owners", async ({ actor }) => {
		expect(await editOwners(actor(), [actor()])).toMatchObject({ status: 403 });

		expect((await badgeNow()).ownerIds).toEqual([ownerId()]);
	});

	test("staff replace the badge's managers", async () => {
		const response = await editManagers("admin", [outsiderId()]);

		expect(response).toMatchObject({ status: 302 });
		expect((await badgeNow()).managerIds).toEqual([outsiderId()]);
	});

	test.each([
		{ why: "a manager of the badge", actor: managerId },
		{ why: "a user with nothing to do with the badge", actor: outsiderId },
	])("rejects $why editing the managers", async ({ actor }) => {
		expect(await editManagers(actor(), [actor()])).toMatchObject({
			status: 403,
		});

		expect((await badgeNow()).managerIds).toEqual([managerId()]);
	});
});
