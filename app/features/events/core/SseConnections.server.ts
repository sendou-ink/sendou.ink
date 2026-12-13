interface SseConnection {
	userId: number;
	setTopics: (topics: string[]) => void;
}

declare global {
	var __sseConnections: Map<string, SseConnection> | undefined;
}

// on globalThis so open streams survive the dev server re-evaluating this module
globalThis.__sseConnections ??= new Map();
const connections = globalThis.__sseConnections;

/** Registers a live SSE connection so its topic set can be addressed by connection id. */
export function register(connectionId: string, connection: SseConnection) {
	connections.set(connectionId, connection);
}

/** Removes a closed SSE connection from the registry. */
export function unregister(connectionId: string) {
	connections.delete(connectionId);
}

/** Whether the connection is live and the user's own. */
export function isOwnedBy(connectionId: string, userId: number): boolean {
	return connections.get(connectionId)?.userId === userId;
}

/** Replaces the connection's topic set wholesale. Returns false when the user has no live connection with the given id. */
export function replaceTopics(
	connectionId: string,
	userId: number,
	topics: string[],
): boolean {
	const connection = connections.get(connectionId);
	if (!connection || connection.userId !== userId) return false;

	connection.setTopics(topics);
	return true;
}
