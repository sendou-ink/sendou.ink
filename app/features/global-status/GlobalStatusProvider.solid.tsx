// twin-of: GlobalStatusProvider.tsx@9daa5f3133ee
import type { JSX } from "@solidjs/web";
import { type Accessor, createContext, createMemo, useContext } from "solid-js";
import {
	useEventStreamCatchUp,
	useServerEventListener,
} from "~/features/events/events-hooks";
import { useLayoutData } from "~/features/layout/LayoutDataProvider";
import { useBackgroundResource } from "~/hooks/useBackgroundResource";
import type { SerializeFrom } from "~/utils/remix";
import { STATUS_DATA_ROUTE } from "~/utils/urls";
import { useHasSqGroupExpired } from "./global-status-expiry";
import { useHasUnseenSqLikes } from "./global-status-likes-seen";
import { useGlobalStatusSounds } from "./global-status-sounds";
import type { GlobalStatus } from "./global-status-types";
import type { loader } from "./routes/api.status";

interface GlobalStatusContextValue {
	status: Accessor<GlobalStatus | null>;
}

const GlobalStatusContext = createContext<GlobalStatusContextValue>({
	status: () => null,
});

/**
 * Serves the user's current SendouQ/tournament status shown in the app header
 * and keeps it fresh push-first: the layout data seeds the first paint, then a
 * refetch of the status's own resource route whenever the server publishes
 * over the shared SSE connection that the user's status changed. The refetch
 * happens without jitter: a bracket-wide event (bracket start, swiss round
 * advance, check-in opening) reaches every participant at once, but the status
 * resolves mostly from in-memory activity so the burst is cheap, and those are
 * the moments the header is the call to action.
 */
export function GlobalStatusProvider(props: {
	user?: { id: number } | null;
	children: JSX.Element;
}) {
	const layoutData = useLayoutData();
	const { data, refresh } =
		useBackgroundResource<SerializeFrom<typeof loader>>(STATUS_DATA_ROUTE);

	const loggedIn = createMemo(() => Boolean(props.user));

	useEventStreamCatchUp({
		enabled: loggedIn,
		onCatchUp: () => void refresh(),
	});

	// the event carries no data on purpose: it only says that the user's
	// status changed server-side
	useServerEventListener((event) => {
		if (event.kind === "statusChanged") {
			void refresh();
		}
	});

	// the layout data covers the first paint; once the dedicated route has
	// answered it is the fresher source and always wins
	const resolvedStatus = createMemo((): GlobalStatus | null => {
		if (!loggedIn()) return null;

		const fetched = data();
		return fetched !== undefined
			? fetched.globalStatus
			: (layoutData.globalStatus() ?? null);
	});
	const hasUnseenLikes = useHasUnseenSqLikes(resolvedStatus);
	const hasExpired = useHasSqGroupExpired(resolvedStatus);
	useGlobalStatusSounds(resolvedStatus);

	const status = createMemo(() => {
		const current = resolvedStatus();
		return current
			? withClientState(current, {
					hasUnseenLikes: hasUnseenLikes(),
					hasExpired: hasExpired(),
				})
			: null;
	});

	return (
		<GlobalStatusContext value={{ status }}>
			{props.children}
		</GlobalStatusContext>
	);
}

/** A status given by hand instead of resolved from the server, for showing the indicator outside the app (the components showcase). */
export function GlobalStatusPreviewProvider(props: {
	status: GlobalStatus | null;
	children: JSX.Element;
}) {
	return (
		<GlobalStatusContext value={{ status: () => props.status }}>
			{props.children}
		</GlobalStatusContext>
	);
}

/** The user's current SendouQ/tournament status shown in the app header; `status` is an accessor. */
export function useGlobalStatus() {
	return useContext(GlobalStatusContext);
}

/** Folds in what only the browser knows: the likes seen on this device and the group's expiry passing. */
function withClientState(
	status: GlobalStatus,
	{
		hasUnseenLikes,
		hasExpired,
	}: { hasUnseenLikes: boolean; hasExpired: boolean },
): GlobalStatus {
	// an expired group has nothing to fill or to like anymore, only to refresh
	if (hasExpired) return { state: "SQ_EXPIRED", url: status.url };

	return { ...status, countNeedsAction: hasUnseenLikes };
}
