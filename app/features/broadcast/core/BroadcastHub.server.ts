import * as EventBus from "~/features/events/core/EventBus.server";
import { tournamentChannel } from "~/features/tournament-bracket/tournament-bracket-utils";
import { isDeepEqual } from "~/utils/deep-equal";
import { GIT_COMMIT } from "~/utils/git-commit";
import { logger } from "~/utils/logger";
import * as BroadcastRepository from "../BroadcastRepository.server";
import { BROADCAST_STATE_VERSION } from "../broadcast-constants";
import type {
	BroadcastGameSignal,
	BroadcastHealth,
	BroadcastKey,
	BroadcastObsAudio,
	BroadcastPeer,
	BroadcastSessionDescription,
	BroadcastState,
	BroadcastStreamMessage,
	BroadcastStreamRole,
} from "../broadcast-types";
import { viewState } from "../broadcast-utils";
import type * as BroadcastSnapshot from "./BroadcastSnapshot.server";
import * as Producer from "./Producer";

// one event often comes with others (a report also ends the set and advances the bracket)
const REBUILD_DEBOUNCE_MS = 250;
// timers can fire a little early
const AUTO_TAKE_TOLERANCE_MS = 50;
// an automatic Take due as the server went down still goes on air once it's back, if it's back this soon
const RESTART_CATCH_UP_MS = 2 * 60_000;
const BUILD_RETRY_BASE_MS = 1_000;
const BUILD_RETRY_MAX_MS = 10_000;
// heals a state that missed an event, e.g. one published while a build was failing
const SAFETY_REBUILD_INTERVAL_MS = 45_000;

type HubKey = BroadcastKey;

/**
 * What a scene set registers into the hub: how it builds a broadcast's state and how its producer moves between its
 * scenes. Every broadcast shows one scene set, passed along with its key.
 */
export interface Layout<State extends BroadcastState = BroadcastState> {
	producer: Producer.Rules<State["live"]>;
	/** Freshly built state of the broadcast, `null` when the tournament has no broadcast by the key. */
	build: (key: HubKey) => Promise<BroadcastSnapshot.Built<State> | null>;
}

interface Client {
	role: BroadcastStreamRole;
	/** Gets a serialized {@link BroadcastStreamMessage}. */
	send: (message: string) => void;
	close: () => void;
	/** Id of the user's OBS URL it connected through (or a scanner follows), `null` for a producer's own connection. */
	programId: number | null;
	peerId: string;
	token: string;
	/** A producer's dashboard, which sends the overlays replay clips over WebRTC. Peers signal only to the other kind. */
	isClipSender: boolean;
}

interface Hub extends HubKey {
	layout: Layout;
	clients: Set<Client>;
	snapshot: BroadcastSnapshot.Snapshot | null;
	lastSentMessage: string | null;
	eventChannels: string[];
	stop: AbortController;
	resubscribe: AbortController;
	rebuildTimer: ReturnType<typeof setTimeout> | null;
	/** Puts the staged item on air once the live scene has run its length, see `Producer.autoTakeAt`. */
	autoTakeTimer: ReturnType<typeof setTimeout> | null;
	/** The automatic Take {@link Hub.autoTakeTimer} is timed for. */
	armedAutoTake: ArmedAutoTake | null;
	/**
	 * Automatic Takes that came due in this window still go on air, see `Producer.isAutoTakeLapsed`: a hub created as
	 * the server started catches up on one that came due while it restarted, on its first schedule only.
	 */
	catchUp: CatchUp | null;
	/** Retries a failed build, the clients keeping the last state meanwhile. */
	retryTimer: ReturnType<typeof setTimeout> | null;
	/** Rebuilds the state once it goes stale by itself (see `BroadcastSnapshot.Built.staleAt`), or every so often anyway. */
	staleTimer: ReturnType<typeof setTimeout> | null;
	failedBuildCount: number;
	isBuilding: boolean;
	isDirty: boolean;
}

type CatchUp = NonNullable<
	Parameters<typeof Producer.isAutoTakeLapsed>[1]["catchUp"]
>;

interface ArmedAutoTake {
	takeId: number;
	takeAt: number;
	catchUp: CatchUp | null;
}

/** A connection through a user's OBS URL that isn't pointed at a broadcast, waiting for it to be. */
type StandbyClient = Pick<Client, "send" | "close"> & { programId: number };

declare global {
	var __broadcastHubs: Map<string, Hub> | undefined;
	var __broadcastStandbyClients: Set<StandbyClient> | undefined;
}

