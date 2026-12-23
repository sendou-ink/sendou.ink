import type { JSX } from "@solidjs/web";
import {
	type Accessor,
	createContext,
	createEffect,
	createMemo,
	onSettled,
	useContext,
} from "solid-js";
import { useUser } from "~/features/auth/core/user";
import { useCaptureHoldsPage } from "~/features/scanner/scanner-activity";
import { useVoiceSnapshot } from "~/features/voice/voice-hooks";
import { useBackgroundResource } from "~/hooks/useBackgroundResource";
import { useReloadOnNewDeploy } from "~/hooks/useReloadOnNewDeploy";
import { LAYOUT_DATA_ROUTE } from "~/utils/urls";
import type { LayoutData } from "./api/root-queries";

const TEN_MINUTES = 10 * 60 * 1000;
const ONE_MINUTE = 60 * 1000;

/** The fields of {@link LayoutData} as accessors, `undefined` outside the provider (e.g. a component test). */
interface LayoutDataContextValue {
	/** `null` when the server has no session. */
	loggedInUserId: Accessor<LayoutData["loggedInUserId"] | undefined>;
	sidebar: Accessor<LayoutData["sidebar"] | undefined>;
	globalStatus: Accessor<LayoutData["globalStatus"] | undefined>;
	buildCommit: Accessor<LayoutData["buildCommit"] | undefined>;
	/** Refetches the app shell data, without touching the page's own queries. Resolves once it has landed (or failed, keeping the last data). */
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
 * App shell data that goes stale while a page sits open: from the `layoutData` query first, then a polled
 * resource route, whose requests in flight hold up no navigation (see `useBackgroundResource`).
 */
export function LayoutDataProvider(props: {
	data: LayoutData;
	children: JSX.Element;
}) {
	const {
		data: polledData,
		isLoading,
		refresh,
	} = useBackgroundResource<LayoutData>(LAYOUT_DATA_ROUTE);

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

	const user = useUser();
	const newest = useNewestOf(() => props.data, polledData);
	const voice = useVoiceSnapshot();
	const captureHoldsPage = useCaptureHoldsPage();

	useReloadOnNewDeploy(() => newest().buildCommit, {
		canReload: () => !voice().call && !captureHoldsPage(),
	});
	useReloadOnStaleAuth({
		clientUserId: () => user()?.id,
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

/** App shell data, fresher than the `layoutData` query whenever a poll has landed since. Its fields are accessors. */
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

/** Whichever arrived last; neither the query (which mutations refresh) nor the poll is reliably the newer one. */
function useNewestOf(
	queriedData: Accessor<LayoutData>,
	polledData: Accessor<LayoutData | undefined>,
): Accessor<LayoutData> {
	const tracked = createMemo<{
		queried: LayoutData;
		polled: LayoutData | undefined;
		newest: "queried" | "polled";
	}>((previous) => {
		const queried = queriedData();
		const polled = polledData();

		return {
			queried,
			polled,
			newest:
				previous && polled !== previous.polled
					? "polled"
					: previous && queried === previous.queried
						? previous.newest
						: "queried",
		};
	});

	return () => {
		const { newest, queried, polled } = tracked();

		return newest === "polled" && polled ? polled : queried;
	};
}
