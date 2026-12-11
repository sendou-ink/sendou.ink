// twin-of: ScannerApp.tsx@8af0bfa058c3
/**
 * The scanner's client tree: one container the views' container queries
 * key off, and the view switch. The live capture and a running VoD scan are
 * module singletons (live-session.ts, vod-scan.ts) mounted above this
 * switch, so moving between views never stops them; only leaving the page
 * cancels a scan, while a capture keeps running until Stop.
 */
import { createEffect, Match, onSettled, Switch } from "solid-js";
import { useUser } from "~/features/auth/core/user";
import { useSearchParam } from "~/modules/search-params/hooks";
import { scannerSearchParams } from "../scanner-search-params";
import { ClipsView } from "./ClipsView";
import { CoachView } from "./CoachView";
import { LandingView } from "./LandingView";
import { LiveView } from "./LiveView";
import {
	retryUploadsWhileOpen,
	settleClipStore,
	useLiveSession,
} from "./live-session";
import { MontageView } from "./MontageView";
import { cancelMontageScan } from "./montage";
import { PastSessionView } from "./PastSessionView";
import styles from "./ScannerApp.module.css";
import { ScreenshotPage } from "./ScreenshotPage";
import { setUploadUser } from "./upload";
import { VodView } from "./VodView";
import { cancelVodScan } from "./vod-scan";

export function ScannerApp() {
	const [view] = useSearchParam(scannerSearchParams, "view");
	const user = useUser();
	const live = useLiveSession();

	// the controllers run outside Solid and need the login to decide on uploads
	createEffect(
		() => user()?.id,
		(userId) => {
			setUploadUser(userId !== undefined ? { id: userId } : null);
		},
	);

	onSettled(() => retryUploadsWhileOpen());

	onSettled(() => settleClipStore());

	// a file scan has no Cancel button: leaving the page is how it is stopped
	onSettled(() => () => {
		cancelMontageScan();
		cancelVodScan();
	});

	const capturing = () =>
		live().status === "running" || live().status === "starting";

	return (
		<div class={styles.app}>
			<Switch fallback={<LandingView />}>
				<Match when={view() === "live" && capturing()}>
					<LiveView />
				</Match>
				<Match when={view() === "session"}>
					<PastSessionView />
				</Match>
				<Match when={view() === "vod"}>
					<VodView />
				</Match>
				<Match when={view() === "coach"}>
					<CoachView />
				</Match>
				<Match when={view() === "clips"}>
					<ClipsView />
				</Match>
				<Match when={view() === "debug"}>
					<ScreenshotPage />
				</Match>
				<Match
					when={view() === "montage" && process.env.NODE_ENV === "development"}
				>
					<MontageView />
				</Match>
			</Switch>
		</div>
	);
}
