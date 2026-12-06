import type { LoaderFunctionArgs } from "react-router";
import { paginate } from "~/utils/remix.server";
import * as ArtRepository from "../ArtRepository.server";
import { ART_PER_PAGE } from "../art-constants";
import { ART_TABS, artSearchParams } from "../art-search-params";
import * as ArtCache from "../core/ArtCache.server";
import * as ArtListing from "../core/ArtListing";

export const loader = async ({ url }: LoaderFunctionArgs) => {
	const { page, tab, tag, open } = artSearchParams.parse(url);

	const tabArts = await artsOfTab({ tab, tag });
	const arts = open ? ArtListing.withCommissionsOpen(tabArts) : tabArts;
	const pagination = paginate({
		url,
		page,
		pageSize: ART_PER_PAGE,
		totalCount: arts.length,
	});

	return {
		arts: arts.slice(
			(pagination.currentPage - 1) * ART_PER_PAGE,
			pagination.currentPage * ART_PER_PAGE,
		),
		...pagination,
	};
};

async function artsOfTab({
	tab,
	tag,
}: {
	tab: (typeof ART_TABS)[keyof typeof ART_TABS];
	tag: string | null;
}) {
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
