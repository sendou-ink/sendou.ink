// twin-of: user-page-hooks.ts@d01e759cce96
import { type Accessor, createContext, useContext } from "solid-js";
import { useMatches } from "~/glue/matches";
import { invariant } from "~/utils/invariant";
import type { UserPageNavItem } from "./components/UserPageIconNav";
import type { UserPageLoaderData } from "./loaders/u.$identifier.server";

/** The `/u/:identifier` layout's nav items, what React Router's outlet context carried to the sub pages. */
export const UserPageNavItemsContext = createContext<
	Accessor<UserPageNavItem[]>
>(() => []);

/** Loader data of the `/u/:identifier` layout route, for its sub pages. */
export function useUserPageLayoutData(): Accessor<UserPageLoaderData> {
	const matches = useMatches();

	return () => {
		const layoutRoute = matches()[1];
		invariant(layoutRoute);
		return layoutRoute.loaderData as UserPageLoaderData;
	};
}

/** The nav items of the user page, for the sub pages showing them. */
export function useUserPageNavItems() {
	return useContext(UserPageNavItemsContext);
}
