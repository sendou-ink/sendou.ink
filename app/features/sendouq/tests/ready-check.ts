import * as SQGroupFactory from "~/db/seed/factories/SQGroupFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as ReadyCheck from "../core/ready-check.server";
import { refreshSendouQInstance, SendouQ } from "../core/SendouQ.server";
import { FULL_GROUP_SIZE } from "../q-constants";

/** Two full groups in a ready check the admin's group started, the admin counting as ready. */
export async function setupReadyCheck() {
	const admin = await UserFactory.createAdmin();
	const ownMembers = await UserFactory.createMany(FULL_GROUP_SIZE - 1);
	const theirMembers = await UserFactory.createMany(FULL_GROUP_SIZE);

	const theirGroup = await SQGroupFactory.create({
		memberUserIds: theirMembers.map((member) => member.id),
	});
	const ownGroup = await SQGroupFactory.create(
		{ memberUserIds: [admin.id, ...ownMembers.map((member) => member.id)] },
		{ likedByGroupIds: [theirGroup.id] },
	);

	await refreshSendouQInstance();

	await ReadyCheck.start({
		ownGroup: SendouQ.findUncensoredGroupById(ownGroup.id)!,
		theirGroup: SendouQ.findUncensoredGroupById(theirGroup.id)!,
		actorUserId: admin.id,
	});

	return { admin, ownGroup, ownMembers, theirGroup, theirMembers };
}
