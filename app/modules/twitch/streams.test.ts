import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { logger } from "~/utils/logger";

const { mockTwitchFetch } = vi.hoisted(() => ({ mockTwitchFetch: vi.fn() }));

vi.mock("./fetch", () => ({
	twitchFetch: mockTwitchFetch,
}));

let TwitchStreams: typeof import("./streams");

describe("getStreams", () => {
	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-10-10T12:00:00Z"));
		vi.stubEnv("NODE_ENV", "development");
		vi.spyOn(logger, "error").mockImplementation(() => {});
		mockTwitchFetch.mockReset();

		vi.resetModules();
		TwitchStreams = await import("./streams");
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test("fetches every page fresh on each call, most viewers first", async () => {
		mockTwitchFetch
			.mockResolvedValueOnce(
				streamsResponse([{ login: "Small", viewers: 3 }], "page-2"),
			)
			.mockResolvedValueOnce(streamsResponse([{ login: "big", viewers: 90 }]))
			.mockResolvedValueOnce(streamsResponse([{ login: "new", viewers: 1 }]));

		expect(await TwitchStreams.getStreams()).toEqual([
			{ twitchUserName: "big", viewerCount: 90, thumbnailUrl: "" },
			{ twitchUserName: "small", viewerCount: 3, thumbnailUrl: "" },
		]);
		expect(await fetchedNames()).toEqual(["new"]);
	});

	test("returns nothing when the first fetch fails", async () => {
		mockTwitchFetch.mockRejectedValue(new Error("Twitch is down"));

		expect(await fetchedNames()).toEqual([]);
	});

	test("keeps the last fetched streams for up to 12 minutes while fetching fails", async () => {
		mockTwitchFetch.mockResolvedValueOnce(
			streamsResponse([{ login: "streamer", viewers: 5 }]),
		);
		await fetchedNames();

		mockTwitchFetch.mockRejectedValue(new Error("Twitch is down"));
		advanceMinutes(6);
		expect(await fetchedNames()).toEqual(["streamer"]);
		advanceMinutes(5);
		expect(await fetchedNames()).toEqual(["streamer"]);

		advanceMinutes(1);
		expect(await fetchedNames()).toEqual([]);
	});

	test("doesn't take the pages fetched before one failed for the full list", async () => {
		mockTwitchFetch.mockResolvedValueOnce(
			streamsResponse([{ login: "streamer", viewers: 5 }]),
		);
		await fetchedNames();

		mockTwitchFetch
			.mockResolvedValueOnce(
				streamsResponse([{ login: "first-page", viewers: 9 }], "page-2"),
			)
			.mockRejectedValueOnce(new Error("Twitch is down"));

		expect(await fetchedNames()).toEqual(["streamer"]);
	});
});

async function fetchedNames() {
	const streams = await TwitchStreams.getStreams();

	return streams.map((stream) => stream.twitchUserName);
}

function advanceMinutes(minutes: number) {
	vi.setSystemTime(Date.now() + minutes * 60_000);
}

function streamsResponse(
	streams: Array<{ login: string; viewers: number }>,
	cursor?: string,
) {
	return Response.json({
		data: streams.map((stream) => ({
			user_id: stream.login,
			user_login: stream.login,
			viewer_count: stream.viewers,
			thumbnail_url: "",
		})),
		pagination: { cursor },
	});
}
