/** A past live session: date, range and numbers over the shared SessionView, with Delete session. */

import { Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Trash2 } from "~/components/icons/lucide";
import { LocaleTimeRange } from "~/components/LocaleTimeRange";
import { useUser } from "~/features/auth/core/user";
import {
	useSearchParam,
	useSearchParamsTyped,
} from "~/modules/search-params/hooks";
import { hoursToMilliseconds } from "~/utils/dates";
import { SESSION_MAX_AGE_MS } from "../core/sessions";
import { scannerSearchParams } from "../scanner-search-params";
import { deleteCompactedSessions } from "../store/compacted-matches";
import { deleteEvents, loadEventFrame } from "../store/events";
import { useClips } from "./clips-feed";
import { ExportMenu } from "./ExportMenu";
import {
	findSession,
	type LiveSession,
	refreshFeed,
	sessionClips,
	useFeed,
} from "./events-feed";
import { utcDay } from "./format";
import { NotFound } from "./NotFound";
import styles from "./PastSessionView.module.css";
import { SessionHeader } from "./SessionHeader";
import { SessionView } from "./SessionView";
import { sessionLabel } from "./SettingsPopover";
import { matchContaining } from "./sendou-ingest";
import type { ScanEvent } from "./session-data";
import { sendCompacted, sendLive } from "./upload";

export function PastSessionView() {
	const [id] = useSearchParam(scannerSearchParams, "id");
	const [, setParams] = useSearchParamsTyped(scannerSearchParams);
	const feed = useFeed();
	const clips = useClips();
	const user = useUser();

	const currentSession = () => {
		const sessionId = id();
		return sessionId === null ? null : (findSession(feed(), sessionId) ?? null);
	};

	const remove = async (removed: LiveSession) => {
		if (removed.compacted) {
			await deleteCompactedSessions([removed.key]);
		} else {
			await deleteEvents(
				removed.events
					.map((event) => event.id)
					.filter((eventId): eventId is number => eventId !== undefined),
			);
		}
		refreshFeed(removed.key);
		setParams({ view: "home" });
	};

	return (
		<Show
			when={currentSession()}
			fallback={
				feed().loaded ? (
					<NotFound>
						This session is gone — sessions are kept for{" "}
						{SESSION_MAX_AGE_MS / hoursToMilliseconds(24)} days.
					</NotFound>
				) : null
			}
		>
			{(session) => (
				<SessionView
					kind="session"
					built={session().built}
					events={session().events}
					originT={session().originT}
					clips={sessionClips(feed(), session(), clips())}
					clipsTitle="Clips"
					running={false}
					canUpload={Boolean(user())}
					onUpload={(built) => {
						const eventId = built.sources[0]?.id;
						if (eventId === undefined) return;
						void (session().compacted ? sendCompacted : sendLive)(
							matchContaining(eventId),
							session().key,
						);
					}}
					getFrame={frameLoader}
					emptyText="No games were read in this session."
					header={(info) => (
						<SessionHeader
							actions={
								<>
									<ExportMenu
										built={info.built}
										events={session().compacted ? null : session().events}
										source={{
											label: sessionLabel(session().startedAt),
											originT: session().originT,
										}}
										clipsByMatch={info.clipsByMatch}
										fileBase={`scanner-${utcDay(session().startedAt)}`}
									/>
									<FormWithConfirm
										dialogHeading="Delete this session?"
										description="Its games and frames are removed from this browser. Clips stay in the clip history."
										onConfirm={() => void remove(session())}
									>
										<SendouButton
											size="small"
											variant="destructive"
											icon={<Trash2 />}
										>
											Delete session
										</SendouButton>
									</FormWithConfirm>
								</>
							}
						>
							<div class={styles.title}>
								<LocaleTimeRange
									from={Temporal.Instant.fromEpochMilliseconds(
										session().startedAt,
									)}
									to={Temporal.Instant.fromEpochMilliseconds(session().endedAt)}
									options={{ dateStyle: "medium", timeStyle: "short" }}
									inline
								/>
								{info.summaryLine ? (
									<span class={styles.summary}> · {info.summaryLine}</span>
								) : null}
							</div>
						</SessionHeader>
					)}
				/>
			)}
		</Show>
	);
}

function frameLoader(event: ScanEvent) {
	return event.hasFrame && event.id !== undefined
		? () => loadEventFrame(event.id!)
		: undefined;
}
