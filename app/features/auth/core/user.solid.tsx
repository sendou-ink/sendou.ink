// twin-of: user.tsx@bbecc1ad801f
import type { JSX } from "@solidjs/web";
import { isDeepEqual } from "remeda";
import { type Accessor, createContext, createMemo, useContext } from "solid-js";
import type { LoggedInUser, RootLoaderData } from "~/root-loader.server";

type User = RootLoaderData["user"];

const UserContext = createContext<Accessor<User> | null>(null);

/**
 * Provides the logged in user to {@link useUser}. The value keeps its identity
 * while a root revalidation returns an equal user, so its readers don't re-run.
 */
export function UserProvider(props: { user: User; children: JSX.Element }) {
	const user = createMemo(() => props.user, { equals: isDeepEqual });

	return <UserContext value={user}>{props.children}</UserContext>;
}

/** The logged in user, `undefined` when logged out. */
export function useUser(): Accessor<LoggedInUser | undefined> {
	const user = useContext(UserContext);

	return () => user?.() ?? undefined;
}
