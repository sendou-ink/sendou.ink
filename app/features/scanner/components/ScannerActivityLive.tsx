/**
 * The header's scanner panel fed by the real capture. Loaded lazily by the
 * header the first time its popover opens: this is what pulls the capture's
 * code in on pages other than the scanner's own.
 */
import { useLocation } from "@solidjs/router";
import { createMemo } from "solid-js";
import { reportPageView } from "~/features/analytics/usePageViewReporting";
import { useUser } from "~/features/auth/core/user";
import { SCANNER_PAGE } from "~/utils/urls";
import type { ScannerActivityState } from "../scanner-activity";
import { useBroadcastLink } from "./broadcast-link";
import { useClips } from "./clips-feed";
import {
	currentSession,
	isReadingGame,
	sessionClips,
	useFeed,
} from "./events-feed";
import {
	settleClipStore,
	startCapture,
	stopCapture,
	useLiveSession,
} from "./live-session";
import { ScannerActivityPanel } from "./ScannerActivityPanel";
import { aggregateSendStatus } from "./sendou-ingest";
import { setUploadUser } from "./upload";

export function ScannerActivityLive() {
	const live = useLiveSession();
	const feed = useFeed();
	const clips = useClips();
	const user = useUser();
	const broadcastLink = useBroadcastLink();
	const location = useLocation();

	const activity = createMemo((): ScannerActivityState => {
		const session = live().status === "running" ? currentSession(feed()) : null;
		const built = session?.built ?? [];
		const sendStates = built.map(
			(match) => aggregateSendStatus(match.sources)?.state,
		);
		const newest = built.at(-1);
		const isReading = isReadingGame(session);
		const latestScore = newest?.match.objective?.samples.findLast(
			(sample) => sample.score[0] !== null && sample.score[1] !== null,
		)?.score as [number, number] | undefined;
		const target = broadcastLink().target;

		return {
			status: live().status,
			error: live().error,
			since: live().since,
			sourceName: live().stream?.getVideoTracks()[0]?.label || null,
			stream: live().stream,
			game:
				isReading && newest
					? {
							mode: newest.match.mode,
							stageId: newest.match.stage,
							score: latestScore ?? null,
						}
					: null,
			uploadingCount: sendStates.filter((state) => state === "sending").length,
			stats:
				live().status === "running"
					? {
							games: built.length,
							uploaded: sendStates.filter(
								(state) => state === "sent" || state === "unlinked",
							).length,
							clips: sessionClips(feed(), session, clips()).filter(
								(clip) => clip.bucket === "session",
							).length,
						}
					: null,
			broadcast: target
				? {
						tournamentId: target.tournamentId,
						slug: target.slug,
						error: broadcastLink().error,
					}
				: null,
		};
	});

	return (
		<ScannerActivityPanel
			activity={activity()}
			actions={{
				start: () => {
					// the capture uploads as the user, which the scanner page otherwise tells it
					const currentUser = user();
					setUploadUser(currentUser ? { id: currentUser.id } : null);
					settleClipStore();
					void startCapture();
					if (location.pathname !== SCANNER_PAGE) reportPageView(SCANNER_PAGE);
				},
				stop: stopCapture,
			}}
		/>
	);
}
