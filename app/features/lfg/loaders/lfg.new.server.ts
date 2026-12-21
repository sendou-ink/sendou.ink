import type { LoaderFunctionArgs } from "react-router";
import { requireUser } from "~/features/auth/core/user.server";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import { getMemberRoleType } from "~/features/team/team-utils";
import * as LFGRepository from "../LFGRepository.server";
import { lfgNewSearchParams } from "../lfg-search-params";

export const loader = async ({ request }: LoaderFunctionArgs) => {
	const user = requireUser();
	const { postId } = lfgNewSearchParams.parse(request);

	const mainTeam = await TeamRepository.findMainTeamByUserId(user.id);
	const userMatchProfile = await MatchProfileRepository.findSettingsByUserId(
		user.id,
	);
	const ownPosts = await LFGRepository.findAllOwn();
	const postToEdit = ownPosts.find((post) => post.id === postId);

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
};
