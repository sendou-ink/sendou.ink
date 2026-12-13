import { afterEach, describe, expect, test } from "vitest";
import { createEventsClient } from "~/features/events/events-client";
import type { ServerEvent } from "~/features/events/events-types";
import { createPresenceClient } from "./presence-client";
import type { PresenceStatus } from "./presence-types";

const eventsClients: Array<ReturnType<typeof createEventsClient>> = [];

function setUpClient() {
	const putCalls: Array<{ connectionId: string; userIds: number[] }> = [];
	const serverStatuses = new Map<number, PresenceStatus>();
	const putResponses: Array<() => Promise<void>> = [];
	let holdResponses = false;
	let handlers: {
		onMessage: (data: string) => void;
		onError: (permanent: boolean) => void;
	} | null = null;

	const events = createEventsClient({
		openEventSource: (newHandlers) => {
			handlers = newHandlers;
			return { close: () => {} };
		},
		replaceTopics: async () => ({ status: 200 }),
	});
	eventsClients.push(events);

	const presence = createPresenceClient({
		events,
		replaceWatched: async (connectionId, userIds) => {
			putCalls.push({ connectionId, userIds });
			const statuses = Object.fromEntries(
				userIds.map((userId) => [
					userId,
					serverStatuses.get(userId) ?? "OFFLINE",
				]),
			);
			if (holdResponses) {
				await new Promise<void>((resolve) =>
					putResponses.push(async () => resolve()),
				);
			}
			return { status: 200, statuses };
		},
	});

	return {
		events,
		presence,
		putCalls,
		serverStatuses,
		statusOf: (userId: number) => presence.getSnapshot().statuses.get(userId),
		holdResponses: () => {
			holdResponses = true;
		},
		releaseResponses: async () => {
			holdResponses = false;
			for (const release of putResponses.splice(0)) {
				await release();
			}
			await flushAsync();
		},
		connect: async (connectionId = "c1") => {
			events.connect();
			handlers!.onMessage(JSON.stringify({ kind: "hello", connectionId }));
			await flushAsync();
		},
		dropConnection: () => handlers!.onError(false),
		emitEvent: (event: ServerEvent) =>
			handlers!.onMessage(JSON.stringify(event)),
	};
}

const flushAsync = () => new Promise<void>((resolve) => setTimeout(resolve));

afterEach(() => {
	for (const events of eventsClients) {
		events.disconnect();
	}
	eventsClients.length = 0;
});

describe("createPresenceClient", () => {
	test("sends the users watched in one tick as one PUT and seeds their statuses from it", async () => {
		const client = setUpClient();
		client.serverStatuses.set(12, "FREE_TO_PLAY");
		await client.connect();

		client.presence.watch(13);
		client.presence.watch(12);
		await flushAsync();

		expect(client.putCalls).toEqual([
			{ connectionId: "c1", userIds: [12, 13] },
		]);
		expect(client.statusOf(12)).toBe("FREE_TO_PLAY");
		expect(client.statusOf(13)).toBe("OFFLINE");
	});

	test("waits for the connection before sending the watched users", async () => {
		const client = setUpClient();

		client.presence.watch(12);
		await flushAsync();
		expect(client.putCalls).toEqual([]);

		await client.connect();

		expect(client.putCalls).toEqual([{ connectionId: "c1", userIds: [12] }]);
	});

	test("updates a watched user's status live", async () => {
		const client = setUpClient();
		await client.connect();
		client.presence.watch(12);
		await flushAsync();
		let notifications = 0;
		client.presence.subscribe(() => notifications++);

		client.emitEvent({ kind: "presenceChanged", userId: 12, status: "IDLE" });

		expect(client.statusOf(12)).toBe("IDLE");
		expect(notifications).toBe(1);
	});

	test("ignores changes of users it doesn't watch", async () => {
		const client = setUpClient();
		await client.connect();

		client.emitEvent({ kind: "presenceChanged", userId: 12, status: "ONLINE" });

		expect(client.statusOf(12)).toBeUndefined();
	});

	test("keeps a live change that arrived while the PUT was in flight", async () => {
		const client = setUpClient();
		await client.connect();
		client.holdResponses();

		client.presence.watch(12);
		await flushAsync();
		client.emitEvent({ kind: "presenceChanged", userId: 12, status: "ONLINE" });
		await client.releaseResponses();

		expect(client.statusOf(12)).toBe("ONLINE");
	});

	test("unwatches a user once the last of its watchers lets go", async () => {
		const client = setUpClient();
		await client.connect();
		const unwatchFirst = client.presence.watch(12);
		const unwatchSecond = client.presence.watch(12);
		client.presence.watch(13);
		await flushAsync();

		unwatchFirst();
		await flushAsync();
		expect(client.putCalls).toHaveLength(1);

		unwatchSecond();
		await flushAsync();

		expect(client.putCalls.at(-1)).toEqual({
			connectionId: "c1",
			userIds: [13],
		});
	});

	test("keeps an unwatched user's last known status without updating it until watched again", async () => {
		const client = setUpClient();
		client.serverStatuses.set(12, "ONLINE");
		await client.connect();
		const unwatch = client.presence.watch(12);
		await flushAsync();

		unwatch();
		await flushAsync();
		client.emitEvent({ kind: "presenceChanged", userId: 12, status: "IDLE" });
		expect(client.statusOf(12)).toBe("ONLINE");

		client.serverStatuses.set(12, "IDLE");
		client.holdResponses();
		client.presence.watch(12);
		await flushAsync();
		expect(client.statusOf(12)).toBe("ONLINE");

		await client.releaseResponses();
		expect(client.statusOf(12)).toBe("IDLE");
	});

	test("keeps the status of a user unwatched and watched again in the same tick", async () => {
		const client = setUpClient();
		client.serverStatuses.set(12, "ONLINE");
		await client.connect();
		const unwatch = client.presence.watch(12);
		await flushAsync();

		unwatch();
		client.presence.watch(12);

		expect(client.statusOf(12)).toBe("ONLINE");
		await flushAsync();
		expect(client.putCalls).toHaveLength(1);
	});

	test("sends the watched users again on reconnect and reseeds from the new connection", async () => {
		const client = setUpClient();
		await client.connect("c1");
		client.presence.watch(12);
		await flushAsync();

		client.dropConnection();
		client.serverStatuses.set(12, "ONLINE");
		await client.connect("c2");

		expect(client.putCalls.at(-1)).toEqual({
			connectionId: "c2",
			userIds: [12],
		});
		expect(client.statusOf(12)).toBe("ONLINE");
	});

	test("holds the user's own status and choice from the events sent to them", async () => {
		const client = setUpClient();
		await client.connect();
		expect(client.presence.getSnapshot().own).toBeNull();

		client.emitEvent({
			kind: "presenceChanged",
			userId: 11,
			status: "IDLE",
			choice: "ONLINE",
		});

		expect(client.presence.getSnapshot().own).toEqual({
			status: "IDLE",
			choice: "ONLINE",
		});
	});

	test("forgets every status once the connection closes for good", async () => {
		const client = setUpClient();
		await client.connect();
		client.presence.watch(12);
		await flushAsync();
		client.emitEvent({
			kind: "presenceChanged",
			userId: 11,
			status: "ONLINE",
			choice: "ONLINE",
		});

		client.events.disconnect();

		expect(client.statusOf(12)).toBeUndefined();
		expect(client.presence.getSnapshot().own).toBeNull();
	});
});
