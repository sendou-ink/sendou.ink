import * as React from "react";
import { useCaptureHoldsPage } from "~/features/scanner/scanner-activity";
import { useVoiceSnapshot } from "~/features/voice/voice-hooks";
import { useBackgroundResource } from "~/hooks/useBackgroundResource";
import { useReloadOnNewDeploy } from "~/hooks/useReloadOnNewDeploy";
import type { RootLoaderData } from "~/root";
import type { SerializeFrom } from "~/utils/remix";
import { LAYOUT_DATA_ROUTE } from "~/utils/urls";
import type { loader } from "./routes/api.layout";

const TEN_MINUTES = 10 * 60 * 1000;
const ONE_MINUTE = 60 * 1000;

interface LayoutData {
	/** `null` when the server has no session, `undefined` when it has not said. */
	loggedInUserId?: number | null;
	sidebar?: RootLoaderData["sidebar"];
	globalStatus?: RootLoaderData["globalStatus"];
	buildCommit?: string;
}

interface LayoutDataContextValue extends LayoutData {
	/** Refetches the app shell data, without touching the page's own loaders. */
	refresh: () => void;
}

const LayoutDataContext = React.createContext<LayoutDataContextValue>({
	refresh: () => {},
});

/**
 * App shell data that goes stale while a page sits open: from the root loader first, then a polled
 * resource route, so pages with expensive loaders are not refetched just to refresh the sidebar.
 */
export function LayoutDataProvider({
	data,
	children,
}: {
	data?: RootLoaderData;
	children: React.ReactNode;
}) {
	const {
		data: polledData,
		isLoading,
		refresh,
	} = useBackgroundResource<SerializeFrom<typeof loader>>(LAYOUT_DATA_ROUTE);

	const lastRefreshedAtRef = React.useRef(0);

	React.useEffect(() => {
		const loadIfIdle = () => {
			if (isLoading()) return;
			// alt-tabbing back is not worth a full app shell rebuild if one just happened
			if (Date.now() - lastRefreshedAtRef.current < ONE_MINUTE) return;

			lastRefreshedAtRef.current = Date.now();
			void refresh();
		};

		const handleVisibilityChange = () => {
			if (document.visibilityState === "visible") {
				loadIfIdle();
			}
		};

		document.addEventListener("visibilitychange", handleVisibilityChange);
		const interval = setInterval(loadIfIdle, TEN_MINUTES);

		return () => {
			document.removeEventListener("visibilitychange", handleVisibilityChange);
			clearInterval(interval);
		};
	}, [refresh, isLoading]);

	const newest = useNewestOf(data, polledData);
	const { call } = useVoiceSnapshot();
	const captureHoldsPage = useCaptureHoldsPage();

	useReloadOnNewDeploy(newest.buildCommit ?? "", {
		canReload: !call && !captureHoldsPage,
	});
	useReloadOnStaleAuth({
		clientUserId: data?.user?.id,
		serverUserId: newest.loggedInUserId,
		canReload: !captureHoldsPage,
	});

	const value: LayoutDataContextValue = {
		...newest,
		refresh,
	};

	return (
		<LayoutDataContext.Provider value={value}>
			{children}
		</LayoutDataContext.Provider>
	);
}

/** App shell data, fresher than the root loader whenever a poll has landed since. */
export function useLayoutData() {
	return React.useContext(LayoutDataContext);
}

function useReloadOnStaleAuth({
	clientUserId,
	serverUserId,
	canReload,
}: {
	clientUserId: number | undefined;
	serverUserId: number | null | undefined;
	canReload: boolean;
}) {
	React.useEffect(() => {
		if (!canReload) return;
		if (typeof clientUserId !== "number") return;
		// undefined = the server has not weighed in yet, only null means logged out
		if (serverUserId === undefined || serverUserId === clientUserId) return;

		window.location.reload();
	}, [clientUserId, serverUserId, canReload]);
}

/** Whichever arrived last; neither the root loader nor the poll is reliably the newer one. */
function useNewestOf(
	rootData: RootLoaderData | undefined,
	polledData: LayoutData | undefined,
): LayoutData {
	const [tracked, setTracked] = React.useState<{
		rootData: RootLoaderData | undefined;
		polledData: LayoutData | undefined;
		newest: "root" | "polled";
	}>({ rootData, polledData, newest: "root" });

	let newest = tracked.newest;
	if (rootData !== tracked.rootData || polledData !== tracked.polledData) {
		newest = polledData !== tracked.polledData ? "polled" : "root";
		setTracked({ rootData, polledData, newest });
	}

	if (newest === "polled" && polledData) return polledData;

	return rootData ?? {};
}