// on globalThis so the hubs of the code the dev server evaluated before this are found and retired: they keep
// running that code, its clients reconnect to hubs running this
globalThis.__broadcastHubs ??= new Map();
globalThis.__broadcastStandbyClients ??= new Set();
const hubs = globalThis.__broadcastHubs;
/**
 * When the server started, catching up on an automatic Take that came due as it restarted. The dev server evaluating
 * changed code counts too, its hubs' clients reconnecting as after a restart.
 * @internal
 */
export const startedAt = Temporal.Now.instant().epochMilliseconds;
const standbyClients = globalThis.__broadcastStandbyClients;
const RECONNECT_MESSAGE = JSON.stringify({
	kind: "reconnect",
} satisfies BroadcastStreamMessage);
const GONE_MESSAGE = JSON.stringify({
	kind: "gone",
} satisfies BroadcastStreamMessage);
for (const hub of hubs.values()) {
	hub.stop.abort();
	for (const client of hub.clients) {
		client.send(RECONNECT_MESSAGE);
	}
}
hubs.clear();
for (const client of standbyClients) {
	client.send(RECONNECT_MESSAGE);
}
standbyClients.clear();

/**
 * Connects a client to the broadcast: it gets the current state right away (once built) and every change after,
 * until the signal aborts. One hub per broadcast rebuilds the state on the tournament's events and fans it out
 * to all clients.
 */
export function connect<State extends BroadcastState>({
	layout,
	role,
	send,
	close,
	signal,
	isClipSender,
	programId,
	...key
}: HubKey & {
	layout: Layout<State>;
	role: BroadcastStreamRole;
	send: Client["send"];
	close: Client["close"];
	signal: AbortSignal;
	isClipSender: boolean;
	programId: Client["programId"];
}) {
	if (signal.aborted) return;

	let hub = hubs.get(hubId(key));
	if (!hub) {
		hub = createHub({ ...key, layout });
		hubs.set(hubId(key), hub);
		void subscribeToTournamentEvents(hub);
		void rebuild(hub);
	}

	const client: Client = {
		role,
		send,
		close,
		programId,
		peerId: crypto.randomUUID(),
		token: crypto.randomUUID(),
		isClipSender,
	};
	send(
		JSON.stringify({
			kind: "hello",
			peer: { id: client.peerId, token: client.token },
			now: Temporal.Now.instant().epochMilliseconds,
			broadcast: { tournamentId: key.tournamentId, slug: key.slug },
			v: BROADCAST_STATE_VERSION,
			build: GIT_COMMIT,
		} satisfies BroadcastStreamMessage),
	);
	hub.clients.add(client);
	signal.addEventListener("abort", () => disconnect(hub, client), {
		once: true,
	});
	publishPeers(hub);

	if (hub.snapshot && !publish(hub)) {
		send(serialize(withHealth(hub, hub.snapshot)));
	}
}

/**
 * Passes a WebRTC session description from the client the token belongs to on to the peer, when one of them is a
 * clip sender and the other is not. Returns whether it was passed on.
 */
export function relaySignal({
	token,
	to,
	description,
	...key
}: HubKey & {
	token: string;
	to: string;
	description: BroadcastSessionDescription;
}) {
	const hub = hubs.get(hubId(key));
	if (!hub) return false;

	const clients = Array.from(hub.clients);
	const from = clients.find((client) => client.token === token);
	const target = clients.find((client) => client.peerId === to);
	if (!from || !target || from.isClipSender === target.isClipSender) {
		return false;
	}

	target.send(
		JSON.stringify({
			kind: "signal",
			from: from.peerId,
			description,
		} satisfies BroadcastStreamMessage),
	);

	return true;
}

/** Keeps a connection through a user's OBS URL while it isn't pointed at a broadcast, see {@link reconnectProgram}. */
export function connectStandby({
	signal,
	...client
}: StandbyClient & { signal: AbortSignal }) {
	if (signal.aborted) return;

	client.send(
		JSON.stringify({
			kind: "hello",
			peer: { id: crypto.randomUUID(), token: crypto.randomUUID() },
			now: Temporal.Now.instant().epochMilliseconds,
			broadcast: null,
			v: BROADCAST_STATE_VERSION,
			build: GIT_COMMIT,
		} satisfies BroadcastStreamMessage),
	);
	standbyClients.add(client);
	signal.addEventListener("abort", () => standbyClients.delete(client), {
		once: true,
	});
}

