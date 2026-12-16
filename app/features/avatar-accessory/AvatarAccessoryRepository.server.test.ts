import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as ImageFactory from "~/db/seed/factories/ImageFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import * as ImageRepository from "~/features/img-upload/ImageRepository.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { withUserId } from "~/utils/Test";
import * as AvatarAccessoryRepository from "./AvatarAccessoryRepository.server";
import * as AvatarAccessory from "./core/AvatarAccessory";

const IN_SEASON = new Date("2026-12-10T12:00:00Z");
const OFF_SEASON = new Date("2026-06-10T12:00:00Z");
// expiry is checked against SQLite's own clock, which fake timers don't move
const FAR_FUTURE = new Date("2999-01-01T00:00:00Z");
const LONG_AGO = new Date("2000-01-01T00:00:00Z");

const PLACEMENT = AvatarAccessory.defaultPlacement("SANTA_HAT");

const users = UserFactory.pool();
const wearerId = () => users.id(1);
const otherId = () => users.id(2);

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(IN_SEASON);
	await users.create(2, { discordAvatar: "hash" });
});

afterEach(() => {
	vi.useRealTimers();
});

describe("userAvatar with an accessory", () => {
	test("shows the avatar with the accessory while in season", async () => {
		await putOnHat(wearerId(), "hat.webp");

		expect(await avatarOf(wearerId())).toBe("hat.webp");
		expect(await avatarOf(otherId())).toBe(`avatar-${otherId()}-hash.webp`);
	});

	test("shows the plain avatar outside the accessory seasons", async () => {
		await putOnHat(wearerId(), "hat.webp");
		expect(await avatarOf(wearerId())).toBe("hat.webp");

		vi.setSystemTime(OFF_SEASON);

		expect(await avatarOf(wearerId())).toBe(`avatar-${wearerId()}-hash.webp`);
	});

	test("shows the plain avatar once the accessory expired", async () => {
		await putOnHat(wearerId(), "hat.webp", LONG_AGO);

		expect(await avatarOf(wearerId())).toBe(`avatar-${wearerId()}-hash.webp`);
	});

	test("shows the new avatar once the avatar the accessory was drawn on is replaced", async () => {
		await putOnHat(wearerId(), "hat.webp");

		const image = await ImageFactory.create(
			{ submitterUserId: wearerId(), url: "custom.webp" },
			{ isValidated: true },
		);
		await UserFactory.updateProfile(wearerId(), {
			customAvatarImgId: image.id,
		});

		expect(await avatarOf(wearerId())).toBe("custom.webp");
		const own = await withUserId(wearerId(), () =>
			AvatarAccessoryRepository.findOwn(),
		);
		expect(own.wearing).toEqual({
			accessory: "SANTA_HAT",
			placement: PLACEMENT,
			fileName: "hat.webp",
			isShown: false,
		});
	});
});

describe("findOwn", () => {
	test("returns the plain avatar and the accessory worn", async () => {
		await putOnHat(wearerId(), "hat.webp");

		const own = await withUserId(wearerId(), () =>
			AvatarAccessoryRepository.findOwn(),
		);

		expect(own.avatar).toBe(`avatar-${wearerId()}-hash.webp`);
		expect(own.wearing).toEqual({
			accessory: "SANTA_HAT",
			placement: PLACEMENT,
			fileName: "hat.webp",
			isShown: true,
		});
	});

	test("returns no accessory for a user who never put one on", async () => {
		const own = await withUserId(otherId(), () =>
			AvatarAccessoryRepository.findOwn(),
		);

		expect(own.wearing).toBeNull();
	});
});

describe("upsertOwn", () => {
	test("replacing the accessory returns the old composite and deletes its image row", async () => {
		expect(await putOnHat(wearerId(), "first.webp")).toBeNull();
		const firstImgId = await accessoryImgId(wearerId());

		expect(await putOnHat(wearerId(), "second.webp")).toBe("first.webp");
		expect(await ImageRepository.findById(firstImgId)).toBeUndefined();
		expect(await avatarOf(wearerId())).toBe("second.webp");
	});
});

describe("deleteOwn", () => {
	test("takes the accessory off and returns its composite", async () => {
		await putOnHat(wearerId(), "hat.webp");

		const fileNames = await withUserId(wearerId(), () =>
			AvatarAccessoryRepository.deleteOwn(),
		);

		expect(fileNames).toEqual(["hat.webp"]);
		expect(await avatarOf(wearerId())).toBe(`avatar-${wearerId()}-hash.webp`);
	});
});

describe("deleteExpired", () => {
	test("deletes only the accessories whose season has ended", async () => {
		await putOnHat(wearerId(), "old-hat.webp", LONG_AGO);
		await putOnHat(otherId(), "new-hat.webp");

		const fileNames = await AvatarAccessoryRepository.deleteExpired();

		expect(fileNames).toEqual(["old-hat.webp"]);
		expect(await avatarOf(wearerId())).toBe(`avatar-${wearerId()}-hash.webp`);
		expect(await avatarOf(otherId())).toBe("new-hat.webp");
	});
});

async function putOnHat(
	userId: number,
	fileName: string,
	expiresAt = FAR_FUTURE,
) {
	const { syncedAvatarImgId } = await db
		.selectFrom("User")
		.select("User.syncedAvatarImgId")
		.where("User.id", "=", userId)
		.executeTakeFirstOrThrow();

	return withUserId(userId, () =>
		AvatarAccessoryRepository.upsertOwn({
			accessory: "SANTA_HAT",
			placement: PLACEMENT,
			fileName,
			baseImgId: syncedAvatarImgId,
			expiresAt: dateToDatabaseTimestamp(expiresAt),
		}),
	);
}

async function avatarOf(userId: number) {
	return (await UserRepository.findLeanById(userId))?.avatar;
}

async function accessoryImgId(userId: number) {
	const row = await db
		.selectFrom("UserAvatarAccessory")
		.select("UserAvatarAccessory.imgId")
		.where("UserAvatarAccessory.userId", "=", userId)
		.executeTakeFirstOrThrow();

	return row.imgId;
}
