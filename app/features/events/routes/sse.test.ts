import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import {
	type AuthenticatedUser,
	userAsyncLocalStorage,
} from "~/features/auth/core/user-context.server";
import * as Bans from "~/features/ban/core/Bans.server";
import * as PresenceEvents from "~/features/presence/core/PresenceEvents.server";
import * as PresenceStore from "~/features/presence/core/PresenceStore.server";
import * as PresenceWatchers from "~/features/presence/core/PresenceWatchers.server";
import { PRESENCE } from "~/features/presence/presence-constants";
import type { PresenceChoice } from "~/features/presence/presence-types";
import { action as watchAction } from "~/features/presence/routes/sse.$connectionId.presence";
import { withUserId } from "~/utils/Test";
import * as EventBus from "../core/EventBus.server";
import { HEARTBEAT_INTERVAL_MS, userChannel } from "../events-types";
import { loader } from "./sse";
import { action } from "./sse.$connectionId.topics";

const openedStreams: Array<() => void> = [];

afterEach(() => {
	for (const abort of openedStreams) {
		abort();
	}
	openedStreams.length = 0;
});

describe("sse loader", () => {
	test("streams hello with the connection id as the first event", async () => {
		const stream = openStream(11);

		const hello = await stream.nextEvent();
		expect(hello.kind).toBe("hello");
		expect(typeof hello.connectionId).toBe("string");
	});

	test("delivers events published to the user's own channel", async () => {
		const stream = openStream(11);
		await stream.ready();

		EventBus.publish([userChannel(11)], {
			kind: "notificationsChanged",
		});

		expect(await stream.nextEvent()).toEqual({ kind: "notificationsChanged" });
	});

	test("does not deliver another user's channel events", async () => {
		const stream = openStream(11);
		await stream.ready();

		EventBus.publish([userChannel(12)], {
			kind: "notificationsChanged",
		});
		EventBus.publish([userChannel(11)], { kind: "roomsChanged" });

		expect(await stream.nextEvent()).toEqual({ kind: "roomsChanged" });
	});

	test("closes the stream and unregisters the connection on abort", async () => {
		const stream = openStream(11);
		const hello = await stream.ready();

		stream.abort();

		await vi.waitFor(() => {
			expect(EventBus.subscriberCount(userChannel(11))).toBe(0);
		});
		await expect(stream.ended()).resolves.toBe(true);
		expect(await putTopicsStatus(11, hello.connectionId, ["sq-looking"])).toBe(
			404,
		);
	});
});

describe("sse presence", () => {
	beforeEach(() => {
		PresenceStore.clear();
		PresenceWatchers.clear();
	});

	test("keeps the user present while the stream is open and takes them offline after it closes", async () => {
		const stream = openStream(11);
		await stream.ready();

		expect(PresenceStore.sweep(Date.now() + PRESENCE.OFFLINE_GRACE_MS)).toEqual(
			[],
		);

		stream.abort();
		await stream.ended();

		expect(PresenceStore.sweep(Date.now() + PRESENCE.OFFLINE_GRACE_MS)).toEqual(
			[{ userId: 11, status: "OFFLINE" }],
		);
	});
});

describe("sse presence of a user banned from the site", () => {
	const users = UserFactory.pool();

	beforeEach(async () => {
		PresenceStore.clear();
		PresenceWatchers.clear();
		await users.create(2);
	});

	test("never shows the user online, while connected or after", async () => {
		await UserFactory.grant(users.id(2), {
			ban: { banned: 1, bannedReason: null, bannedByUserId: users.id(1) },
		});
		await Bans.refresh();
		const published = vi.spyOn(PresenceEvents, "publish");

		const stream = openStream(users.id(2));
		expect((await stream.nextEvent()).kind).toBe("hello");
		const statusWhileConnected = PresenceStore.statusOf(users.id(2));
		stream.abort();
		await stream.ended();

		expect(statusWhileConnected).toBe("OFFLINE");
		expect(published).not.toHaveBeenCalled();
		expect(PresenceStore.sweep(Date.now() + PRESENCE.OFFLINE_GRACE_MS)).toEqual(
			[],
		);
	});

	test("shows a user who isn't banned online while connected", async () => {
		const stream = openStream(users.id(2));
		await stream.ready();

		expect(PresenceStore.statusOf(users.id(2))).toBe("ONLINE");
	});
});

