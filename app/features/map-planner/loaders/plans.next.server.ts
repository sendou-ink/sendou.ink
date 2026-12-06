import { getUser } from "~/features/auth/core/user.server";
import * as TeamRepository from "~/features/team/TeamRepository.server";

export const loader = async () => {
	const user = getUser();

	return {
		/** Teams the viewer can share a map note with. */
		noteTeams: user
			? (await TeamRepository.findAllMemberOfByUserId(user.id)).map((team) => ({
					id: team.id,
					name: team.name,
				}))
			: [],
	};
};
