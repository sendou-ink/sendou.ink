import type { JSX } from "@solidjs/web";
import { type Accessor, createContext, createMemo, useContext } from "solid-js";
import type { viewer } from "~/features/layout/api/root-queries";
import { isDeepEqual } from "~/utils/deep-equal";
import type { NoArgsQueryData } from "~/utils/types";

type Viewer = NoArgsQueryData<typeof viewer>;

export type LoggedInUser = NonNullable<Viewer["user"]>;

interface UserContextValue {
	user: Accessor<LoggedInUser | null | undefined>;
	customTheme: Accessor<Viewer["customTheme"] | undefined>;
}

const UserContext = createContext<UserContextValue | null>(null);

/**
 * Provides the logged in user to {@link useUser}. The value keeps its identity
 * while a refresh of the user returns an equal one, so its readers don't re-run.
 */
export function UserProvider(props: {
	user: LoggedInUser | null | undefined;
	customTheme?: Viewer["customTheme"];
	children: JSX.Element;
}) {
	const user = createMemo(() => props.user, { equals: isDeepEqual });
	const customTheme = createMemo(() => props.customTheme, {
		equals: isDeepEqual,
	});

	return (
		<UserContext value={{ user, customTheme }}>{props.children}</UserContext>
	);
}

/** The logged in user, `undefined` when logged out. */
export function useUser(): Accessor<LoggedInUser | undefined> {
	const context = useContext(UserContext);

	return () => context?.user() ?? undefined;
}

/** The logged in user's own custom theme, `null` without one (or the supporter status it takes). */
export function useOwnCustomTheme(): Accessor<Viewer["customTheme"]> {
	const context = useContext(UserContext);

	return () => context?.customTheme() ?? null;
}
