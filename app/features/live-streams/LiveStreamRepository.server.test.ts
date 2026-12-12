import { beforeEach, describe, expect, test } from "vitest";
import * as LiveStreamFactory from "~/db/seed/factories/LiveStreamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as LiveStreamRepository from "./LiveStreamRepository.server";

const users = UserFactory.pool();

const streamerId = () => users.id(1);
const multiPlatformStreamerId = () => users.id(2);
const notStreamingId = () => users.id(3);

beforeEach(async () => {
	await users.create(3);
	await LiveStreamFactory.replaceAll([
		{ userId: streamerId() },
		{ userId: multiPlatformStreamerId(), viewerCount: 10 },
		{ userId: multiPlatformStreamerId(), platform: "YOUTUBE", viewerCount: 50 },
		{ userId: null, account: "cast_account" },
	]);
});

describe("LiveStreamRepository.findStreamingUserIds", () => {
	test("returns each live user once, leaving out streams of no user", async () => {
		const userIds = await LiveStreamRepository.findStreamingUserIds();

		expect(userIds.toSorted((a, b) => a - b)).toEqual([
			streamerId(),
			multiPlatformStreamerId(),
		]);
	});
});

describe("LiveStreamRepository.findMostViewedByUserIds", () => {
	test("returns the most viewed stream of each live user asked for", async () => {
		const streams = await LiveStreamRepository.findMostViewedByUserIds([
			multiPlatformStreamerId(),
			notStreamingId(),
		]);

		expect([...streams.keys()]).toEqual([multiPlatformStreamerId()]);
		expect(streams.get(multiPlatformStreamerId())).toMatchObject({
			platform: "YOUTUBE",
			viewerCount: 50,
		});
	});

	test("returns nothing for no users", async () => {
		const streams = await LiveStreamRepository.findMostViewedByUserIds([]);

		expect(streams.size).toBe(0);
	});
});
