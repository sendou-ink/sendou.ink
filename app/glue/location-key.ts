/**
 * React Router's `location.key` for the Solid build, whose router always reports `""`: a value that
 * changes with every navigation the page commits, for code that does something once per navigation.
 */
import { useLocation } from "@solidjs/router";
import { type Accessor, createMemo } from "solid-js";

/** A key of the committed location, different after every navigation to another URL or history state. */
export function useLocationKey(): Accessor<string> {
	const location = useLocation();

	const navigation = createMemo((previous?: CommittedNavigation) => {
		const url = `${location.pathname}${location.search}${location.hash}`;
		const state = location.state;
		if (previous && previous.url === url && previous.state === state) {
			return previous;
		}

		return { count: (previous?.count ?? -1) + 1, url, state };
	});

	return () => String(navigation().count);
}

interface CommittedNavigation {
	count: number;
	url: string;
	state: unknown;
}
