import type { LoaderFunctionArgs } from "react-router";
import * as R from "remeda";
import * as Seasons from "~/features/mmr/core/Seasons";
import type { TierName } from "~/features/mmr/mmr-constants";
import { userSkills } from "~/features/mmr/tiered.server";
import { getViewerTimezone } from "~/features/timezone/timezone-context.server";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import { paginate } from "~/utils/remix.server";
import * as LFGPost from "../core/LFGPost";
import * as TimezoneDistance from "../core/TimezoneDistance";
import * as LFGRepository from "../LFGRepository.server";
import { LFG } from "../lfg-constants";
import { lfgSearchParams } from "../lfg-search-params";

export const loader = async ({ request, url }: LoaderFunctionArgs) => {
	const { page, post, ...filters } = lfgSearchParams.parse(request);

	const viewerTimezone = getViewerTimezone();

	const board = await LFGRepository.findBoardPage({
		filters: {
			type: filters.type,
			weapons: filters.weapons,
			plusTier: filters.plusTier,
			language: filters.language,
			// nothing to compare against until the browser has reported its timezone
			timezones:
				filters.timezone !== null && viewerTimezone !== null
					? TimezoneDistance.timezonesWithin(viewerTimezone, filters.timezone)
					: null,
			postIds: await postIdsInTierRange(filters),
		},
		page,
		pageSize: LFG.POSTS_PER_PAGE,
		containingPostId: post,
	});

	const pagination = paginate({
		url,
		page: board.currentPage,
		pageSize: LFG.POSTS_PER_PAGE,
		totalCount: board.totalCount,
	});

	const cardUserIds = R.unique(
		board.items.flatMap((eachPost) => [
			eachPost.author.id,
			...(eachPost.team?.members ?? []).map((member) => member.id),
		]),
	);

	return {
		posts: board.items,
		viewerTimezone,
		...(await UserCardRepository.findAllByUserIdsCached({
			userIds: cardUserIds,
		})),
		...pagination,
	};
};

/** Ids of the posts matching the min and max tier filters, see `LFGPost.isInTierRange`. `null` when neither is set. */
async function postIdsInTierRange(range: {
	minTier: TierName | null;
	maxTier: TierName | null;
}) {
	if (range.minTier === null && range.maxTier === null) return null;

	const latestSeason = Seasons.currentOrPrevious()!.nth;
	const posts = await LFGRepository.findAllVisibleParticipantIds();
	const seasonsSkills = [
		await userSkills(latestSeason),
		await userSkills(latestSeason - 1),
	];

	const accurateTiers = (userId: number) =>
		seasonsSkills.flatMap((season) => {
			const skill = season.userSkills[userId];

			return skill && !skill.approximate ? [skill.tier.name] : [];
		});

	return posts
		.filter((post) =>
			LFGPost.isInTierRange(
				{
					type: post.type,
					participantTiers: post.participantIds.flatMap(accurateTiers),
				},
				range,
			),
		)
		.map((post) => post.id);
}
