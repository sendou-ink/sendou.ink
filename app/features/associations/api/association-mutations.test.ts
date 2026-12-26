import { beforeEach, describe, expect, test } from "vitest";
import * as AssociationFactory from "~/db/seed/factories/AssociationFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { SUPPORTER_MIN_PATRON_TIER } from "~/modules/permissions/utils";
import { SHORT_NANOID_LENGTH } from "~/utils/id";
import {
	assertResponseErrored,
	callMutation,
	callMutationAnswer,
	readQuery,
} from "~/utils/Test";
import * as AssociationRepository from "../AssociationRepository.server";
import { ASSOCIATION } from "../associations-constants";
import * as mutations from "./association-mutations";
import * as queries from "./association-queries";

const users = UserFactory.pool();
const adminId = () => users.id(1);
const memberId = () => users.id(2);
const otherMemberId = () => users.id(3);

describe("association mutations", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	test("starred member can share the invite link", async () => {
		const association = await AssociationFactory.create(
			{ userId: adminId() },
			{ memberUserIds: [memberId()] },
		);

		const before = await ownAssociations(memberId());
		expect(before[0]!.inviteCode).toBeUndefined();

		await callMutation(
			() =>
				mutations.setIsManager({
					associationId: association.id,
					userId: memberId(),
					isManager: true,
				}),
			{ user: adminId() },
		);

		const after = await ownAssociations(memberId());
		expect(after[0]!.inviteCode).toBeTruthy();
	});

	test("unstarring takes the invite link away again", async () => {
		const association = await AssociationFactory.create(
			{ userId: adminId() },
			{ managerUserIds: [memberId()] },
		);

		await callMutation(
			() =>
				mutations.setIsManager({
					associationId: association.id,
					userId: memberId(),
					isManager: false,
				}),
			{ user: adminId() },
		);

		const associations = await ownAssociations(memberId());
		expect(associations[0]!.inviteCode).toBeUndefined();
	});

	test("joining again refreshes the associations along with the error", async () => {
		const association = await AssociationFactory.create(
			{ userId: adminId() },
			{ memberUserIds: [memberId()] },
		);
		const { inviteCode } = (await ownAssociations(adminId())).find(
			({ id }) => id === association.id,
		)!;

		const answer = await callMutationAnswer(
			() => mutations.joinAssociation(inviteCode!),
			{ user: memberId() },
		);

		assertResponseErrored(answer, "already a member");
		expect(
			(answer as unknown as Response).headers.get("X-Revalidate"),
		).toContain(queries.associationInvite.key);
	});

	test("starred member can reset the invite link", async () => {
		const association = await AssociationFactory.create(
			{ userId: adminId() },
			{ managerUserIds: [memberId()] },
		);

		const before = await ownAssociations(memberId());

		await callMutationAnswer(
			() => mutations.refreshInviteCode(association.id),
			{ user: memberId() },
		);

		const after = await ownAssociations(memberId());
		expect(after[0]!.inviteCode).toBeTruthy();
		expect(after[0]!.inviteCode).not.toBe(before[0]!.inviteCode);
	});

	test("unstarred member can't reset the invite link", async () => {
		const association = await AssociationFactory.create(
			{ userId: adminId() },
			{ memberUserIds: [memberId()] },
		);

		await expect(
			callMutation(() => mutations.refreshInviteCode(association.id), {
				user: memberId(),
			}),
		).rejects.toMatchObject({ status: 403 });
	});

	test("starred member can remove an unstarred member", async () => {
		const association = await AssociationFactory.create(
			{ userId: adminId() },
			{ managerUserIds: [memberId()], memberUserIds: [otherMemberId()] },
		);

		await callMutation(
			() =>
				mutations.removeMember({
					associationId: association.id,
					userId: otherMemberId(),
				}),
			{ user: memberId() },
		);

		const associations = await ownAssociations(memberId());
		expect(associations[0]!.members.map((member) => member.id)).not.toContain(
			otherMemberId(),
		);
	});

	test("starred member can't remove another starred member", async () => {
		const association = await AssociationFactory.create(
			{ userId: adminId() },
			{ managerUserIds: [memberId(), otherMemberId()] },
		);

		await expect(
			callMutation(
				() =>
					mutations.removeMember({
						associationId: association.id,
						userId: otherMemberId(),
					}),
				{ user: memberId() },
			),
		).rejects.toMatchObject({ status: 403 });
	});

	test("starred member can't remove the admin", async () => {
		const association = await AssociationFactory.create(
			{ userId: adminId() },
			{ managerUserIds: [memberId()] },
		);

		await expect(
			callMutation(
				() =>
					mutations.removeMember({
						associationId: association.id,
						userId: adminId(),
					}),
				{ user: memberId() },
			),
		).rejects.toMatchObject({ status: 403 });
	});

	test("admin can't remove themselves", async () => {
		const association = await AssociationFactory.create(
			{ userId: adminId() },
			{ memberUserIds: [memberId()] },
		);

		await expect(
			callMutation(
				() =>
					mutations.removeMember({
						associationId: association.id,
						userId: adminId(),
					}),
				{ user: adminId() },
			),
		).rejects.toMatchObject({ status: 403 });
	});

	test("member can't star another member", async () => {
		const association = await AssociationFactory.create(
			{ userId: adminId() },
			{ memberUserIds: [memberId(), otherMemberId()] },
		);

		await expect(
			callMutation(
				() =>
					mutations.setIsManager({
						associationId: association.id,
						userId: otherMemberId(),
						isManager: true,
					}),
				{ user: memberId() },
			),
		).rejects.toMatchObject({ status: 403 });
	});

	test("admin can't leave without a starred member", async () => {
		const association = await AssociationFactory.create(
			{ userId: adminId() },
			{ memberUserIds: [memberId()] },
		);

		const response = await callMutationAnswer(
			() => mutations.leaveAssociation(association.id),
			{ user: adminId() },
		);

		assertResponseErrored(response, "starred member to take over");
	});

	test("oldest starred member becomes the admin when the admin leaves", async () => {
		const association = await AssociationFactory.create(
			{ userId: adminId() },
			{ managerUserIds: [otherMemberId(), memberId()] },
		);

		await callMutationAnswer(() => mutations.leaveAssociation(association.id), {
			user: adminId(),
		});

		const associations = await ownAssociations(memberId());
		expect(associations[0]!.permissions.MANAGE).toEqual([memberId()]);
		expect(associations[0]!.members.map((member) => member.id)).not.toContain(
			adminId(),
		);
	});

	test("can't join past the association count limit", async () => {
		for (let i = 0; i < ASSOCIATION.MAX_COUNT_REGULAR_USER; i++) {
			await AssociationFactory.create({ userId: memberId() });
		}

		const response = await joinNewAssociation();

		assertResponseErrored(response, "maximum number of associations");
		const associations = await ownAssociations(memberId());
		expect(associations).toHaveLength(ASSOCIATION.MAX_COUNT_REGULAR_USER);
	});

	test("supporter can join past the regular user limit up to the supporter limit", async () => {
		await UserFactory.grant(memberId(), {
			patronTier: SUPPORTER_MIN_PATRON_TIER,
		});
		for (let i = 0; i < ASSOCIATION.MAX_COUNT_REGULAR_USER; i++) {
			await AssociationFactory.create({ userId: memberId() });
		}

		for (
			let i = ASSOCIATION.MAX_COUNT_REGULAR_USER;
			i < ASSOCIATION.MAX_COUNT_SUPPORTER;
			i++
		) {
			await joinNewAssociation();
		}
		const response = await joinNewAssociation();

		assertResponseErrored(response, "maximum number of associations");
		const associations = await ownAssociations(memberId());
		expect(associations).toHaveLength(ASSOCIATION.MAX_COUNT_SUPPORTER);
	});
});

