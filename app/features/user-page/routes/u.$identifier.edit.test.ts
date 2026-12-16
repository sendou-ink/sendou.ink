import { beforeEach, describe, expect, test } from "vitest";
import * as ImageFactory from "~/db/seed/factories/ImageFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import type { ImageFieldValue } from "~/form/image-field";
import { wrappedAction } from "~/utils/Test";
import { action as editUserProfileAction } from "../actions/u.$identifier.edit.server";
import type { userEditProfileBaseSchema } from "../user-page-schemas";

const action = wrappedAction<typeof userEditProfileBaseSchema>({
	action: editUserProfileAction,
	isJsonSubmission: true,
});

const TINY_PNG_DATA_URL =
	"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";

const DEFAULT_FIELDS = {
	bio: null,
	commissionsOpen: false,
	commissionText: null,
	country: "FI",
	customAvatar: null,
	customName: null,
	customUrl: null,
	inGameName: null,
	sensitivity: [null, null] as [null, null],
	pronouns: [null, null] as [null, null],
	newProfileEnabled: false,
};

describe("user page editing", () => {
	let userId: number;

	beforeEach(async () => {
		userId = (await UserFactory.createRegular()).id;
	});

	test("saves profile with default fields", async () => {
		const response = await action(
			{
				...DEFAULT_FIELDS,
			},
			{ user: "regular", params: { identifier: String(userId) } },
		);

		expect(response.status).toBe(302);
	});

	describe("custom avatar of a non-supporter", () => {
		let avatarImgId: number;

		beforeEach(async () => {
			avatarImgId = (await ImageFactory.create({ submitterUserId: userId })).id;
			await UserFactory.updateProfile(userId, {
				customAvatarImgId: avatarImgId,
			});
		});

		const saveWithAvatar = (customAvatar: ImageFieldValue) =>
			action(
				{ ...DEFAULT_FIELDS, customAvatar },
				{ user: "regular", params: { identifier: String(userId) } },
			);

		const currentAvatarImgId = async () =>
			(await UserRepository.findEditableProfileById(userId))?.customAvatarImgId;

		test("keeps the avatar when the profile is saved", async () => {
			await saveWithAvatar({
				type: "EXISTING",
				imgId: avatarImgId,
				url: "avatar.webp",
			});

			expect(await currentAvatarImgId()).toBe(avatarImgId);
		});

		test("removes the avatar", async () => {
			await saveWithAvatar(null);

			expect(await currentAvatarImgId()).toBeNull();
		});

		test("can't swap the avatar to another image", async () => {
			const otherImgId = (
				await ImageFactory.create({ submitterUserId: userId })
			).id;

			const response = await saveWithAvatar({
				type: "EXISTING",
				imgId: otherImgId,
				url: "other.webp",
			});

			expect(response.headers.get("Location")).toContain("__error");
			expect(await currentAvatarImgId()).toBe(avatarImgId);
		});

		test("can't upload a new avatar", async () => {
			const imageCountBefore = await ownImageCount();

			const response = await saveWithAvatar({
				type: "NEW",
				dataUrl: TINY_PNG_DATA_URL,
			});

			expect(response.headers.get("Location")).toContain("__error");
			expect(await currentAvatarImgId()).toBe(avatarImgId);
			expect(await ownImageCount()).toBe(imageCountBefore);
		});

		const ownImageCount = async () =>
			(
				await db
					.selectFrom("UnvalidatedUserSubmittedImage")
					.select(({ fn }) => fn.countAll<number>().as("count"))
					.where("submitterUserId", "=", userId)
					.executeTakeFirstOrThrow()
			).count;
	});
});
