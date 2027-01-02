import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import {
	assertResponseErrored,
	callMutation,
	callMutationAnswer,
	withNoUser,
	withUserId,
} from "~/utils/Test";
import * as AvatarAccessoryRepository from "../AvatarAccessoryRepository.server";
import * as AvatarAccessory from "../core/AvatarAccessory";
import * as mutations from "./avatar-accessory-mutations";

vi.mock("../core/accessory-image.server", () => ({
	storeAvatarWithAccessory: async () => "avatar-with-hat.webp",
	deleteAvatarsWithAccessory: async () => {},
}));

const IN_SEASON = Temporal.Instant.from("2026-12-10T12:00:00Z");
// the expiry of a worn accessory is compared with the real clock, which SQLite reads
const IN_FUTURE_SEASON = Temporal.Instant.from("2099-12-10T12:00:00Z");
const OFF_SEASON = Temporal.Instant.from("2026-06-10T12:00:00Z");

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

const cardAvatar = async () => {
	const { userCards } = await withNoUser(() =>
		UserCardRepository.findAllByUserIdsCached({ userIds: [wearerId()] }),
	);

	return userCards[wearerId()]?.avatar;
};

beforeEach(() => {
	UserCardRepository.clearUserCardCache();
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(IN_SEASON.epochMilliseconds);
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

	test("shows on the user's card right away, and is gone from it once taken off", async () => {
		vi.setSystemTime(IN_FUTURE_SEASON.epochMilliseconds);
		await createWearer();
		const before = await cardAvatar();

		await putOnHat();
		const worn = await cardAvatar();
		await callMutation(() => mutations.takeOffAvatarAccessory(), {
			user: wearerId(),
		});

		expect(before).not.toContain("avatar-with-hat.webp");
		expect(worn).toContain("avatar-with-hat.webp");
		expect(await cardAvatar()).toBe(before);
	});

	test("rejects an accessory out of season", async () => {
		await createWearer();
		vi.setSystemTime(OFF_SEASON.epochMilliseconds);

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
