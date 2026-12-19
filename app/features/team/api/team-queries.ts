import { query } from "@solidjs/router";
import * as v from "valibot";
import { requireUser } from "~/features/auth/core/user.server";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import { requirePermission } from "~/modules/permissions/guards.server";
import { hasPermission } from "~/modules/permissions/utils";
import { redirect } from "~/utils/http";
import { notFound, notFoundIfNullish } from "~/utils/remix.server";
import { teamPage } from "~/utils/urls";
import * as TeamRepository from "../TeamRepository.server";
import { teamCustomUrlSchema } from "../team-schemas";
import {
	canAddCustomizedColors,
	maxTeamCount,
	validateInviteCode,
} from "../team-utils";

export type TeamData = Awaited<ReturnType<typeof teamLayout>>;

export type TeamResultsData = Awaited<ReturnType<typeof teamResults>>;

/** The team of `/t/:customUrl` with its members' user cards and its podium placements, shared by its pages. */
export const teamLayout = query(async (customUrl: string) => {
	"use server";

	const team = await teamByCustomUrl(customUrl);

	const results = await TeamRepository.findResultPlacementsById(team.id);

	return {
		...(await UserCardRepository.findAllByUserIds({
			userIds: team.members.map((member) => member.id),
		})),
		team,
		customTheme: canAddCustomizedColors(team) ? team.customTheme : null,
		results: resultsMapped(results),
	};
}, "teamLayout");

/** Whether the viewer can create another team, for `/t/new`. */
export const newTeam = query(async () => {
	"use server";

	const user = requireUser();

	const teamCount = await TeamRepository.countByMemberUserId(user.id);

	return { canAddNewTeam: teamCount < maxTeamCount(user) };
}, "newTeam");

/** The team as its edit page shows it, to one who can edit it (others are sent to the team's page). */
export const teamEditForm = query(async (customUrl: string) => {
	"use server";

	const user = requireUser();
	const team = await teamByCustomUrl(customUrl, {
		includeUnvalidatedImages: true,
		includeMapModePreferences: true,
	});

	if (!hasPermission(team, "EDIT", user)) {
		throw redirect(teamPage(customUrl));
	}

	return {
		team,
		customTheme: canAddCustomizedColors(team) ? team.customTheme : null,
		canAddCustomizedColors: canAddCustomizedColors(team),
	};
}, "teamEditForm");

/** The team with its invite code, for its roster page, to one who manages its roster. */
export const teamRoster = query(async (customUrl: string) => {
	"use server";

	const team = await teamByCustomUrl(customUrl, { includeInviteCode: true });

	requirePermission(team, "MANAGE_ROSTER");

	return { team };
}, "teamRoster");

/**
 * Whether the viewer can join the team with the invite code `code` of the join link, or why not. A member already is
 * sent to the team's page.
 */
export const teamJoin = query(
	async (customUrl: string, code: string | null) => {
		"use server";

		const user = requireUser();
		const team = await teamByCustomUrl(customUrl, { includeInviteCode: true });

		const teamCount = await TeamRepository.countByMemberUserId(user.id);

		const validation = validateInviteCode({
			inviteCode: typeof code === "string" ? code : "",
			realInviteCode: team.inviteCode!,
			team,
			user,
			reachedTeamCountLimit: teamCount >= maxTeamCount(user),
		});

		if (validation === "ALREADY_JOINED") {
			throw redirect(teamPage(team.customUrl));
		}

		return {
			validation,
			teamName: team.name,
		};
	},
	"teamJoin",
);

/** Every tournament result of the team, for its results page. */
export const teamResults = query(async (customUrl: string) => {
	"use server";

	const team = await teamByCustomUrl(customUrl);

	return {
		results: await TeamRepository.findResultsById(team.id),
	};
}, "teamResults");

async function teamByCustomUrl(
	customUrl: string,
	options?: Parameters<typeof TeamRepository.findByCustomUrl>[1],
) {
	if (!v.is(teamCustomUrlSchema, customUrl)) notFound();

	return notFoundIfNullish(
		await TeamRepository.findByCustomUrl(customUrl, options),
	);
}

function resultsMapped(results: TeamRepository.FindResultPlacementsById) {
	if (results.length === 0) {
		return null;
	}

	const firstPlaceResults = results.filter((result) => result.placement === 1);
	const secondPlaceResults = results.filter((result) => result.placement === 2);
	const thirdPlaceResults = results.filter((result) => result.placement === 3);

	return {
		count: results.length,
		placements: [
			{
				placement: 1,
				count: firstPlaceResults.length,
			},
			{
				placement: 2,
				count: secondPlaceResults.length,
			},
			{
				placement: 3,
				count: thirdPlaceResults.length,
			},
		],
	};
}
