import { beforeEach, describe, expect, test, vi } from "vitest";
import * as NotificationFactory from "~/db/seed/factories/NotificationFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { NotifyNoScreenReenableRoutine } from "./notifyNoScreenReenable";

const users = UserFactory.pool();

const oldSettingUserId = () => users.id(1);
const enabledUserId = () => users.id(2);

const { mockNotify } = vi.hoisted(() => ({
	mockNotify: vi.fn(),
}));

vi.mock("~/features/notifications/core/notify.server", () => ({
	notify: mockNotify,
}));

describe("NotifyNoScreenReenableRoutine", () => {
	beforeEach(async () => {
		await users.create(3);
		await UserFactory.grant(oldSettingUserId(), { noScreen: "OLD" });
		await UserFactory.grant(enabledUserId(), { noScreen: "ENABLED" });
		mockNotify.mockClear();
	});

	test("notifies those who avoid Splattercolor Screen only by the old setting", async () => {
		await NotifyNoScreenReenableRoutine.run();

		expect(mockNotify).toHaveBeenCalledWith({
			userIds: [oldSettingUserId()],
			notification: { type: "NO_SCREEN_REENABLE" },
		});
	});

	test("does not notify again while the earlier notification is still around", async () => {
		await NotificationFactory.create({
			notification: { type: "NO_SCREEN_REENABLE" },
			users: [{ userId: oldSettingUserId() }],
		});

		await NotifyNoScreenReenableRoutine.run();

		expect(mockNotify).not.toHaveBeenCalled();
	});
});