describe("associationInvite", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	const inviteOf = (inviteCode: string | null, userId: number) =>
		readQuery(() => queries.associationInvite(inviteCode), { user: userId });

	test("offers the association to join, except to its members", async () => {
		const association = await AssociationFactory.create({
			userId: adminId(),
			name: "Inkopolis Crew",
		});
		const inviteCode = await AssociationRepository.findInviteCodeById(
			association.id,
		);

		expect(await inviteOf(inviteCode, memberId())).toEqual({
			isInvalid: false,
			toJoin: { name: "Inkopolis Crew", inviteCode },
		});
		expect(await inviteOf(inviteCode, adminId())).toEqual({
			isInvalid: false,
			toJoin: null,
		});
	});

	test("tells an invite code of no association as invalid", async () => {
		expect(await inviteOf("a".repeat(SHORT_NANOID_LENGTH), memberId())).toEqual(
			{ isInvalid: true, toJoin: null },
		);
	});

	test("has nothing to join without an invite code", async () => {
		expect(await inviteOf(null, memberId())).toEqual({
			isInvalid: false,
			toJoin: null,
		});
	});
});

const ownAssociations = (userId: number) =>
	readQuery(() => queries.ownAssociations(), { user: userId });

async function joinNewAssociation() {
	const owner = await UserFactory.create();
	const association = await AssociationFactory.create({ userId: owner.id });
	const inviteCode = await AssociationRepository.findInviteCodeById(
		association.id,
	);

	return callMutationAnswer(() => mutations.joinAssociation(inviteCode), {
		user: memberId(),
	});
}
