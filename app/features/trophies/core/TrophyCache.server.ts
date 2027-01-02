/** The tournament trophies of `/trophies`, cached for everyone for two hours. */
import { cachified } from "@epic-web/cachified";
import { cache, ttl } from "~/utils/cache.server";
import * as TrophyRepository from "../TrophyRepository.server";

const CACHE_KEY = "trophies";

/** Every tournament trophy, see `TrophyRepository.all`. */
export function all() {
	return cachified({
		key: CACHE_KEY,
		cache,
		ttl: ttl(2 * 60 * 60 * 1000),
		getFreshValue: () => TrophyRepository.all(),
	});
}

/** Has the next read see trophies as they are now, after one was added, edited or awarded. */
export function clear() {
	cache.delete(CACHE_KEY);
}