/**
 * Tells the pages connected through a user's OBS URL to connect again, e.g. after it was pointed at another broadcast,
 * which their new connection shows. Ones already showing the broadcast of `except` are left as they are.
 */
export function reconnectProgram({
	programId,
	except,
}: {
	programId: number;
	except?: HubKey;
}) {
	for (const client of programClients(programId)) {
		if (except && client.hub === hubs.get(hubId(except))) continue;

		client.send(RECONNECT_MESSAGE);
	}
}

export function sendObsAudio({
	programId,
	obsAudio,
}: {
	programId: number;
	obsAudio: BroadcastObsAudio | null;
}) {
	const message = JSON.stringify({
		kind: "obsAudio",
		obsAudio,
	} satisfies BroadcastStreamMessage);

	for (const client of programClients(programId)) {
		client.send(message);
	}
}

/** Blanks the overlays connected through a user's OBS URL and closes their connections, e.g. after its key was regenerated. */
export function closeProgram(programId: number) {
	for (const client of programClients(programId)) {
		client.send(GONE_MESSAGE);
		client.close();
	}
}

/** Rebuilds the broadcast's state for its clients, e.g. after the producer changed it. */
export function refresh(key: HubKey) {
	const hub = hubs.get(hubId(key));
	if (!hub) return;

	void rebuild(hub);
}

/** Rebuilds the state of every broadcast of the tournament, e.g. after its stream queues changed. */
export function refreshTournament(tournamentId: number) {
	for (const hub of hubs.values()) {
		if (hub.tournamentId === tournamentId) void rebuild(hub);
	}
}

/** Applies what the scanner saw to the broadcast, see `Producer.applyGameSignal`. */
export async function applyGameSignal<State extends BroadcastState>({
	layout,
	signal,
	...key
}: HubKey & { layout: Layout<State>; signal: BroadcastGameSignal }) {
	const built = await layout.build(key);
	if (!built) return;

	const isChanged = await BroadcastRepository.updateProducer({
		tournamentId: key.tournamentId,
		channel: built.channel,
		rules: layout.producer,
		change: (state) =>
			Producer.applyGameSignal(layout.producer, state, {
				signal,
				liveResults: reportedResults(built.snapshot),
				onAirResults: reportedResults(viewState(built.snapshot, "live")),
				now: Temporal.Now.instant().epochMilliseconds,
			}),
	});

	if (isChanged) refresh(key);
}

/** Freshly built state of the broadcast with its current connection counts, `null` when the tournament has no broadcast by the key. */
export async function buildState<State extends BroadcastState>({
	layout,
	...key
}: HubKey & { layout: Layout<State> }) {
	const built = await layout.build(key);
	if (!built) return null;

	const state = { ...built.snapshot, health: health(key) } as State;

	return { state, channel: built.channel };
}

function health(key: HubKey): BroadcastHealth {
	const hub = hubs.get(hubId(key));
	if (!hub) return { sources: 0, scanners: 0 };

	return healthOf(hub);
}

function* programClients(
	programId: number,
): Generator<StandbyClient & { hub: Hub | null }> {
	for (const hub of hubs.values()) {
		for (const client of hub.clients) {
			if (client.programId === programId) {
				yield { send: client.send, close: client.close, programId, hub };
			}
		}
	}
	for (const client of standbyClients) {
		if (client.programId === programId) yield { ...client, hub: null };
	}
}

function hubId({ tournamentId, slug }: HubKey) {
	return `${tournamentId}:${slug}`;
}

function createHub(key: HubKey & { layout: Layout }): Hub {
	return {
		...key,
		clients: new Set(),
		snapshot: null,
		lastSentMessage: null,
		eventChannels: [tournamentChannel(key.tournamentId)],
		stop: new AbortController(),
		resubscribe: new AbortController(),
		rebuildTimer: null,
		autoTakeTimer: null,
		armedAutoTake: null,
		catchUp:
			Temporal.Now.instant().epochMilliseconds - startedAt <=
			RESTART_CATCH_UP_MS
				? { from: startedAt - RESTART_CATCH_UP_MS, to: startedAt }
				: null,
		retryTimer: null,
		staleTimer: null,
		failedBuildCount: 0,
		isBuilding: false,
		isDirty: false,
	};
}