describe("sse presence watching", () => {
	beforeEach(() => {
		PresenceStore.clear();
		PresenceWatchers.clear();
	});

	test.each([
		{ choice: "ONLINE", status: "ONLINE" },
		{ choice: "FREE_TO_PLAY", status: "FREE_TO_PLAY" },
	] as const)(
		"tells a user who picked $choice their own status after hello",
		async ({ choice, status }) => {
			const stream = openStream(11, choice);
			await stream.nextEvent();

			expect(await stream.nextEvent()).toEqual({
				kind: "presenceChanged",
				userId: 11,
				status,
				choice,
			});
		},
	);

	test("responds with the current status of each watched user", async () => {
		await openStream(12).ready();
		await openStream(13, "FREE_TO_PLAY").ready();
		const stream = openStream(11);
		const hello = await stream.ready();

		expect(await putWatched(11, hello.connectionId, [12, 13, 14])).toEqual({
			status: 200,
			body: {
				statuses: { 12: "ONLINE", 13: "FREE_TO_PLAY", 14: "OFFLINE" },
			},
		});
	});

	test("tells only the connections watching a user of their status change", async () => {
		const watching = openStream(11);
		const watchingHello = await watching.ready();
		const notWatching = openStream(13);
		await notWatching.ready();
		await putWatched(11, watchingHello.connectionId, [12]);

		await openStream(12).ready();
		EventBus.publish([userChannel(13)], { kind: "roomsChanged" });

		expect(await watching.nextEvent()).toEqual({
			kind: "presenceChanged",
			userId: 12,
			status: "ONLINE",
		});
		expect(await notWatching.nextEvent()).toEqual({ kind: "roomsChanged" });
	});

	test("tells the user's own connections of their status change, with their choice", async () => {
		const stream = openStream(11);
		await stream.ready();

		for (const change of PresenceStore.sweep(
			Date.now() + PRESENCE.IDLE_AFTER_MS,
		)) {
			PresenceEvents.publish(change);
		}

		expect(await stream.nextEvent()).toEqual({
			kind: "presenceChanged",
			userId: 11,
			status: "IDLE",
			choice: "ONLINE",
		});
	});

	test("stops the connection watching once it closes", async () => {
		const stream = openStream(11);
		const hello = await stream.ready();
		await putWatched(11, hello.connectionId, [12]);

		stream.abort();
		await stream.ended();

		expect(PresenceWatchers.connectionsWatching(12)).toEqual([]);
	});

	test("404s for another user's connection", async () => {
		const stream = openStream(11);
		const hello = await stream.ready();

		expect((await putWatched(12, hello.connectionId, [13])).status).toBe(404);
	});

	test("400s more users than a connection can watch", async () => {
		const stream = openStream(11);
		const hello = await stream.ready();
		const userIds = Array.from(
			{ length: PRESENCE.MAX_WATCHED_USERS + 1 },
			(_, i) => i + 1,
		);

		expect((await putWatched(11, hello.connectionId, userIds)).status).toBe(
			400,
		);
	});
});

describe("sse heartbeat", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	test("writes a heartbeat event every interval", async () => {
		vi.useFakeTimers();
		const stream = openStream(11);
		await stream.nextChunk();
		await stream.nextChunk();

		await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS);

		expect(await stream.nextChunk()).toBe('data: {"kind":"heartbeat"}\n\n');
	});

	test("clears the interval when the connection closes", async () => {
		vi.useFakeTimers();
		const idleTimerCount = vi.getTimerCount();
		const stream = openStream(11);
		await stream.nextChunk();
		await stream.nextChunk();
		expect(vi.getTimerCount()).toBe(idleTimerCount + 1);

		stream.abort();
		await vi.advanceTimersByTimeAsync(HEARTBEAT_INTERVAL_MS * 2);

		expect(vi.getTimerCount()).toBe(idleTimerCount);
		await expect(stream.ended()).resolves.toBe(true);
	});
});

