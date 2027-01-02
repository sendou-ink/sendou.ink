import { nanoid } from "nanoid";
import { requireUser } from "~/features/auth/core/user.server";
import * as Bans from "~/features/ban/core/Bans.server";
import * as PresenceEvents from "~/features/presence/core/PresenceEvents.server";
import * as PresenceStore from "~/features/presence/core/PresenceStore.server";
import * as PresenceWatchers from "~/features/presence/core/PresenceWatchers.server";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import * as ServerShutdown from "~/modules/server-shutdown/ServerShutdown.server";
import { stringifyWithTemporal } from "~/utils/temporal-json";
import * as EventBus from "../core/EventBus.server";
import * as SseConnections from "../core/SseConnections.server";
import {
	connectionChannel,
	HEARTBEAT_INTERVAL_MS,
	userChannel,
} from "../events-types";

export const GET = ({ request }: HandlerArgs) => {
	const user = requireUser();
	const connectionId = nanoid();
	// a banned user only connects for their helpdesk threads and stays offline to everyone
	const tracksPresence = !Bans.isBanned(user.id);
	let close = () => {};

	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			const encoder = new TextEncoder();
			let closed = false;
			let topics: string[] = [];
			let resubscribe = new AbortController();

			const write = (text: string) => {
				if (closed) return;
				try {
					controller.enqueue(encoder.encode(text));
				} catch {
					close();
				}
			};

			const send = (event: object) => {
				write(`data: ${stringifyWithTemporal(event)}\n\n`);
			};

			const heartbeat = setInterval(() => {
				send({ kind: "heartbeat" });
			}, HEARTBEAT_INTERVAL_MS);

			// the browser opens a new connection by itself once it ends
			const stopOnShutdown = ServerShutdown.onShutdown(() => close());

			close = () => {
				if (closed) return;
				closed = true;
				clearInterval(heartbeat);
				stopOnShutdown();
				SseConnections.unregister(connectionId);
				PresenceWatchers.remove(connectionId);
				if (tracksPresence) {
					PresenceEvents.publish(PresenceStore.disconnect(user.id));
				}
				resubscribe.abort();
				try {
					controller.close();
				} catch {
					// stream already closed by the client
				}
			};
			if (tracksPresence) {
				PresenceEvents.publish(
					PresenceStore.connect(user.id, user.presenceChoice),
				);
			}
			if (request.signal.aborted) {
				close();
				return;
			}
			request.signal.addEventListener("abort", close, { once: true });

			SseConnections.register(connectionId, {
				userId: user.id,
				setTopics: (newTopics) => {
					topics = newTopics;
					resubscribe.abort();
				},
			});

			const pump = async () => {
				while (!closed) {
					resubscribe = new AbortController();
					const channels = [
						userChannel(user.id),
						connectionChannel(connectionId),
						...topics,
					];
					for await (const event of EventBus.subscribe(
						channels,
						resubscribe.signal,
					)) {
						send(event);
					}
				}
			};

			void pump();
			send({ kind: "hello", connectionId });
			const ownPresence = PresenceEvents.ownPresenceEvent(user.id);
			if (ownPresence) send(ownPresence);
		},
		cancel() {
			close();
		},
	});

	return new Response(stream, {
		headers: {
			"Content-Type": "text/event-stream",
			// no-transform keeps compression from buffering the stream
			"Cache-Control": "no-cache, no-transform",
			"X-Accel-Buffering": "no",
			// a socket kept alive after the stream ends would hold up the server closing, e.g. on a deploy
			Connection: "close",
		},
	});
};