function disconnect(hub: Hub, client: Client) {
	hub.clients.delete(client);

	if (hub.clients.size > 0) {
		publish(hub);
		publishPeers(hub);
		return;
	}

	hub.stop.abort();
	if (hub.rebuildTimer) clearTimeout(hub.rebuildTimer);
	if (hub.autoTakeTimer) clearTimeout(hub.autoTakeTimer);
	if (hub.retryTimer) clearTimeout(hub.retryTimer);
	if (hub.staleTimer) clearTimeout(hub.staleTimer);
	if (hubs.get(hubId(hub)) === hub) hubs.delete(hubId(hub));
}

/** Resubscribes whenever the state depends on other channels, e.g. another match got featured. */
async function subscribeToTournamentEvents(hub: Hub) {
	while (!hub.stop.signal.aborted) {
		hub.resubscribe = new AbortController();

		for await (const _event of EventBus.subscribe(
			hub.eventChannels,
			AbortSignal.any([hub.stop.signal, hub.resubscribe.signal]),
		)) {
			scheduleRebuild(hub);
		}
	}
}

function scheduleRebuild(hub: Hub) {
	if (hub.rebuildTimer) return;

	hub.rebuildTimer = setTimeout(() => {
		hub.rebuildTimer = null;
		void rebuild(hub);
	}, REBUILD_DEBOUNCE_MS);
}

async function rebuild(hub: Hub) {
	if (hub.isBuilding) {
		hub.isDirty = true;
		return;
	}

	hub.isBuilding = true;
	try {
		do {
			hub.isDirty = false;

			const built = await hub.layout.build(hub);
			if (hub.stop.signal.aborted) continue;
			if (!built) {
				if (hub.snapshot) retire(hub);
				continue;
			}

			hub.snapshot = built.snapshot;
			hub.failedBuildCount = 0;
			if (hub.retryTimer) clearTimeout(hub.retryTimer);
			hub.retryTimer = null;
			scheduleAutoTake(hub);
			scheduleStaleRebuild(hub, built.staleAt);
			if (!isDeepEqual(built.eventChannels, hub.eventChannels)) {
				hub.eventChannels = built.eventChannels;
				hub.resubscribe.abort();
			}

			publish(hub);
		} while (hub.isDirty && !hub.stop.signal.aborted);
	} catch (error) {
		logger.error("Building the broadcast state failed", error);
		scheduleBuildRetry(hub);
	} finally {
		hub.isBuilding = false;
	}
}

function scheduleBuildRetry(hub: Hub) {
	if (hub.retryTimer || hub.stop.signal.aborted) return;

	const delay = Math.min(
		BUILD_RETRY_BASE_MS * 2 ** hub.failedBuildCount,
		BUILD_RETRY_MAX_MS,
	);
	hub.failedBuildCount++;
	hub.retryTimer = setTimeout(() => {
		hub.retryTimer = null;
		void rebuild(hub);
	}, delay);
}

function scheduleStaleRebuild(hub: Hub, staleAt: number | null) {
	if (hub.staleTimer) clearTimeout(hub.staleTimer);
	hub.staleTimer = null;
	if (hub.stop.signal.aborted) return;

	hub.staleTimer = setTimeout(
		() => {
			hub.staleTimer = null;
			void rebuild(hub);
		},
		Math.min(
			SAFETY_REBUILD_INTERVAL_MS,
			Math.max(
				0,
				(staleAt ?? Number.POSITIVE_INFINITY) -
					Temporal.Now.instant().epochMilliseconds,
			),
		),
	);
}

/**
 * Times the automatic Take of the staged item after the live scene's length, replacing the one timed before. One
 * overdue goes on air right away only within the grace of `Producer.isAutoTakeLapsed`, or as the first one of a hub
 * created as the server started (e.g. it restarted while a clip played).
 */
function scheduleAutoTake(hub: Hub) {
	if (hub.autoTakeTimer) clearTimeout(hub.autoTakeTimer);
	hub.autoTakeTimer = null;
	const armedBefore = hub.armedAutoTake;
	hub.armedAutoTake = null;
	const firstCatchUp = hub.catchUp;
	hub.catchUp = null;

	const snapshot = hub.snapshot;
	const takeAt = snapshot
		? Producer.autoTakeAt(hub.layout.producer, snapshot, {
				hasMatch: snapshot.match !== null,
			})
		: null;
	if (!snapshot || takeAt === null || hub.stop.signal.aborted) return;

	// a rebuild before the timer fired keeps the catch-up of the same Take
	const isSameAsArmed =
		armedBefore?.takeId === snapshot.takeId && armedBefore.takeAt === takeAt;
	const catchUp = isSameAsArmed ? armedBefore.catchUp : firstCatchUp;
	if (
		Producer.isAutoTakeLapsed(takeAt, {
			now: Temporal.Now.instant().epochMilliseconds,
			catchUp,
		})
	) {
		return;
	}

	const armed = { takeId: snapshot.takeId, takeAt, catchUp };
	hub.armedAutoTake = armed;
	hub.autoTakeTimer = setTimeout(
		() => {
			hub.autoTakeTimer = null;
			autoTake(hub, armed).catch((error) =>
				logger.error("Automatic Take failed", error),
			);
		},
		Math.max(0, takeAt - Temporal.Now.instant().epochMilliseconds),
	);
}

