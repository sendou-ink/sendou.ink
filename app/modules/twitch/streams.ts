import * as v from "valibot";
import { minutesToMilliseconds } from "~/utils/dates";
import { IS_E2E_TEST_RUN } from "~/utils/e2e";
import { logger } from "~/utils/logger";
import { twitchFetch } from "./fetch";
import { type RawStream, type StreamsResponse, streamsSchema } from "./schemas";

const FAILED_FETCH_FALLBACK_MAX_AGE_MS = minutesToMilliseconds(12);

let lastFetched: {
	streams: ReturnType<typeof mapRawStream>[];
	/** `performance.now()` */
	fetchedAt: number;
} | null = null;

/** Live Splatoon 3 streams, most viewers first. When Twitch can't be reached the last fetched ones, unless they are too old. */
export async function getStreams() {
	try {
		const streams = (await getAllStreams())
			.map(mapRawStream)
			.sort((a, b) => b.viewerCount - a.viewerCount);
		lastFetched = { streams, fetchedAt: performance.now() };

		return streams;
	} catch (e) {
		logger.error(e);

		if (
			!lastFetched ||
			performance.now() - lastFetched.fetchedAt >=
				FAILED_FETCH_FALLBACK_MAX_AGE_MS
		) {
			return [];
		}

		return lastFetched.streams;
	}
}

function mapRawStream(stream: RawStream) {
	return {
		thumbnailUrl: stream.thumbnail_url,
		twitchUserName: stream.user_login.toLowerCase(),
		viewerCount: stream.viewer_count,
	};
}

const SPLATOON_3_TWITCH_GAME_ID = "1158884259";
async function getAllStreams() {
	if (process.env.NODE_ENV === "test" || IS_E2E_TEST_RUN) return [];

	const result: RawStream[] = [];

	let cursor: string | undefined;
	let count = 0;
	while (true) {
		if (count === 50) {
			throw new Error("Stuck getting streams");
		}
		const { data, pagination } = await getStreamsChunk(cursor);

		result.push(
			...data.filter(
				(stream) =>
					!result.some(
						(existingStream) => existingStream.user_id === stream.user_id,
					),
			),
		);
		if (!pagination.cursor) {
			return result;
		}

		cursor = pagination.cursor;
		count++;
	}
}

async function getStreamsChunk(cursor?: string): Promise<StreamsResponse> {
	const searchParams = new URLSearchParams({
		game_id: SPLATOON_3_TWITCH_GAME_ID,
		first: "100",
		after: cursor ?? "",
	});

	const res = await twitchFetch(
		`https://api.twitch.tv/helix/streams?${searchParams}`,
	);

	const parsed = v.safeParse(streamsSchema, await res.json());
	if (!parsed.success) {
		throw new Error(v.summarize(parsed.issues));
	}

	return parsed.output;
}
