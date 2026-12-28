import { createSignal, For, onSettled, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouSection } from "~/components/elements/Section";
import { Pause, Play, Radio, Send, Trash2 } from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import { eventsClient } from "~/features/events/events-client";
import type { ServerEvent } from "~/features/events/events-types";
import { presenceClient } from "~/features/presence/presence-client";
import {
	useOwnPresence,
	usePresence,
} from "~/features/presence/presence-hooks";
import type { PresenceStatus } from "~/features/presence/presence-types";
import { useExternalStore } from "~/hooks/useExternalStore";
import { postDev } from "../../core/dev-api";
import * as EventsRecorder from "../../core/EventsRecorder";
import type { DevApp } from "../../dev-tools-types";
import { DEV_EVENTS_URL } from "../../dev-tools-urls";
import { DevChip, DevDisclosure, DevStatusDot } from "../DevUi";
import { JsonTree } from "../JsonTree";
import styles from "./EventsApp.module.css";

export const eventsDevApp: DevApp = {
	id: "events",
	title: "Live events",
	description: "What the server pushes to this tab over its event stream",
	icon: () => <Radio />,
	badge: () => <EventsBadge />,
	size: "md",
	Component: EventsApp,
	install: EventsRecorder.install,
};

const TOPICS_REFRESH_MS = 1000;

const READY_STATE_TONE = {
	CONNECTED: "success",
	CONNECTING: "warning",
	CLOSED: "neutral",
} as const;

const PRESENCE_STATUS_TONE = {
	STREAMING: "accent",
	FREE_TO_PLAY: "info",
	ONLINE: "success",
	IDLE: "warning",
	OFFLINE: "neutral",
} as const;

type RecordedEntries = ReturnType<typeof EventsRecorder.getSnapshot>;

function EventsApp() {
	const user = useUser();
	const readyState = useReadyState();
	const recorded = useExternalStore(
		EventsRecorder.subscribe,
		EventsRecorder.getSnapshot,
		EventsRecorder.getSnapshot,
	);
	const topics = useTopics();
	const [frozen, setFrozen] = createSignal<RecordedEntries | null>(null);
	const [isPingSent, setIsPingSent] = createSignal(false);

	const entries = () => frozen() ?? recorded();

	const ping = async () => {
		await postDev(DEV_EVENTS_URL);
		setIsPingSent(true);
		window.setTimeout(() => setIsPingSent(false), 2000);
	};

	return (
		<div class="stack md">
			<SendouSection
				title="Connection"
				action={
					<SendouButton
						variant="outlined"
						size="small"
						icon={<Send />}
						isDisabled={!user()}
						title={
							user()
								? "The server sends a statusChanged event down your user channel"
								: "Log in first, logged out pages have no event stream"
						}
						onClick={ping}
					>
						{isPingSent() ? "Sent, watch below" : "Ping me"}
					</SendouButton>
				}
			>
				<div class="stack horizontal sm items-center">
					<DevChip tone={READY_STATE_TONE[readyState()]}>
						{readyState().toLowerCase()}
					</DevChip>
					{!user() ? (
						<span class="text-xs text-lighter">
							Logged out, so no event stream is opened
						</span>
					) : null}
				</div>
				<div class={styles.topics}>
					<span class="text-xs text-lighter">
						Subscribed topics (your user channel is always on):
					</span>
					<For
						each={topics()}
						fallback={<span class="text-xs text-lighter">none</span>}
					>
						{(topic) => <code>{topic}</code>}
					</For>
				</div>
			</SendouSection>

			{user() ? <PresenceSection /> : null}

			<SendouSection
				title="Received"
				action={
					<div class="stack horizontal xs">
						<SendouButton
							variant="outlined"
							size="small"
							icon={frozen() ? <Play /> : <Pause />}
							onClick={() => setFrozen(() => (frozen() ? null : recorded()))}
						>
							{frozen() ? "Resume" : "Pause"}
						</SendouButton>
						<SendouButton
							variant="outlined"
							size="small"
							icon={<Trash2 />}
							onClick={() => {
								EventsRecorder.clear();
								setFrozen(null);
							}}
						>
							Clear
						</SendouButton>
					</div>
				}
			>
				<p class="text-xs text-lighter">
					Recorded since the toolbar loaded, newest first
				</p>
				{entries().length === 0 ? (
					<p class="no-results">
						Nothing yet. Ping yourself or act in another tab.
					</p>
				) : null}
				<ol class={styles.list}>
					<For each={entries()}>
						{(entry) => (
							<li class={styles.entry}>
								<span class={styles.time}>{formatTime(entry.at)}</span>
								{entry.type === "connection" ? (
									<span class="text-xs text-lighter italic">
										Connection {entry.state.toLowerCase()}
									</span>
								) : (
									<DevDisclosure
										summary={
											<span class={styles.eventSummary}>
												<DevChip tone="accent">{entry.event.kind}</DevChip>
												<span class="truncate text-xs text-lighter">
													{describeEvent(entry.event)}
												</span>
											</span>
										}
									>
										<JsonTree value={entry.event} openDepth={2} />
									</DevDisclosure>
								)}
							</li>
						)}
					</For>
				</ol>
			</SendouSection>
		</div>
	);
}

