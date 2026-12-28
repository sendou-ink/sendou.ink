import { beforeEach, describe, expect, test } from "vitest";
import { STAFF_TEST_ID } from "~/db/seed/constants";
import * as ArtFactory from "~/db/seed/factories/ArtFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { callMutationAnswer, readQuery, type TestUser } from "~/utils/Test";
import * as mutations from "./image-validation-mutations";
import * as queries from "./image-validation-queries";

const waitingImageIds = async () => {
	const queue = await readQuery(() => queries.imageValidationQueue(), {
		user: STAFF_TEST_ID,
	});

	return queue!.unvalidated.map((image) => image.id);
};

const validate = (imageIds: number[], user: TestUser) =>
	callMutationAnswer(() => mutations.validateImages(imageIds), { user });

const reject = (imageId: number, user: TestUser) =>
	callMutationAnswer(() => mutations.rejectImage(imageId), { user });

describe("image validation mutations", () => {
	beforeEach(async () => {
		const artist = await UserFactory.createRegular();
		await UserFactory.createStaff();
		await ArtFactory.createMany(3, { authorId: artist.id, validatedAt: null });
	});

	test("staff approve several images at once", async () => {
		const [first, second, third] = await waitingImageIds();

		const answer = await validate([first, second], STAFF_TEST_ID);

		expect(answer).toMatchObject({ toast: { variant: "success" } });
		expect(await waitingImageIds()).toEqual([third]);
	});

	test("staff reject an image", async () => {
		const [first, second, third] = await waitingImageIds();

		const answer = await reject(first, STAFF_TEST_ID);

		expect(answer).toMatchObject({ toast: { variant: "success" } });
		expect(await waitingImageIds()).toEqual([second, third]);
	});

	test("rejects a regular user", async () => {
		const imageIds = await waitingImageIds();

		expect(await validate(imageIds, "regular")).toMatchObject({ status: 403 });
		expect(await reject(imageIds[0], "regular")).toMatchObject({ status: 403 });
		expect(await waitingImageIds()).toEqual(imageIds);
	});
});
