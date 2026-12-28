import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import {
	assertResponseErrored,
	callMutation,
	callMutationAnswer,
	withUserId,
} from "~/utils/Test";
import * as AvatarAccessoryRepository from "../AvatarAccessoryRepository.server";
import * as AvatarAccessory from "../core/AvatarAccessory";
import * as mutations from "./avatar-accessory-mutations";

vi.mock("../core/accessory-image.server", () => ({
	storeAvatarWithAccessory: async () => "avatar-with-hat.webp",
	deleteAvatarsWithAccessory: async () => {},
}));

const IN_SEASON = new Date("2026-12-10T12:00:00Z");
const OFF_SEASON = new Date("2026-06-10T12:00:00Z");

const users = UserFactory.pool();
const wearerId = () => users.id(1);

const putOnHat = () =>
	callMutationAnswer(
		() =>
			mutations.wearAvatarAccessory({
				accessory: "SANTA_HAT",
				placement: AvatarAccessory.defaultPlacement("SANTA_HAT"),
			}),
		{ user: wearerId() },
	);

const ownAccessory = () =>
	withUserId(wearerId(), () => AvatarAccessoryRepository.findOwn());

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(IN_SEASON);
});

afterEach(() => {
	vi.useRealTimers();
});

describe("wearAvatarAccessory", () => {
	test("puts the accessory on the viewer's avatar", async () => {
		await createWearer();

		await putOnHat();

		expect((await ownAccessory()).wearing).toMatchObject({
			accessory: "SANTA_HAT",
			fileName: "avatar-with-hat.webp",
		});
	});

	test("rejects an accessory out of season", async () => {
		await createWearer();
		vi.setSystemTime(OFF_SEASON);

		assertResponseErrored(await putOnHat(), "not available right now");
		expect((await ownAccessory()).wearing).toBeNull();
	});

	test("rejects a viewer without an avatar", async () => {
		await users.create(1);

		assertResponseErrored(await putOnHat(), "You need an avatar");
		expect((await ownAccessory()).wearing).toBeNull();
	});
});

describe("takeOffAvatarAccessory", () => {
	test("takes the accessory off", async () => {
		await createWearer();
		await putOnHat();

		await callMutation(() => mutations.takeOffAvatarAccessory(), {
			user: wearerId(),
		});

		expect((await ownAccessory()).wearing).toBeNull();
	});
});

async function createWearer() {
	await users.create(1, { discordAvatar: "hash" });
}
