import { query } from "@solidjs/router";
import * as R from "remeda";
import * as v from "valibot";
import { requireUser } from "~/features/auth/core/user.server";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import * as Seasons from "~/features/mmr/core/Seasons";
import type { TierName } from "~/features/mmr/mmr-constants";
import { userSkills } from "~/features/mmr/tiered.server";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import { getMemberRoleType } from "~/features/team/team-utils";
import { getViewerTimezone } from "~/features/timezone/timezone-context.server";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import { notFound } from "~/utils/http-errors.server";
import { paginateQuery } from "~/utils/pagination.server";
import { LFG_PAGE } from "~/utils/urls";
import * as LFGPost from "../core/LFGPost";
import * as TimezoneDistance from "../core/TimezoneDistance";
import * as LFGRepository from "../LFGRepository.server";
import { LFG } from "../lfg-constants";
import { lfgSearchParams, lfgSearchParamsSchema } from "../lfg-search-params";

export type LfgPostsData = Awaited<ReturnType<typeof lfgPosts>>;

export type LfgPostFormData = Awaited<ReturnType<typeof lfgPostForm>>;

/**
 * A page of the posts of `/lfg` the viewer can see matching its filters, the one containing `post` if given. A page
 * past the last redirects to the last.
 */
export const lfgPosts = query(
	async (searchParams: SearchParamsValues<typeof lfgSearchParams.shape>) => {
		"use server";

		const parsedSearchParams = v.safeParse(lfgSearchParamsSchema, searchParams);
		if (!parsedSearchParams.success) notFound();
		const { page, post, ...filters } = parsedSearchParams.output;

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

		const pagination = paginateQuery({
			page: board.currentPage,
			pageSize: LFG.POSTS_PER_PAGE,
			totalCount: board.totalCount,
			pageHref: (lastPage) =>
				lfgSearchParams.href(LFG_PAGE, {
					...parsedSearchParams.output,
					page: lastPage,
				}),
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
	},
	"lfgPosts",
);

/** What the form of `/lfg/new` starts from: the viewer's team, match profile and own posts, one of which it may edit. */
export const lfgPostForm = query(async (postId: number | null) => {
	"use server";

	const user = requireUser();

	const mainTeam = await TeamRepository.findMainTeamByUserId(user.id);
	const userMatchProfile = await MatchProfileRepository.findSettingsByUserId(
		user.id,
	);
	const ownPosts = await LFGRepository.findAllOwn();
	const postToEdit = ownPosts.find((post) => post.id === postId) ?? null;

	return {
		team: mainTeam
			? {
					id: mainTeam.id,
					name: mainTeam.name,
					members: mainTeam.members.map((member) => ({
						id: member.id,
						username: member.username,
						role: member.role,
						customRole: member.customRole,
						isOnRoster: getMemberRoleType(member) !== "OTHER",
					})),
				}
			: null,
		weaponPool: userMatchProfile.weaponPool,
		languages: postToEdit ? postToEdit.languages : userMatchProfile.languages,
		postToEdit,
		userPostTypes: ownPosts.map((post) => post.type),
	};
}, "lfgPostForm");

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
