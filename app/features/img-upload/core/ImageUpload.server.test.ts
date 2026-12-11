import { beforeEach, describe, expect, test } from "vitest";
import * as ArtFactory from "~/db/seed/factories/ArtFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { assertResponseErrored } from "~/utils/Test";
import { MAX_UNVALIDATED_IMG_COUNT } from "../upload-constants";
import * as ImageUpload from "./ImageUpload.server";

const users = UserFactory.pool();
const uploaderId = () => users.id(1);

describe("ImageUpload.requireUploadSlot", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	async function createPendingImages(count: number) {
		for (let i = 0; i < count; i++) {
			await ArtFactory.create({ authorId: uploaderId(), validatedAt: null });
		}
	}

	test("allows an upload while below the pending image cap", async () => {
		await createPendingImages(MAX_UNVALIDATED_IMG_COUNT - 1);

		await expect(
			ImageUpload.requireUploadSlot({ id: uploaderId() }),
		).resolves.toBeUndefined();
	});

	test("refuses an upload once the pending image cap is reached", async () => {
		await createPendingImages(MAX_UNVALIDATED_IMG_COUNT);

		const thrown = await ImageUpload.requireUploadSlot({
			id: uploaderId(),
		}).then(
			() => null,
			(error: unknown) => error,
		);

		expect(thrown).toBeInstanceOf(Response);
		assertResponseErrored(thrown as Response, "Too many unvalidated images");
	});
});
