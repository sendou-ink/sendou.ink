import * as UserRepository from "~/features/user-page/UserRepository.server";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import { usersSearchParams } from "../dev-tools-search-params";
import { requireDevTools } from "../dev-tools-utils.server";

export type DevUsersResponse = Awaited<ReturnType<typeof GET>>;

export const GET = async ({ request }: HandlerArgs) => {
	requireDevTools(request);

	const { ids } = usersSearchParams.parse(request);

	return {
		users: ids.length > 0 ? await UserRepository.findAllByIds(ids) : [],
	};
};
