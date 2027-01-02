import * as UserRepository from "~/features/user-page/UserRepository.server";
import { publicCacheControl } from "~/utils/cache-control";
import { secondsBetween } from "~/utils/dates";

const MAX_CACHE_SECONDS = 60 * 60 * 4;

export type PatronsListResponse = {
	patrons: Awaited<ReturnType<typeof UserRepository.findAllPatronsForFooter>>;
};

export const GET = async () => {
	return Response.json(
		{
			patrons: await UserRepository.findAllPatronsForFooter(),
		},
		{
			headers: {
				"Cache-Control": publicCacheControl({ seconds: cacheSeconds() }),
			},
		},
	);
};

/** Patron order is shuffled anew each UTC day, so caching never outlives the current one. */
function cacheSeconds() {
	const now = Temporal.Now.zonedDateTimeISO("UTC");
	const nextUtcMidnight = now.add({ days: 1 }).startOfDay();

	return Math.min(
		MAX_CACHE_SECONDS,
		secondsBetween(now.toInstant(), nextUtcMidnight.toInstant()),
	);
}
