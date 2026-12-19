import { type Accessor, createContext, useContext } from "solid-js";
import { invariant } from "~/utils/invariant";
import type {
	UserPageLayoutData,
	WidgetsFormData,
} from "./api/user-page-queries";
import type { UserPageNavItem } from "./components/UserPageIconNav";

/** The `/u/:identifier` layout's nav items, what React Router's outlet context carried to the sub pages. */
export const UserPageNavItemsContext = createContext<
	Accessor<UserPageNavItem[]>
>(() => []);

/** The `userPageLayout` query's value the `/u/:identifier` layout read, for its sub pages. */
export const UserPageLayoutContext = createContext<
	Accessor<UserPageLayoutData> | undefined
>();

/** The user page layout's data (the user whose page it is), for its sub pages. */
export function useUserPageLayoutData(): Accessor<UserPageLayoutData> {
	const data = useContext(UserPageLayoutContext);
	invariant(data, "useUserPageLayoutData used outside of the user page");

	return data;
}

/** The nav items of the user page, for the sub pages showing them. */
export function useUserPageNavItems() {
	return useContext(UserPageNavItemsContext);
}

/** The `widgetsForm` query's value the edit widgets page read, for the widget settings picking badges and trophies. */
export const WidgetsFormContext = createContext<
	Accessor<WidgetsFormData> | undefined
>();

/** The edit widgets page's data: the viewer's badges and trophies the widget settings pick from. */
export function useWidgetsFormData(): Accessor<WidgetsFormData> {
	const data = useContext(WidgetsFormContext);
	invariant(data, "useWidgetsFormData used outside of the edit widgets page");

	return data;
}
