import { getUser } from "~/features/auth/core/user.server";
import { resolveLayoutData } from "../core/layout.server";

/** Polled by `LayoutDataProvider` so refreshing the app shell doesn't refetch the current route's queries. */
export const GET = async () => {
	return resolveLayoutData(getUser());
};