function PresenceSection() {
	const own = useOwnPresence();
	const presence = useExternalStore(
		presenceClient.subscribe,
		presenceClient.getSnapshot,
		presenceClient.getSnapshot,
	);
	const watchedUserIds = () => [...presence().statuses.keys()];

	return (
		<SendouSection title="Presence">
			<div class={styles.topics}>
				<span class="text-xs text-lighter">You:</span>
				<Show
					when={own()}
					fallback={<span class="text-xs text-lighter">not told yet</span>}
				>
					{(told) => (
						<>
							<PresenceStatusChip status={told().status} />
							<span class="text-xs text-lighter">
								picked {told().choice.toLowerCase().replaceAll("_", " ")}
							</span>
						</>
					)}
				</Show>
			</div>
			<div class={styles.topics}>
				<span class="text-xs text-lighter">Watched users:</span>
				<For
					each={watchedUserIds()}
					fallback={<span class="text-xs text-lighter">none</span>}
				>
					{(userId) => <WatchedUser userId={userId} />}
				</For>
			</div>
		</SendouSection>
	);
}

function WatchedUser(props: { userId: number }) {
	const status = usePresence(() => props.userId);

	return (
		<span class="stack horizontal xs items-center">
			<code>#{props.userId}</code>
			<Show when={status()}>
				{(known) => <PresenceStatusChip status={known()} />}
			</Show>
		</span>
	);
}

function PresenceStatusChip(props: { status: PresenceStatus }) {
	return (
		<DevChip tone={PRESENCE_STATUS_TONE[props.status]}>
			{props.status.toLowerCase().replaceAll("_", " ")}
		</DevChip>
	);
}

function useReadyState() {
	return useExternalStore(
		eventsClient.subscribeToReadyState,
		eventsClient.getReadyState,
		eventsClient.getReadyState,
	);
}

function useTopics() {
	const [topics, setTopics] = createSignal(eventsClient.getTopics());

	// the client has no topic change listener, a cheap poll while the window is open
	onSettled(() => {
		const interval = window.setInterval(() => {
			const next = eventsClient.getTopics();
			setTopics((current) => (current.join() === next.join() ? current : next));
		}, TOPICS_REFRESH_MS);
		return () => window.clearInterval(interval);
	});

	return topics;
}

function describeEvent(event: ServerEvent) {
	switch (event.kind) {
		case "chatMessage":
			return `room ${event.roomId}: ${event.message.contents ?? ""}`;
		case "revalidate":
			return event.scope ? JSON.stringify(event.scope) : "whole page";
		case "voicePresence":
			return `room ${event.roomId}, ${event.userIds.length} in call`;
		case "presenceChanged":
			return `user ${event.userId}: ${event.status.toLowerCase()}`;
		default:
			return "";
	}
}

function formatTime(at: number) {
	const seconds = (at - performance.timeOrigin) / 1000;

	return `+${seconds.toFixed(1)}s`;
}

function EventsBadge() {
	const user = useUser();
	const readyState = useReadyState();

	return (
		// logged out pages have no event stream to be connected
		<Show when={user()}>
			<DevStatusDot
				tone={READY_STATE_TONE[readyState()]}
				title={`Event stream: ${readyState().toLowerCase()}`}
			/>
		</Show>
	);
}
