import { afterEach, describe, expect, test } from "vitest";
import * as PrivateUserNoteFactory from "~/db/seed/factories/PrivateUserNoteFactory";
import * as SQGroupFactory from "~/db/seed/factories/SQGroupFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as Seasons from "~/features/mmr/core/Seasons";
import * as SQGroupRepository from "~/features/sendouq/SQGroupRepository.server";
import { invariant } from "~/utils/invariant";
import { readQuery } from "~/utils/Test";
import { SENDOUQ_LOOKING_PAGE } from "~/utils/urls";
import * as ReadyCheck from "../core/ready-check.server";
import { refreshSendouQInstance, SendouQ } from "../core/SendouQ.server";
import { FULL_GROUP_SIZE } from "../q-constants";
import { qLookingSearchParams } from "../q-search-params";
import { setupReadyCheck } from "../tests/ready-check";
import { pinClockInsideSeason } from "../tests/season-clock";
import * as queries from "./q-queries";

describe("sqFrontPage", () => {
	pinClockInsideSeason();

	test("marks an invite code matching no group as not found", async () => {
		await UserFactory.createAdmin();

		const data = await readQuery(() => queries.sqFrontPage("BOGUSCODE"), {
			user: "admin",
		});

		expect(data.groupInvitedTo).toBeNull();
	});

	test("sends a member of a looking group following another group's invite to the looking page with the joining notice", async () => {
		const admin = await UserFactory.createAdmin();
		const [other] = await UserFactory.createMany(1);
		await SQGroupFactory.create({ memberUserIds: [admin.id] });
		await SQGroupFactory.create({ memberUserIds: [other.id] });
		await refreshSendouQInstance();
		const otherInviteCode = SendouQ.findOwnGroup(other.id)!.inviteCode;

		const redirect = await readQuery(
			() => queries.sqFrontPage(otherInviteCode),
			{ user: "admin" },
		).then(
			() => null,
			(error: Response) => error,
		);

		expect(redirect?.headers.get("Location")).toBe(
			qLookingSearchParams.href(SENDOUQ_LOOKING_PAGE, { joining: true }),
		);
	});
});

describe("sqReadyCheck", () => {
	pinClockInsideSeason();

	afterEach(() => {
		Seasons.DANGEROUS_setSeasonEndedOverride(false);
	});

	test("doesn't reveal who the opponents are", async () => {
		const { theirGroup, theirMembers } = await setupReadyCheck();

		// one of them readies up, so that their id would have something to ride along with
		const readyCheck = await SQGroupRepository.findReadyCheckByGroupId(
			theirGroup.id,
		);
		invariant(readyCheck);
		await ReadyCheck.confirm({ readyCheck, userId: theirMembers[0].id });

		const data = await readQuery(() => queries.sqReadyCheck(), {
			user: "admin",
		});

		// all they are is a count of anonymous members
		expect(data.theirGroup).toEqual({
			memberCount: FULL_GROUP_SIZE,
			readyCount: 1,
		});
		// so that a field carrying more about them can't be added unnoticed
		expect(Object.keys(data).sort((a, b) => a.localeCompare(b))).toEqual([
			"expiresAt",
			"group",
			"readyUserIds",
			"theirGroup",
		]);

		const shownUserIds = [
			...data.group.members.map((member) => member.id),
			...data.readyUserIds,
		];
		for (const member of theirMembers) {
			expect(shownUserIds).not.toContain(member.id);
		}
	});

	test("shows which of the own group's members are ready", async () => {
		const { admin } = await setupReadyCheck();

		const data = await readQuery(() => queries.sqReadyCheck(), {
			user: "admin",
		});

		// starting the ready check counted as being ready
		expect(data.readyUserIds).toEqual([admin.id]);
	});

	test("the season ending mid check ends it with nobody marked as having missed it", async () => {
		const { ownGroup, theirGroup } = await setupReadyCheck();

		Seasons.DANGEROUS_setSeasonEndedOverride(true);

		// out of the queue and off to the front page
		await expect(
			readQuery(() => queries.sqReadyCheck(), { user: "admin" }),
		).rejects.toMatchObject({ status: 302 });

		expect(
			await SQGroupRepository.findReadyCheckByGroupId(ownGroup.id),
		).toBeUndefined();
		for (const group of [ownGroup, theirGroup]) {
			expect(
				await SQGroupRepository.findAllMissedReadyCheckUserIdsByGroupId(
					group.id,
				),
			).toEqual([]);
		}
	});
});

describe("sqLookingGroups", () => {
	pinClockInsideSeason();

	test("sorts the groups by the viewer's private notes on their members", async () => {
		const admin = await UserFactory.createAdmin();
		const others = await UserFactory.createMany(3);
		for (const { id } of [admin, ...others]) {
			await SQGroupFactory.create({ memberUserIds: [id] });
		}
		await refreshSendouQInstance();
		const shownUserIds = async () => {
			const { groups } = await readQuery(() => queries.sqLookingGroups(false), {
				user: "admin",
			});

			return groups.map((group) => group.members![0].id);
		};
		const [first, second, third] = await shownUserIds();

		await PrivateUserNoteFactory.create({
			authorId: admin.id,
			targetId: first,
			sentiment: "NEGATIVE",
		});
		await PrivateUserNoteFactory.create({
			authorId: admin.id,
			targetId: third,
			sentiment: "POSITIVE",
		});

		expect(await shownUserIds()).toEqual([third, second, first]);
	});
});
