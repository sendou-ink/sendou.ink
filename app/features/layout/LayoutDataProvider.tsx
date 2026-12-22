import type { JSX } from "@solidjs/web";
import {
	type Accessor,
	createContext,
	createEffect,
	createMemo,
	deep,
	onSettled,
	useContext,
} from "solid-js";
import { useCaptureHoldsPage } from "~/features/scanner/scanner-activity";
import { useVoiceSnapshot } from "~/features/voice/voice-hooks";
import { useBackgroundResource } from "~/hooks/useBackgroundResource";
import { useReloadOnNewDeploy } from "~/hooks/useReloadOnNewDeploy";
import type { RootLoaderData } from "~/root-loader.server";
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

/** The fields of {@link LayoutData} as accessors. */
interface LayoutDataContextValue {
	loggedInUserId: Accessor<LayoutData["loggedInUserId"]>;
	sidebar: Accessor<LayoutData["sidebar"]>;
	globalStatus: Accessor<LayoutData["globalStatus"]>;
	buildCommit: Accessor<LayoutData["buildCommit"]>;
	/** Refetches the app shell data, without touching the page's own loaders. Resolves once it has landed (or failed, keeping the last data). */
	refresh: () => Promise<void>;
}

const LayoutDataContext = createContext<LayoutDataContextValue>({
	loggedInUserId: () => undefined,
	sidebar: () => undefined,
	globalStatus: () => undefined,
	buildCommit: () => undefined,
	refresh: async () => {},
});

/**
 * App shell data that goes stale while a page sits open: from the root loader first, then a polled
 * resource route, so pages with expensive loaders are not refetched just to refresh the sidebar.
 */
export function LayoutDataProvider(props: {
	data?: RootLoaderData;
	children: JSX.Element;
}) {
	const {
		data: polledData,
		isLoading,
		refresh,
	} = useBackgroundResource<SerializeFrom<typeof loader>>(LAYOUT_DATA_ROUTE);

	let lastRefreshedAt = 0;

	onSettled(() => {
		const loadIfIdle = () => {
			if (isLoading()) return;
			// alt-tabbing back is not worth a full app shell rebuild if one just happened
			if (Date.now() - lastRefreshedAt < ONE_MINUTE) return;

			lastRefreshedAt = Date.now();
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
	});

	const newest = useNewestOf(() => props.data, polledData);
	const voice = useVoiceSnapshot();
	const captureHoldsPage = useCaptureHoldsPage();

	useReloadOnNewDeploy(() => newest().buildCommit ?? "", {
		canReload: () => !voice().call && !captureHoldsPage(),
	});
	useReloadOnStaleAuth({
		clientUserId: () => props.data?.user?.id,
		serverUserId: () => newest().loggedInUserId,
		canReload: () => !captureHoldsPage(),
	});

	const value: LayoutDataContextValue = {
		loggedInUserId: () => newest().loggedInUserId,
		sidebar: () => newest().sidebar,
		globalStatus: () => newest().globalStatus,
		buildCommit: () => newest().buildCommit,
		refresh,
	};

	return <LayoutDataContext value={value}>{props.children}</LayoutDataContext>;
}

/** App shell data, fresher than the root loader whenever a poll has landed since. Its fields are accessors. */
export function useLayoutData() {
	return useContext(LayoutDataContext);
}

function useReloadOnStaleAuth(args: {
	clientUserId: Accessor<number | undefined>;
	serverUserId: Accessor<number | null | undefined>;
	canReload: Accessor<boolean>;
}) {
	createEffect(
		() => ({
			clientUserId: args.clientUserId(),
			serverUserId: args.serverUserId(),
			canReload: args.canReload(),
		}),
		({ clientUserId, serverUserId, canReload }) => {
			if (!canReload) return;
			if (typeof clientUserId !== "number") return;
			// undefined = the server has not weighed in yet, only null means logged out
			if (serverUserId === undefined || serverUserId === clientUserId) return;

			window.location.reload();
		},
	);
}

/** Whichever arrived last; neither the root loader nor the poll is reliably the newer one. */
function useNewestOf(
	rootData: Accessor<RootLoaderData | undefined>,
	polledData: Accessor<LayoutData | undefined>,
): Accessor<LayoutData> {
	// a new object whenever a root revalidation changed any of the layout fields
	const rootLayoutData = createMemo((): LayoutData | undefined => {
		const data = rootData();
		if (!data) return undefined;

		return {
			loggedInUserId: data.loggedInUserId,
			sidebar: deep(data.sidebar),
			globalStatus: deep(data.globalStatus),
			buildCommit: data.buildCommit,
		};
	});

	const tracked = createMemo<{
		rootData: LayoutData | undefined;
		polledData: LayoutData | undefined;
		newest: "root" | "polled";
	}>((previous) => {
		const root = rootLayoutData();
		const polled = polledData();
		if (!previous)
			return { rootData: root, polledData: polled, newest: "root" };
		if (root === previous.rootData && polled === previous.polledData) {
			return previous;
		}

		return {
			rootData: root,
			polledData: polled,
			newest: polled !== previous.polledData ? "polled" : "root",
		};
	});

	return () => {
		const { newest, polledData: polled } = tracked();
		if (newest === "polled" && polled) return polled;

		return rootData() ?? {};
	};
}
