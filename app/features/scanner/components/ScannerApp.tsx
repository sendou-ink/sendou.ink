/**
 * The scanner's client tree: one container the views' container queries
 * key off, and the view switch. The live capture and a running VoD scan are
 * module singletons (live-session.ts, vod-scan.ts) mounted above this
 * switch, so moving between views never stops them; only leaving the page
 * cancels a scan, while a capture keeps running until Stop.
 */
import { createEffect, lazy, Match, onSettled, Switch } from "solid-js";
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
import { PastSessionView } from "./PastSessionView";
import styles from "./ScannerApp.module.css";
import { ScreenshotPage } from "./ScreenshotPage";
import { setUploadUser } from "./upload";
import { VodView } from "./VodView";
import { cancelVodScan } from "./vod-scan";

const MontageView =
	process.env.NODE_ENV === "development"
		? lazy(() => import("./MontageView"), { export: "MontageView" })
		: null;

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

	// ahead of its first use: a deploy during a long capture would take the chunk away
	onSettled(() => {
		void import("../capture/video-tools").catch(() => {});
	});

	// a file scan has no Cancel button: leaving the page is how it is stopped
	onSettled(() => () => {
		if (process.env.NODE_ENV === "development") {
			void import("./montage").then((montage) => montage.cancelMontageScan());
		}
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
				{MontageView ? (
					<Match when={view() === "montage"}>
						<MontageView />
					</Match>
				) : null}
			</Switch>
		</div>
	);
}
