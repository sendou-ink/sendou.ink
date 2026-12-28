import { type Accessor, createContext, useContext } from "solid-js";
import { invariant } from "~/utils/invariant";
import type {
	UserPageLayoutData,
	WidgetsFormData,
} from "./api/user-page-queries";
import type { UserPageNavItem } from "./components/UserPageIconNav";

export const UserPageNavItemsContext = createContext<
	Accessor<UserPageNavItem[]>
>(() => []);

export const UserPageLayoutContext = createContext<
	Accessor<UserPageLayoutData> | undefined
>();

export function useUserPageLayoutData(): Accessor<UserPageLayoutData> {
	const data = useContext(UserPageLayoutContext);
	invariant(data, "useUserPageLayoutData used outside of the user page");

	return data;
}

export function useUserPageNavItems() {
	return useContext(UserPageNavItemsContext);
}

export const WidgetsFormContext = createContext<
	Accessor<WidgetsFormData> | undefined
>();

export function useWidgetsFormData(): Accessor<WidgetsFormData> {
	const data = useContext(WidgetsFormContext);
	invariant(data, "useWidgetsFormData used outside of the edit widgets page");

	return data;
}
