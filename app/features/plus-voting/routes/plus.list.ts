import { canAccessLohiEndpoint } from "~/features/auth/core/lohi.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import type { Handler } from "~/modules/resource-routes/resource-route-handler.server";
import { forbidden } from "~/utils/http-errors.server";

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
