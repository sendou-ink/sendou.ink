import { addHours } from "date-fns";
import { beforeEach, describe, expect, test } from "vitest";
import { STAFF_TEST_ID } from "~/db/seed/constants";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { callMutationAnswer, readQuery, type TestUser } from "~/utils/Test";
import * as queries from "./admin-queries";
import * as mutations from "./external-stream-mutations";

const streams = () =>
	readQuery(() => queries.externalStreams(), { user: "admin" });

const createStream = (user: TestUser) =>
	callMutationAnswer(
		() =>
			mutations.createExternalStream({
				name: "Big Event",
				url: "https://www.twitch.tv/sendou",
				avatar: null,
				startTime: addHours(new Date(), 1),
			}),
		{ user },
	);

const deleteStream = (streamId: number, user: TestUser) =>
	callMutationAnswer(() => mutations.deleteExternalStream(streamId), { user });

describe("external stream mutations", () => {
	beforeEach(async () => {
		await UserFactory.createAdmin();
		await UserFactory.createStaff();
	});

	test("the admin adds and deletes a stream", async () => {
		await createStream("admin");

		const [stream] = await streams();
		expect(stream.name).toBe("Big Event");

		await deleteStream(stream.id, "admin");

		expect(await streams()).toEqual([]);
	});

	test("rejects staff adding a stream, an admin only action", async () => {
		expect(await createStream(STAFF_TEST_ID)).toMatchObject({ status: 403 });

		expect(await streams()).toEqual([]);
	});

	test("rejects staff deleting a stream, an admin only action", async () => {
		await createStream("admin");
		const [stream] = await streams();

		expect(await deleteStream(stream.id, STAFF_TEST_ID)).toMatchObject({
			status: 403,
		});

		expect(await streams()).toHaveLength(1);
	});
});
