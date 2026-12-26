import { query } from "@solidjs/router";
import { requireUser } from "~/features/auth/core/user.server";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import { paginateQueryItems } from "~/utils/pagination.server";
import type { NoArgsQueryData } from "~/utils/types";
import * as ArtRepository from "../ArtRepository.server";
import { ART_PER_PAGE } from "../art-constants";
import {
	ART_TABS,
	type artNewSearchParams,
	artSearchParams,
} from "../art-search-params";
import { artPage } from "../art-urls";
import * as ArtCache from "../core/ArtCache.server";
import * as ArtListing from "../core/ArtListing";

export type ArtTags = NoArgsQueryData<typeof artTags>;

type ArtSearchParams = SearchParamsValues<typeof artSearchParams.shape>;

/** A page of the art of a tab of `/art` matching its filters. A page past the last redirects to the last. */
export const artListing = query(
	async ({ page, tab, tag, open }: ArtSearchParams) => {
		"use server";

		const tabArts = await artsOfTab({ tab, tag });
		const arts = open ? ArtListing.withCommissionsOpen(tabArts) : tabArts;

		const { items, ...pagination } = paginateQueryItems({
			page,
			pageSize: ART_PER_PAGE,
			items: arts,
			pageHref: (lastPage) =>
				artSearchParams.href(artPage(), { page: lastPage, tab, tag, open }),
		});

		return { arts: items, ...pagination };
	},
	"artListing",
);

/** Every art tag, read by the tag filter of `/art` once the viewer reaches for it. */
export const artTags = query(async () => {
	"use server";

	return ArtCache.allTags();
}, "artTags");

/** What the art form of `/art/new` starts from: the viewer's own art piece it edits, if any, and the tags to pick from. */
export const artForm = query(
	async ({
		art: artId,
	}: SearchParamsValues<typeof artNewSearchParams.shape>) => {
		"use server";

		const user = requireUser();

		const userArts =
			artId === null
				? []
				: await ArtRepository.findArtsByUserId(user.id, {
						includeTagged: false,
					});

		return {
			art: userArts.find((art) => art.id === artId) ?? null,
			tags: await ArtRepository.findAllTags(),
		};
	},
	"artForm",
);

async function artsOfTab({ tab, tag }: Pick<ArtSearchParams, "tab" | "tag">) {
	if (tab === ART_TABS.RECENTLY_UPLOADED) {
		return ArtCache.recentlyUploadedArts();
	}
	if (!tag) return ArtCache.showcaseArts();

	const filteredTag = (await ArtCache.allTags()).find(
		(artTag) => artTag.name === tag,
	);
	if (!filteredTag) return [];

	return ArtRepository.findShowcaseArtsByTag(filteredTag.id);
}
