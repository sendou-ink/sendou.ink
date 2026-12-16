import * as UserRepository from "~/features/user-page/UserRepository.server";
import type { LoaderFunctionArgs } from "~/utils/http";
import { usersSearchParams } from "../dev-tools-search-params";
import { requireDevTools } from "../dev-tools-utils.server";

export type DevUsersLoaderData = Awaited<ReturnType<typeof loader>>;

export const loader = async ({ request }: LoaderFunctionArgs) => {
	requireDevTools(request);

	const { ids } = usersSearchParams.parse(request);

	return {
		users: ids.length > 0 ? await UserRepository.findAllByIds(ids) : [],
	};
};