/**
 * Takes like the producer would, unless a Take or a change to the staged item since the take it was timed after
 * made it not due anymore, or its time passed too long ago (see `Producer.isAutoTakeLapsed`). The results reported
 * by then go on air with it.
 */
async function autoTake(
	hub: Hub,
	{ takeId, catchUp }: Pick<ArmedAutoTake, "takeId" | "catchUp">,
) {
	const built = await hub.layout.build(hub);
	if (!built || hub.stop.signal.aborted) return;

	const liveResults = reportedResults(built.snapshot);
	const isTaken = await BroadcastRepository.updateProducer({
		tournamentId: hub.tournamentId,
		channel: built.channel,
		rules: hub.layout.producer,
		change: (state) => {
			const takeAt = Producer.autoTakeAt(hub.layout.producer, state, {
				hasMatch: built.snapshot.match !== null,
			});
			const now = Temporal.Now.instant().epochMilliseconds;
			if (
				state.takeId !== takeId ||
				takeAt === null ||
				takeAt > now + AUTO_TAKE_TOLERANCE_MS ||
				Producer.isAutoTakeLapsed(takeAt, { now, catchUp })
			) {
				return null;
			}

			return Producer.take(hub.layout.producer, state, {
				liveResults,
				now,
				hasMatch: built.snapshot.match !== null,
				by: "timer",
			});
		},
	});

	if (isTaken) await rebuild(hub);
}

/** Sends the current state to every client unless it is what they already have. Returns whether it was sent. */
function publish(hub: Hub) {
	if (!hub.snapshot) return false;

	const message = serialize(withHealth(hub, hub.snapshot));
	if (message === hub.lastSentMessage) return false;

	hub.lastSentMessage = message;
	for (const client of hub.clients) {
		client.send(message);
	}

	return true;
}

/** The broadcast is gone (e.g. its channel was removed): its clients blank, and get its state again only once it is back. */
function retire(hub: Hub) {
	hub.snapshot = null;
	hub.lastSentMessage = null;
	if (hub.autoTakeTimer) clearTimeout(hub.autoTakeTimer);
	hub.autoTakeTimer = null;
	if (hub.staleTimer) clearTimeout(hub.staleTimer);
	hub.staleTimer = null;
	for (const client of hub.clients) {
		client.send(GONE_MESSAGE);
	}
}

function publishPeers(hub: Hub) {
	const peers: BroadcastPeer[] = [];
	for (const client of hub.clients) {
		if (!client.isClipSender && client.role !== "scanner") {
			peers.push({ id: client.peerId, role: client.role });
		}
	}

	const message = JSON.stringify({
		kind: "peers",
		peers,
	} satisfies BroadcastStreamMessage);
	for (const client of hub.clients) {
		if (client.isClipSender) client.send(message);
	}
}

function serialize(state: BroadcastState) {
	const message: BroadcastStreamMessage = { kind: "state", state };

	return JSON.stringify(message);
}

function withHealth(
	hub: Hub,
	snapshot: BroadcastSnapshot.Snapshot,
): BroadcastState {
	return { ...snapshot, health: healthOf(hub) };
}

function healthOf(hub: Hub): BroadcastHealth {
	let sources = 0;
	let scanners = 0;
	for (const client of hub.clients) {
		if (client.role === "source") sources++;
		if (client.role === "scanner") scanners++;
	}

	return { sources, scanners };
}

/**
 * The snapshot's match and its results reported by now: of the featured match what a Take made now puts on air, of the
 * live view's (see `viewState`) the game the stream shows.
 */
function reportedResults(snapshot: Pick<BroadcastSnapshot.Snapshot, "match">) {
	const { match } = snapshot;

	return match
		? { matchId: match.id, count: match.progress.next.resultCount }
		: null;
}
