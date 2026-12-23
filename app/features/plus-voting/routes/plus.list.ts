import * as UserRepository from "~/features/user-page/UserRepository.server";
import type { Handler } from "~/modules/resource-routes/resource-route-handler.server";
import { canAccessLohiEndpoint, forbidden } from "~/utils/remix.server";

export interface PlusListResponse {
	users: Record<string, number>;
}

export const GET: Handler = async ({ request }) => {
	if (!canAccessLohiEndpoint(request)) {
		forbidden();
	}

	return {
		users: Object.fromEntries(
			(await UserRepository.findAllPlusServerMembers()).map((u) => [
				u.discordId,
				u.plusTier,
			]),
		),
	};
};
