import { query } from "@solidjs/router";
import * as R from "remeda";
import * as v from "valibot";
import * as AssociationRepository from "~/features/associations/AssociationRepository.server";
import { getUser, requireUser } from "~/features/auth/core/user.server";
import * as ScheduleViews from "~/features/availability/core/ScheduleViews.server";
import * as SQGroupRepository from "~/features/sendouq/SQGroupRepository.server";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import { getViewerTimezone } from "~/features/timezone/timezone-context.server";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import { databaseTimestampNow } from "~/utils/dates";
import { notFound } from "~/utils/http-errors.server";
import type { NoArgsQueryData } from "~/utils/types";
import * as Scrim from "../core/Scrim";
import * as ScrimPickupRosterRepository from "../ScrimPickupRosterRepository.server";
import * as ScrimPostRepository from "../ScrimPostRepository.server";
import {
	type scrimsFiltersSearchParams,
	scrimsFiltersSearchParamsSchema,
} from "../scrims-search-params";
import type { ScrimPost } from "../scrims-types";
import { dividePosts, postSpan } from "../scrims-utils";

export type ScrimPostsData = Awaited<ReturnType<typeof scrimPosts>>;

/**
 * The posts of `/scrims` as the viewer sees them, divided into the ones they could request, their own and their
 * booked ones, with the viewer's teams and how their rosters fit each requestable post. `associationId` narrows
 * the requestable ones to an association's posts, ignored when the viewer isn't in it.
 */
export const scrimPosts = query(async (associationId: number | null) => {
	"use server";

	const user = getUser();

	const associations = user
		? await AssociationRepository.findAllByMemberUserId(user.id)
		: [];
	const associationFilter = associations.find(
		(association) => association.id === associationId,
	);

	// the association filter narrows browsing only, the viewer's own and booked posts stay listed
	const dividedPosts = dividePosts(
		await ScrimPostRepository.findAllRelevant(associationFilter?.id ?? null),
		user?.id,
	);

	const cardUserIds = R.unique(
		[
			...dividedPosts.neutral,
			...dividedPosts.owned,
			...dividedPosts.booked,
		].flatMap((post) => [
			...post.users.map((postUser) => postUser.id),
			...post.requests.flatMap((postRequest) =>
				postRequest.users.map((requestUser) => requestUser.id),
			),
		]),
	);

	const teams = user
		? await TeamRepository.findAllByMemberUserId(user.id, { withMembers: true })
		: [];

	return {
		// cached: every viewer refetches on each change to the posts
		...(await UserCardRepository.findAllByUserIdsCached({
			userIds: cardUserIds,
		})),
		posts: dividedPosts,
		teams,
		availability: await rosterAvailability({
			posts: dividedPosts.neutral,
			teams,
			viewerId: user?.id ?? null,
		}),
	};
}, "scrimPosts");

/**
 * The filters `/scrims` applies: the viewer's saved defaults until they edit them, then the ones of the URL, and
 * the associations they can narrow the posts to.
 */
export const scrimFilters = query(
	async (
		searchParams: SearchParamsValues<typeof scrimsFiltersSearchParams.shape>,
	) => {
		"use server";

		const parsedSearchParams = v.safeParse(
			scrimsFiltersSearchParamsSchema,
			searchParams,
		);
		if (!parsedSearchParams.success) notFound();
		const { useDefaults, associationId, ...filtersFromSearchParams } =
			parsedSearchParams.output;

		const user = getUser();

		const associations = user
			? await AssociationRepository.findAllByMemberUserId(user.id)
			: [];

		// when the user cleared or edited the filters the URL is the whole truth
		// even when it ends up holding no filters at all
		const filters =
			useDefaults && Scrim.filtersAreDefault(filtersFromSearchParams)
				? (user?.preferences?.defaultScrimsFilters ?? Scrim.defaultFilters())
				: filtersFromSearchParams;

		return {
			filters,
			// a filter for an association the viewer is not in is ignored rather than showing an empty page
			associationFilter:
				associations.find((association) => association.id === associationId) ??
				null,
			associationOptions: associations,
			canSaveAsDefault:
				user !== undefined &&
				!R.isDeepEqual(
					filters,
					user.preferences?.defaultScrimsFilters ?? Scrim.defaultFilters(),
				),
		};
	},
	"scrimFilters",
);

export type ScrimPostFormData = NoArgsQueryData<typeof scrimPostForm>;

/**
 * What the new post form of `/scrims/new` offers the viewer: their teams, associations and recent pick-up rosters,
 * and the schedules of everyone the post could be made with whose schedule they may see.
 */
export const scrimPostForm = query(async () => {
	"use server";

	const user = requireUser();

	const teams = await TeamRepository.findAllByMemberUserId(user.id, {
		withMembers: true,
	});
	const friendsAndTeammates = await SQGroupRepository.findFriendsAndTeammates(
		user.id,
	);

	// their teams' rosters and their friends, the same visibility rule the rest
	// of the schedule surfaces follow
	const scheduleUserIds = R.unique([
		user.id,
		...teams.flatMap((team) => team.members.map((member) => member.id)),
		...friendsAndTeammates.friends.map((friend) => friend.id),
	]);

	return {
		teams,
		associations: await AssociationRepository.findVisibilityOptionsByUserId(
			user.id,
		),
		recentPickupRosters: await ScrimPickupRosterRepository.findAllOwnRecent(),
		schedule: await ScheduleViews.rosterScheduleData({
			userIds: scheduleUserIds,
			timezone: getViewerTimezone() ?? "UTC",
			viewerId: user.id,
		}),
		scheduleUsers: R.uniqueBy(
			friendsAndTeammates.friends.map((friend) => ({
				id: friend.id,
				username: friend.username,
			})),
			(friend) => friend.id,
		),
	};
}, "scrimPostForm");

/** How the viewer's teams relate to the requestable posts, one entry per post: what the fit indicators on cards and in the request dialog resolve from. */
async function rosterAvailability({
	posts,
	teams,
	viewerId,
}: {
	posts: Array<ScrimPost>;
	teams: Awaited<ReturnType<typeof TeamRepository.findAllByMemberUserId<true>>>;
	viewerId: number | null;
}) {
	const userIds = R.unique(
		teams.flatMap((team) =>
			Scrim.teamPlayers(team.members).map((member) => member.id),
		),
	);
	const now = databaseTimestampNow();

	return {
		/** Server clock, so that the shown fit does not change on hydration. */
		now,
		windows: await ScheduleViews.windowSchedules({
			windows: posts.map((post) => ({
				id: post.id,
				...postSpan({ post, now }),
			})),
			userIds,
			viewerId,
		}),
	};
}