describe("sse topics action", () => {
	test("subscribes the connection to the sent topics", async () => {
		const stream = openStream(11);
		const hello = await stream.ready();

		expect(
			await putTopicsStatus(11, hello.connectionId, ["tournament__5"]),
		).toBe(200);
		await vi.waitFor(() => {
			expect(EventBus.subscriberCount("tournament__5")).toBe(1);
		});

		EventBus.publish(["tournament__5"], { kind: "revalidate" });

		expect(await stream.nextEvent()).toEqual({ kind: "revalidate" });
	});

	test("replaces the topic set wholesale", async () => {
		const stream = openStream(11);
		const hello = await stream.ready();

		await putTopicsStatus(11, hello.connectionId, ["tournament__5"]);
		await vi.waitFor(() => {
			expect(EventBus.subscriberCount("tournament__5")).toBe(1);
		});

		await putTopicsStatus(11, hello.connectionId, ["match__9"]);
		await vi.waitFor(() => {
			expect(EventBus.subscriberCount("tournament__5")).toBe(0);
			expect(EventBus.subscriberCount("match__9")).toBe(1);
		});

		EventBus.publish(["tournament__5"], {
			kind: "revalidate",
			authorUserId: 1,
		});
		EventBus.publish(["match__9"], { kind: "revalidate", authorUserId: 2 });

		expect(await stream.nextEvent()).toEqual({
			kind: "revalidate",
			authorUserId: 2,
		});
	});

	test("404s for an unknown connection id", async () => {
		expect(
			await putTopicsStatus(11, "no-such-connection", ["sq-looking"]),
		).toBe(404);
	});

	test("404s for another user's connection", async () => {
		const stream = openStream(11);
		const hello = await stream.ready();

		expect(await putTopicsStatus(12, hello.connectionId, ["sq-looking"])).toBe(
			404,
		);
	});

	test.each([{ topic: "user__11" }, { topic: "chat-room__1" }])(
		"403s a $topic topic",
		async ({ topic }) => {
			const stream = openStream(11);
			const hello = await stream.ready();

			expect(await putTopicsStatus(11, hello.connectionId, [topic])).toBe(403);
		},
	);

	test("405s non-PUT requests", async () => {
		const request = new Request("http://app.com/sse/xxx/topics", {
			method: "POST",
			body: JSON.stringify({ topics: [] }),
			headers: [["Content-Type", "application/json"]],
		});

		expect(
			await statusOf(
				withUserId(11, () =>
					action({
						request,
						params: { connectionId: "xxx" },
						context: {} as any,
						pattern: "",
						url: new URL(request.url),
					} as ActionFunctionArgs),
				),
			),
		).toBe(405);
	});
});

function openStream(userId: number, presenceChoice: PresenceChoice = "ONLINE") {
	const controller = new AbortController();
	const request = new Request("http://app.com/sse", {
		signal: controller.signal,
	});
	const user = { id: userId, presenceChoice } as AuthenticatedUser;
	const response = userAsyncLocalStorage.run({ user }, () =>
		loader({
			request,
			params: {},
			context: {} as any,
			pattern: "",
			url: new URL(request.url),
		} as LoaderFunctionArgs),
	) as Response;
	openedStreams.push(() => controller.abort());

	const reader = response.body!.getReader();
	const decoder = new TextDecoder();
	let buffer = "";
	const pendingEvents: any[] = [];

	const nextEvent = async (timeoutMs = 1000) => {
		while (pendingEvents.length === 0) {
			const result = await Promise.race([
				reader.read(),
				new Promise<never>((_, reject) =>
					setTimeout(
						() => reject(new Error("timed out waiting for an SSE event")),
						timeoutMs,
					),
				),
			]);
			if (result.done) {
				throw new Error("stream ended while waiting for an SSE event");
			}

			buffer += decoder.decode(result.value, { stream: true });
			const frames = buffer.split("\n\n");
			buffer = frames.pop() ?? "";
			for (const frame of frames) {
				if (frame.startsWith("data: ")) {
					pendingEvents.push(JSON.parse(frame.slice("data: ".length)));
				}
			}
		}

		return pendingEvents.shift();
	};

	return {
		nextEvent,
		/** Reads the hello and the own presence event following it, returns the hello. */
		ready: async () => {
			const hello = await nextEvent();
			await nextEvent();
			return hello;
		},
		/** Raw stream text of the next chunk, comment frames included. */
		nextChunk: async () => {
			const result = await reader.read();
			if (result.done) {
				throw new Error("stream ended while waiting for a chunk");
			}

			return decoder.decode(result.value, { stream: true });
		},
		ended: async () => {
			const result = await reader.read();
			return result.done;
		},
		abort: () => controller.abort(),
	};
}

function putTopicsStatus(
	userId: number,
	connectionId: string,
	topics: string[],
) {
	const request = new Request("http://app.com/sse/topics", {
		method: "PUT",
		body: JSON.stringify({ topics }),
		headers: [["Content-Type", "application/json"]],
	});

	return statusOf(
		withUserId(userId, () =>
			action({
				request,
				params: { connectionId },
				context: {} as any,
				pattern: "",
				url: new URL(request.url),
			} as ActionFunctionArgs),
		),
	);
}

async function putWatched(
	userId: number,
	connectionId: string,
	userIds: number[],
) {
	const request = new Request(`http://app.com/sse/${connectionId}/presence`, {
		method: "PUT",
		body: JSON.stringify({ userIds }),
		headers: [["Content-Type", "application/json"]],
	});

	try {
		const body = await withUserId(userId, () =>
			watchAction({
				request,
				params: { connectionId },
				context: {} as any,
				pattern: "",
				url: new URL(request.url),
			} as ActionFunctionArgs),
		);
		return { status: 200, body };
	} catch (thrown) {
		if (thrown instanceof Response) return { status: thrown.status };
		throw thrown;
	}
}

async function statusOf(promise: Promise<unknown>) {
	try {
		await promise;
		return 200;
	} catch (thrown) {
		if (thrown instanceof Response) return thrown.status;
		throw thrown;
	}
}
