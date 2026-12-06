/**
 * The art listings of `/art` and the tags offered to filter them by, cached for everyone for two
 * hours. The lists are cached whole and sliced per request, so pages and filters share one entry.
 */
import cachified from "@epic-web/cachified";
import { hoursToMilliseconds } from "date-fns";
import { cache, ttl } from "~/utils/cache.server";
import * as ArtRepository from "../ArtRepository.server";

const CACHE_TTL = ttl(hoursToMilliseconds(2));

/** One art per artist, see `ArtRepository.findShowcaseArts`. */
export function showcaseArts() {
	return cachified({
		key: "art-showcase",
		cache,
		ttl: CACHE_TTL,
		getFreshValue: ArtRepository.findShowcaseArts,
	});
}

/** The latest uploads, see `ArtRepository.findRecentlyUploadedArts`. */
export function recentlyUploadedArts() {
	return cachified({
		key: "art-recently-uploaded",
		cache,
		ttl: CACHE_TTL,
		getFreshValue: ArtRepository.findRecentlyUploadedArts,
	});
}

/** Every art tag. */
export function allTags() {
	return cachified({
		key: "art-tags",
		cache,
		ttl: CACHE_TTL,
		getFreshValue: ArtRepository.findAllTags,
	});
}
